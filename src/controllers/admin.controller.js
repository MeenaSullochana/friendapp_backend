const jwt = require('jsonwebtoken');
const {
  Admin,
  AdminRole,
  User,
  UserProfile,
  UserPermission,
  Interest,
  Friendship,
  Conversation,
  Message,
  CallSession,
  SubscriptionPackage,
  UserSubscription,
  Payment,
  WalletTransaction,
  UserReport,
  Notification,
  SystemSetting,
  AuditLog,
} = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const config = require('../config');
const { signAccessToken, signRefreshToken } = require('../utils/tokens');
const { getEffectivePermissions } = require('../services/permission.service');
const { logAudit } = require('../services/audit.service');
const { createNotification } = require('../services/notification.service');

const adminLogin = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const admin = await Admin.findOne({ email }).select('+password').populate('role');
  if (!admin || !admin.isActive) throw new AppError('Invalid credentials', 401);
  const match = await admin.comparePassword(password);
  if (!match) throw new AppError('Invalid credentials', 401);

  const accessToken = signAccessToken({ id: admin._id, type: 'admin' });
  const refreshToken = signRefreshToken({ id: admin._id, type: 'admin' });
  admin.lastLoginAt = new Date();
  admin.refreshTokens.push({
    token: refreshToken,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  });
  await admin.save();

  return success(res, {
    admin: {
      id: admin._id,
      name: admin.name,
      email: admin.email,
      isSuperAdmin: admin.isSuperAdmin,
      role: admin.role,
    },
    accessToken,
    refreshToken,
  }, 'Admin login successful');
});

