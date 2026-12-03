const {
  User,
  UserSubscription,
  SubscriptionPackage,
  UserPermission,
  CallSession,
  BlockedUser,
  Friendship,
  SystemSetting,
} = require('../models');
const AppError = require('../utils/AppError');

const getActiveSubscription = async (userId) => {
  const now = new Date();
  return UserSubscription.findOne({
    user: userId,
    status: 'active',
    startDate: { $lte: now },
    endDate: { $gte: now },
  }).populate('package');
};

const getEffectivePermissions = async (userId) => {
  const user = await User.findById(userId);
  if (!user || !user.isActive || user.isBlocked || user.deletedAt) {
    return {
      accountActive: false,
      chatEnabled: false,
      audioCallEnabled: false,
      videoCallEnabled: false,
      interestEnabled: false,
      audioCallDurationLimit: 0,
      videoCallDurationLimit: 0,
      dailyCallLimit: 0,
      monthlyCallLimit: 0,
      interestLimitPerDay: 0,
      package: null,
      override: null,
      reason: 'Account inactive or blocked',
    };
  }

  const subscription = await getActiveSubscription(userId);
  const pkg = subscription?.package || null;
  const override = await UserPermission.findOne({ user: userId });

  let chatEnabled = pkg ? !!pkg.chatEnabled : false;
  let audioCallEnabled = pkg ? !!pkg.audioCallingEnabled : false;
  let videoCallEnabled = pkg ? !!pkg.videoCallingEnabled : false;
  let interestEnabled = true;
  let audioCallDurationLimit = pkg?.audioCallDurationLimit ?? 0;
  let videoCallDurationLimit = pkg?.videoCallDurationLimit ?? 0;
  let dailyCallLimit = pkg?.dailyCallLimit ?? 0;
  let monthlyCallLimit = pkg?.monthlyCallLimit ?? 0;
  let interestLimitPerDay = pkg?.interestLimitPerDay ?? 3;

  if (!pkg) {
    const freeDefaults = await SystemSetting.findOne({ key: 'free_tier_defaults' });
    const defaults = freeDefaults?.value || {
      chatEnabled: true,
      audioCallingEnabled: false,
      videoCallingEnabled: false,
      interestLimitPerDay: 3,
    };
    chatEnabled = !!defaults.chatEnabled;
    audioCallEnabled = !!defaults.audioCallingEnabled;
    videoCallEnabled = !!defaults.videoCallingEnabled;
    interestLimitPerDay = defaults.interestLimitPerDay ?? 3;
  }

  if (override?.permissionOverrideEnabled) {
    if (override.chatEnabled !== null && override.chatEnabled !== undefined) {
      chatEnabled = override.chatEnabled;
    }
    if (override.audioCallEnabled !== null && override.audioCallEnabled !== undefined) {
      audioCallEnabled = override.audioCallEnabled;
    }
    if (override.videoCallEnabled !== null && override.videoCallEnabled !== undefined) {
      videoCallEnabled = override.videoCallEnabled;
    }
    if (override.interestEnabled !== null && override.interestEnabled !== undefined) {
      interestEnabled = override.interestEnabled;
    }
    if (override.customAudioDurationLimit != null) {
      audioCallDurationLimit = override.customAudioDurationLimit;
    }
    if (override.customVideoDurationLimit != null) {
      videoCallDurationLimit = override.customVideoDurationLimit;
    }
    if (override.customDailyCallLimit != null) {
      dailyCallLimit = override.customDailyCallLimit;
    }
    if (override.customMonthlyCallLimit != null) {
      monthlyCallLimit = override.customMonthlyCallLimit;
    }
  }

  return {
    accountActive: true,
    chatEnabled,
    audioCallEnabled,
    videoCallEnabled,
    interestEnabled,
    audioCallDurationLimit,
    videoCallDurationLimit,
    dailyCallLimit,
    monthlyCallLimit,
    interestLimitPerDay,
    package: pkg,
    subscription,
    override,
  };
};

const getCallUsage = async (userId) => {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const startOfMonth = new Date(startOfDay.getFullYear(), startOfDay.getMonth(), 1);

  const [dailyCount, monthlyCount] = await Promise.all([
    CallSession.countDocuments({
      $or: [{ caller: userId }, { receiver: userId }],
      status: { $in: ['COMPLETED', 'ONGOING', 'ACCEPTED'] },
      createdAt: { $gte: startOfDay },
    }),
    CallSession.countDocuments({
      $or: [{ caller: userId }, { receiver: userId }],
      status: { $in: ['COMPLETED', 'ONGOING', 'ACCEPTED'] },
      createdAt: { $gte: startOfMonth },
    }),
  ]);

  return { dailyCount, monthlyCount };
};

