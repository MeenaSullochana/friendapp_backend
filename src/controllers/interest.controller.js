const { Interest, Friendship, Conversation } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const { assertCanSendInterest } = require('../services/permission.service');
const { createNotification } = require('../services/notification.service');

const sendInterest = asyncHandler(async (req, res) => {
  const toUser = req.body.toUserId || req.body.toUser;
  if (!toUser) throw new AppError('toUserId is required', 400);
  if (String(toUser) === String(req.user._id)) {
    throw new AppError('Cannot send interest to yourself', 400);
  }

  const perms = await assertCanSendInterest(req.user._id);

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const sentToday = await Interest.countDocuments({
    fromUser: req.user._id,
    createdAt: { $gte: startOfDay },
  });
  if (perms.interestLimitPerDay > 0 && sentToday >= perms.interestLimitPerDay) {
    throw new AppError('Daily interest limit reached', 403);
  }

  const existing = await Interest.findOne({ fromUser: req.user._id, toUser });
  if (existing) throw new AppError('Interest already sent', 409);

  const reverse = await Interest.findOne({
    fromUser: toUser,
    toUser: req.user._id,
    status: 'pending',
  });

  if (reverse) {
    reverse.status = 'accepted';
    reverse.respondedAt = new Date();
    await reverse.save();
    await Friendship.create({
      users: [req.user._id, toUser],
      initiatedBy: toUser,
      interest: reverse._id,
    });
    let conversation = await Conversation.findOne({
      participants: { $all: [req.user._id, toUser], $size: 2 },
    });
    if (!conversation) {
      conversation = await Conversation.create({
        participants: [req.user._id, toUser],
      });
    }
    return success(res, { interest: reverse, autoAccepted: true }, 'Mutual interest accepted');
  }

  const interest = await Interest.create({
    fromUser: req.user._id,
    toUser,
    message: req.body.message,
  });

  await createNotification({
    userId: toUser,
    title: 'New interest',
    body: `${req.user.fullName || 'Someone'} expressed interest in you`,
    type: 'interest',
    data: { interestId: String(interest._id) },
  });

  return success(res, { interest }, 'Interest sent', 201);
});

const getSent = asyncHandler(async (req, res) => {
  const interests = await Interest.find({ fromUser: req.user._id })
    .populate('toUser', 'fullName email mobile isOnline')
    .sort({ createdAt: -1 });
  return success(res, { interests });
});

const getReceived = asyncHandler(async (req, res) => {
  const interests = await Interest.find({ toUser: req.user._id })
    .populate('fromUser', 'fullName email mobile isOnline')
    .sort({ createdAt: -1 });
  return success(res, { interests });
});

const acceptInterest = asyncHandler(async (req, res) => {
  const interest = await Interest.findById(req.params.id);
  if (!interest) throw new AppError('Interest not found', 404);
  if (String(interest.toUser) !== String(req.user._id)) {
    throw new AppError('Only the receiver can accept', 403);
  }
  if (interest.status !== 'pending') throw new AppError('Interest is not pending', 400);

  interest.status = 'accepted';
  interest.respondedAt = new Date();
  await interest.save();

  const friendship = await Friendship.create({
    users: [interest.fromUser, interest.toUser],
    initiatedBy: interest.fromUser,
    interest: interest._id,
  });

  let conversation = await Conversation.findOne({
    participants: { $all: [interest.fromUser, interest.toUser], $size: 2 },
  });
  if (!conversation) {
    conversation = await Conversation.create({
      participants: [interest.fromUser, interest.toUser],
    });
  }

  await createNotification({
    userId: interest.fromUser,
    title: 'Interest accepted',
    body: `${req.user.fullName || 'Someone'} accepted your interest`,
    type: 'friend',
    data: { friendshipId: String(friendship._id) },
  });

  return success(res, { interest, friendship }, 'Interest accepted');
});

const rejectInterest = asyncHandler(async (req, res) => {
  const interest = await Interest.findById(req.params.id);
  if (!interest) throw new AppError('Interest not found', 404);
  if (String(interest.toUser) !== String(req.user._id)) {
    throw new AppError('Only the receiver can reject', 403);
  }
  if (interest.status !== 'pending') throw new AppError('Interest is not pending', 400);
  interest.status = 'rejected';
  interest.respondedAt = new Date();
  await interest.save();
  return success(res, { interest }, 'Interest rejected');
});

const cancelInterest = asyncHandler(async (req, res) => {
  const interest = await Interest.findById(req.params.id);
  if (!interest) throw new AppError('Interest not found', 404);
  if (String(interest.fromUser) !== String(req.user._id)) {
    throw new AppError('Only the sender can cancel', 403);
  }
  if (interest.status !== 'pending') throw new AppError('Interest is not pending', 400);
  interest.status = 'cancelled';
  await interest.save();
  return success(res, { interest }, 'Interest cancelled');
});

module.exports = {
  sendInterest,
  getSent,
  getReceived,
  acceptInterest,
  rejectInterest,
  cancelInterest,
};