const dashboardStats = asyncHandler(async (req, res) => {
  const [
    totalUsers,
    activeUsers,
    inactiveUsers,
    verifiedUsers,
    pendingVerification,
    totalInterests,
    acceptedInterests,
    totalFriendships,
    totalAudioCalls,
    totalVideoCalls,
    callAgg,
    activeSubscriptions,
    revenueAgg,
    walletTxCount,
  ] = await Promise.all([
    User.countDocuments({ role: 'user', deletedAt: null }),
    User.countDocuments({ role: 'user', isActive: true, isBlocked: false, deletedAt: null }),
    User.countDocuments({ role: 'user', $or: [{ isActive: false }, { isBlocked: true }] }),
    User.countDocuments({ isVerified: true }),
    User.countDocuments({ isVerified: false, role: 'user' }),
    Interest.countDocuments(),
    Interest.countDocuments({ status: 'accepted' }),
    Friendship.countDocuments({ status: 'active' }),
    CallSession.countDocuments({ callType: 'AUDIO' }),
    CallSession.countDocuments({ callType: 'VIDEO' }),
    CallSession.aggregate([
      { $match: { status: 'COMPLETED' } },
      { $group: { _id: null, totalDuration: { $sum: '$durationSeconds' } } },
    ]),
    UserSubscription.countDocuments({ status: 'active' }),
    Payment.aggregate([
      { $match: { status: 'paid' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    WalletTransaction.countDocuments(),
  ]);

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const dailyRegistrations = await User.aggregate([
    { $match: { createdAt: { $gte: thirtyDaysAgo }, role: 'user' } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  const monthlyRegistrations = await User.aggregate([
    { $match: { role: 'user' } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
    { $limit: 12 },
  ]);

  const revenueByMonth = await Payment.aggregate([
    { $match: { status: 'paid' } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
        total: { $sum: '$amount' },
      },
    },
    { $sort: { _id: 1 } },
    { $limit: 12 },
  ]);

  const callStats = await CallSession.aggregate([
    {
      $group: {
        _id: { type: '$callType', status: '$status' },
        count: { $sum: 1 },
      },
    },
  ]);

  const packageWise = await UserSubscription.aggregate([
    { $match: { status: 'active' } },
    { $group: { _id: '$package', count: { $sum: 1 } } },
    {
      $lookup: {
        from: 'subscriptionpackages',
        localField: '_id',
        foreignField: '_id',
        as: 'package',
      },
    },
    { $unwind: { path: '$package', preserveNullAndEmptyArrays: true } },
  ]);

  return success(res, {
    stats: {
      totalUsers,
      activeUsers,
      inactiveUsers,
      verifiedUsers,
      pendingVerification,
      totalInterests,
      acceptedInterests,
      totalFriendships,
      totalAudioCalls,
      totalVideoCalls,
      totalCallDuration: callAgg[0]?.totalDuration || 0,
      activeSubscriptions,
      subscriptionRevenue: revenueAgg[0]?.total || 0,
      walletTransactions: walletTxCount,
    },
    charts: {
      dailyRegistrations,
      monthlyRegistrations,
      revenueByMonth,
      callStats,
      packageWise,
    },
  });
});

const listUsers = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page || '1', 10));
  const limit = Math.min(100, parseInt(req.query.limit || '20', 10));
  const q = (req.query.q || '').trim();
  const filter = { role: 'user', deletedAt: null };
  if (q) {
    filter.$or = [
      { fullName: new RegExp(q, 'i') },
      { email: new RegExp(q, 'i') },
      { mobile: new RegExp(q, 'i') },
    ];
  }
  if (req.query.status === 'active') Object.assign(filter, { isActive: true, isBlocked: false });
  if (req.query.status === 'blocked') filter.isBlocked = true;
  if (req.query.verified === 'true') filter.isVerified = true;
  if (req.query.verified === 'false') filter.isVerified = false;

  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    User.countDocuments(filter),
  ]);

  const userIds = users.map((u) => u._id);
  const [profiles, subscriptions] = await Promise.all([
    UserProfile.find({ user: { $in: userIds } }),
    UserSubscription.find({ user: { $in: userIds }, status: 'active' }).populate('package', 'name'),
  ]);

  const profileMap = Object.fromEntries(profiles.map((p) => [String(p.user), p]));
  const subMap = Object.fromEntries(subscriptions.map((s) => [String(s.user), s]));

  const data = users.map((u) => ({
    ...u.toSafeObject(),
    profile: profileMap[String(u._id)] || null,
    subscription: subMap[String(u._id)] || null,
  }));

  return success(res, { users: data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

const getUserDetail = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new AppError('User not found', 404);
  const [profile, permissions, effective, subscription] = await Promise.all([
    UserProfile.findOne({ user: user._id }),
    UserPermission.findOne({ user: user._id }),
    getEffectivePermissions(user._id),
    UserSubscription.findOne({ user: user._id, status: 'active' }).populate('package'),
  ]);
  return success(res, { user: user.toSafeObject(), profile, permissions, effective, subscription });
});

const updateUserStatus = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new AppError('User not found', 404);
  const { isActive, isBlocked, isVerified, blockReason } = req.body;
  if (isActive !== undefined) user.isActive = isActive;
  if (isBlocked !== undefined) user.isBlocked = isBlocked;
  if (isVerified !== undefined) user.isVerified = isVerified;
  if (blockReason !== undefined) user.blockReason = blockReason;
  await user.save();
  await logAudit({
    actorType: 'admin',
    actorId: req.admin._id,
    action: 'user.status_update',
    module: 'users',
    resourceId: user._id,
    details: req.body,
    req,
  });
  return success(res, { user: user.toSafeObject() }, 'User updated');
});

const assignPackage = asyncHandler(async (req, res) => {
  const { packageId, validityDays } = req.body;
  const pkg = await SubscriptionPackage.findById(packageId);
  if (!pkg) throw new AppError('Package not found', 404);

  await UserSubscription.updateMany(
    { user: req.params.id, status: 'active' },
    { status: 'cancelled', cancelledAt: new Date(), cancelReason: 'Admin reassigned' }
  );

  const startDate = new Date();
  const endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + (validityDays || pkg.validityDays));

  const subscription = await UserSubscription.create({
    user: req.params.id,
    package: pkg._id,
    status: 'active',
    startDate,
    endDate,
  });

  return success(res, { subscription }, 'Package assigned');
});

const getUserPermissions = asyncHandler(async (req, res) => {
  let permissions = await UserPermission.findOne({ user: req.params.id });
  if (!permissions) {
    permissions = await UserPermission.create({ user: req.params.id });
  }
  const effective = await getEffectivePermissions(req.params.id);
  return success(res, { permissions, effective });
});