const assertCanCall = async (callerId, receiverId, callType) => {
  if (String(callerId) === String(receiverId)) {
    throw new AppError('Cannot call yourself', 400);
  }

  const [blockedAB, blockedBA] = await Promise.all([
    BlockedUser.findOne({ blocker: callerId, blocked: receiverId }),
    BlockedUser.findOne({ blocker: receiverId, blocked: callerId }),
  ]);
  if (blockedAB || blockedBA) throw new AppError('Cannot call this user', 403);

  const setting = await SystemSetting.findOne({ key: 'require_friendship_for_calls' });
  const requireFriendship = setting?.value !== false;
  if (requireFriendship) {
    const friendship = await Friendship.findOne({
      users: { $all: [callerId, receiverId] },
      status: 'active',
    });
    if (!friendship) throw new AppError('Only friends can call each other', 403);
  }

  const perms = await getEffectivePermissions(callerId);
  if (!perms.accountActive) throw new AppError(perms.reason || 'Account inactive', 403);

  if (callType === 'AUDIO' && !perms.audioCallEnabled) {
    throw new AppError('Audio calling is not enabled for your account', 403);
  }
  if (callType === 'VIDEO' && !perms.videoCallEnabled) {
    throw new AppError('Video calling is not enabled for your account', 403);
  }

  const receiverPerms = await getEffectivePermissions(receiverId);
  if (!receiverPerms.accountActive) throw new AppError('Receiver account is inactive', 403);
  if (callType === 'AUDIO' && !receiverPerms.audioCallEnabled) {
    throw new AppError('Receiver cannot receive audio calls', 403);
  }
  if (callType === 'VIDEO' && !receiverPerms.videoCallEnabled) {
    throw new AppError('Receiver cannot receive video calls', 403);
  }

  const usage = await getCallUsage(callerId);
  if (perms.dailyCallLimit > 0 && usage.dailyCount >= perms.dailyCallLimit) {
    throw new AppError('Daily call limit reached', 403);
  }
  if (perms.monthlyCallLimit > 0 && usage.monthlyCount >= perms.monthlyCallLimit) {
    throw new AppError('Monthly call limit reached', 403);
  }

  const activeCall = await CallSession.findOne({
    $or: [
      { caller: callerId, status: { $in: ['INITIATED', 'RINGING', 'ACCEPTED', 'ONGOING'] } },
      { receiver: callerId, status: { $in: ['INITIATED', 'RINGING', 'ACCEPTED', 'ONGOING'] } },
    ],
  });
  if (activeCall) throw new AppError('You already have an active call', 409);

  const receiverBusy = await CallSession.findOne({
    $or: [
      { caller: receiverId, status: { $in: ['INITIATED', 'RINGING', 'ACCEPTED', 'ONGOING'] } },
      { receiver: receiverId, status: { $in: ['INITIATED', 'RINGING', 'ACCEPTED', 'ONGOING'] } },
    ],
  });
  if (receiverBusy) throw new AppError('User is busy on another call', 409);

  return { perms, receiverPerms };
};

const assertCanChat = async (userId, otherUserId) => {
  const perms = await getEffectivePermissions(userId);
  if (!perms.chatEnabled) throw new AppError('Chat is not enabled for your account', 403);

  const [blockedAB, blockedBA] = await Promise.all([
    BlockedUser.findOne({ blocker: userId, blocked: otherUserId }),
    BlockedUser.findOne({ blocker: otherUserId, blocked: userId }),
  ]);
  if (blockedAB || blockedBA) throw new AppError('Cannot chat with this user', 403);

  const setting = await SystemSetting.findOne({ key: 'require_friendship_for_chat' });
  const requireFriendship = setting?.value !== false;
  if (requireFriendship) {
    const friendship = await Friendship.findOne({
      users: { $all: [userId, otherUserId] },
      status: 'active',
    });
    if (!friendship) throw new AppError('Only friends can chat', 403);
  }

  return perms;
};

const assertCanSendInterest = async (userId) => {
  const perms = await getEffectivePermissions(userId);
  if (!perms.interestEnabled) throw new AppError('Interest feature is disabled', 403);
  return perms;
};

module.exports = {
  getActiveSubscription,
  getEffectivePermissions,
  getCallUsage,
  assertCanCall,
  assertCanChat,
  assertCanSendInterest,
};
