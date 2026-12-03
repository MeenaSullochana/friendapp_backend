const { CallSession } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const agoraService = require('../services/agora.service');

const createToken = asyncHandler(async (req, res) => {
  const { channelName, uid, role } = req.body;
  if (!channelName || uid === undefined) {
    throw new AppError('channelName and uid are required', 400);
  }
  const token = agoraService.generateRtcToken({ channelName, uid, role });
  return success(res, token, 'Token generated');
});

const initiateCall = asyncHandler(async (req, res) => {
  const { receiverId, callType } = req.body;
  if (!receiverId || !['AUDIO', 'VIDEO'].includes(callType)) {
    throw new AppError('receiverId and valid callType are required', 400);
  }
  const io = req.app.get('io');
  const result = await agoraService.initiateCall({
    callerId: req.user._id,
    receiverId,
    callType,
    io,
  });
  return success(res, result, 'Call initiated', 201);
});

const acceptCall = asyncHandler(async (req, res) => {
  const result = await agoraService.acceptCall({
    callId: req.body.callId || req.params.id,
    userId: req.user._id,
  });
  const io = req.app.get('io');
  if (io) {
    io.to(`user:${result.call.caller}`).emit('call_accepted', {
      callId: result.call._id,
      channelName: result.call.channelName,
    });
  }
  return success(res, result, 'Call accepted');
});

const rejectCall = asyncHandler(async (req, res) => {
  const call = await agoraService.rejectCall({
    callId: req.body.callId || req.params.id,
    userId: req.user._id,
  });
  const io = req.app.get('io');
  if (io) {
    io.to(`user:${call.caller}`).emit('call_rejected', { callId: call._id });
  }
  return success(res, { call }, 'Call rejected');
});

const endCall = asyncHandler(async (req, res) => {
  const call = await agoraService.endCall({
    callId: req.body.callId || req.params.id,
    userId: req.user._id,
    endReason: req.body.endReason || 'user_ended',
  });
  const io = req.app.get('io');
  if (io) {
    io.to(`user:${call.caller}`).emit('call_ended', { callId: call._id, status: call.status });
    io.to(`user:${call.receiver}`).emit('call_ended', { callId: call._id, status: call.status });
  }
  return success(res, { call }, 'Call ended');
});

const renewToken = asyncHandler(async (req, res) => {
  const token = await agoraService.renewToken({
    callId: req.body.callId,
    userId: req.user._id,
  });
  return success(res, token, 'Token renewed');
});

const callHistory = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page || '1', 10));
  const limit = Math.min(50, parseInt(req.query.limit || '20', 10));
  const filter = {
    $or: [{ caller: req.user._id }, { receiver: req.user._id }],
  };
  if (req.query.callType) filter.callType = req.query.callType;

  const [calls, total] = await Promise.all([
    CallSession.find(filter)
      .populate('caller', 'fullName')
      .populate('receiver', 'fullName')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    CallSession.countDocuments(filter),
  ]);

  return success(res, { calls, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

const getCall = asyncHandler(async (req, res) => {
  const call = await CallSession.findById(req.params.id)
    .populate('caller', 'fullName')
    .populate('receiver', 'fullName');
  if (!call) throw new AppError('Call not found', 404);
  const isParticipant =
    String(call.caller._id || call.caller) === String(req.user._id) ||
    String(call.receiver._id || call.receiver) === String(req.user._id);
  if (!isParticipant) throw new AppError('Not authorized', 403);
  return success(res, { call });
});

module.exports = {
  createToken,
  initiateCall,
  acceptCall,
  rejectCall,
  endCall,
  renewToken,
  callHistory,
  getCall,
};