const updateUserPermissions = asyncHandler(async (req, res) => {
  const allowed = [
    'chatEnabled',
    'audioCallEnabled',
    'videoCallEnabled',
    'interestEnabled',
    'customAudioDurationLimit',
    'customVideoDurationLimit',
    'customDailyCallLimit',
    'customMonthlyCallLimit',
    'permissionOverrideEnabled',
    'adminRemarks',
  ];
  const updates = {};
  allowed.forEach((k) => {
    if (req.body[k] !== undefined) updates[k] = req.body[k];
  });
  updates.updatedByAdmin = req.admin._id;

  const permissions = await UserPermission.findOneAndUpdate(
    { user: req.params.id },
    updates,
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  const effective = await getEffectivePermissions(req.params.id);
  await logAudit({
    actorType: 'admin',
    actorId: req.admin._id,
    action: 'user.permissions_update',
    module: 'permissions',
    resourceId: req.params.id,
    details: updates,
    req,
  });

  return success(res, { permissions, effective }, 'Permissions updated');
});

const resetUserPermissions = asyncHandler(async (req, res) => {
  const permissions = await UserPermission.findOneAndUpdate(
    { user: req.params.id },
    {
      chatEnabled: null,
      audioCallEnabled: null,
      videoCallEnabled: null,
      interestEnabled: null,
      customAudioDurationLimit: null,
      customVideoDurationLimit: null,
      customDailyCallLimit: null,
      customMonthlyCallLimit: null,
      permissionOverrideEnabled: false,
      adminRemarks: 'Reset to package permissions',
      updatedByAdmin: req.admin._id,
    },
    { new: true, upsert: true }
  );
  const effective = await getEffectivePermissions(req.params.id);
  return success(res, { permissions, effective }, 'Permissions reset to package');
});

const listCalls = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page || '1', 10));
  const limit = Math.min(100, parseInt(req.query.limit || '20', 10));
  const filter = {};
  if (req.query.callType) filter.callType = req.query.callType;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.from || req.query.to) {
    filter.createdAt = {};
    if (req.query.from) filter.createdAt.$gte = new Date(req.query.from);
    if (req.query.to) filter.createdAt.$lte = new Date(req.query.to);
  }
  if (req.query.q) {
    const users = await User.find({
      $or: [
        { fullName: new RegExp(req.query.q, 'i') },
        { email: new RegExp(req.query.q, 'i') },
      ],
    }).select('_id');
    const ids = users.map((u) => u._id);
    filter.$or = [{ caller: { $in: ids } }, { receiver: { $in: ids } }];
  }

  const [calls, total] = await Promise.all([
    CallSession.find(filter)
      .populate('caller', 'fullName email mobile')
      .populate('receiver', 'fullName email mobile')
      .populate('packageAtCall', 'name')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    CallSession.countDocuments(filter),
  ]);

  return success(res, { calls, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

const listConversations = asyncHandler(async (req, res) => {
  await logAudit({
    actorType: 'admin',
    actorId: req.admin._id,
    action: 'chat.list_access',
    module: 'chat',
    req,
  });

  const page = Math.max(1, parseInt(req.query.page || '1', 10));
  const limit = Math.min(50, parseInt(req.query.limit || '20', 10));
  const [conversations, total] = await Promise.all([
    Conversation.find()
      .populate('participants', 'fullName email')
      .sort({ updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Conversation.countDocuments(),
  ]);

  const withCounts = await Promise.all(
    conversations.map(async (c) => {
      const messageCount = await Message.countDocuments({ conversation: c._id });
      return { ...c.toObject(), messageCount };
    })
  );

  return success(res, {
    conversations: withCounts,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

const listInterests = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page || '1', 10));
  const limit = Math.min(50, parseInt(req.query.limit || '20', 10));
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  const [interests, total] = await Promise.all([
    Interest.find(filter)
      .populate('fromUser', 'fullName email')
      .populate('toUser', 'fullName email')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Interest.countDocuments(filter),
  ]);
  return success(res, { interests, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

const listFriendships = asyncHandler(async (req, res) => {
  const friendships = await Friendship.find({ status: 'active' })
    .populate('users', 'fullName email')
    .sort({ createdAt: -1 })
    .limit(100);
  return success(res, { friendships });
});

const listPayments = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.method === 'manual') filter.method = 'manual';
  if (req.query.method === 'gateway') filter.method = { $ne: 'manual' };
  if (req.query.status) filter.status = String(req.query.status);
  const payments = await Payment.find(filter)
    .select('-razorpaySignature')
    .populate('user', 'fullName email mobile')
    .populate('package', 'name')
    .populate('recordedBy', 'name')
    .sort({ createdAt: -1 })
    .limit(100);
  return success(res, { payments });
});

const listReports = asyncHandler(async (req, res) => {
  const reports = await UserReport.find()
    .populate('reporter', 'fullName email')
    .populate('reportedUser', 'fullName email')
    .sort({ createdAt: -1 });
  return success(res, { reports });
});

const updateReport = asyncHandler(async (req, res) => {
  const report = await UserReport.findByIdAndUpdate(
    req.params.id,
    {
      status: req.body.status,
      resolutionNote: req.body.resolutionNote,
      resolvedBy: req.admin._id,
      resolvedAt: new Date(),
    },
    { new: true }
  );
  if (!report) throw new AppError('Report not found', 404);
  return success(res, { report }, 'Report updated');
});

const sendNotification = asyncHandler(async (req, res) => {
  const { userId, title, body, type } = req.body;
  const notification = await createNotification({ userId, title, body, type: type || 'admin' });
  return success(res, { notification }, 'Notification sent', 201);
});

const listNotifications = asyncHandler(async (req, res) => {
  const notifications = await Notification.find()
    .populate('user', 'fullName email')
    .sort({ createdAt: -1 })
    .limit(100);
  return success(res, { notifications });
});

const listAdmins = asyncHandler(async (req, res) => {
  const admins = await Admin.find().populate('role').select('-refreshTokens');
  return success(res, { admins });
});

const createAdmin = asyncHandler(async (req, res) => {
  const admin = await Admin.create(req.body);
  return success(res, { admin }, 'Admin created', 201);
});

const listRoles = asyncHandler(async (req, res) => {
  const roles = await AdminRole.find();
  return success(res, { roles });
});

const createRole = asyncHandler(async (req, res) => {
  const role = await AdminRole.create(req.body);
  return success(res, { role }, 'Role created', 201);
});

const updateRole = asyncHandler(async (req, res) => {
  const role = await AdminRole.findByIdAndUpdate(req.params.id, req.body, { new: true });
  if (!role) throw new AppError('Role not found', 404);
  return success(res, { role }, 'Role updated');
});

const getSettings = asyncHandler(async (req, res) => {
  const settings = await SystemSetting.find();
  return success(res, { settings });
});

const updateSetting = asyncHandler(async (req, res) => {
  if (req.params.key === 'payment_config') {
    throw new AppError('Update payment settings from the Payments page', 400);
  }
  const setting = await SystemSetting.findOneAndUpdate(
    { key: req.params.key },
    { value: req.body.value, description: req.body.description, group: req.body.group },
    { new: true, upsert: true }
  );
  return success(res, { setting }, 'Setting saved');
});

const listAuditLogs = asyncHandler(async (req, res) => {
  const logs = await AuditLog.find().sort({ createdAt: -1 }).limit(200);
  return success(res, { logs });
});

module.exports = {
  adminLogin,
  dashboardStats,
  listUsers,
  getUserDetail,
  updateUserStatus,
  assignPackage,
  getUserPermissions,
  updateUserPermissions,
  resetUserPermissions,
  listCalls,
  listConversations,
  listInterests,
  listFriendships,
  listPayments,
  listReports,
  updateReport,
  sendNotification,
  listNotifications,
  listAdmins,
  createAdmin,
  listRoles,
  createRole,
  updateRole,
  getSettings,
  updateSetting,
  listAuditLogs,
};
