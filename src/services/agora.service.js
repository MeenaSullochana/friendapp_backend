const { RtcTokenBuilder, RtcRole } = require('agora-access-token');
const { v4: uuidv4 } = require('uuid');
const config = require('../config');
const AppError = require('../utils/AppError');
const { CallSession } = require('../models');
const { assertCanCall, getEffectivePermissions } = require('./permission.service');
const { createNotification } = require('./notification.service');

const generateChannelName = () => `call_${uuidv4().replace(/-/g, '')}`;

const generateRtcToken = ({ channelName, uid, role = 'publisher', expireSeconds }) => {
  if (!config.agora.appId || !config.agora.appCertificate) {
    throw new AppError('Agora is not configured on the server', 503);
  }

  const expiry = expireSeconds || config.agora.tokenExpiry;
  const privilegeExpireTs = Math.floor(Date.now() / 1000) + expiry;
  const rtcRole = role === 'subscriber' ? RtcRole.SUBSCRIBER : RtcRole.PUBLISHER;

  const token = RtcTokenBuilder.buildTokenWithUid(
    config.agora.appId,
    config.agora.appCertificate,
    channelName,
    Number(uid),
    rtcRole,
    privilegeExpireTs
  );

  return {
    token,
    appId: config.agora.appId,
    channelName,
    uid: Number(uid),
    expireAt: privilegeExpireTs,
  };
};

const initiateCall = async ({ callerId, receiverId, callType, io }) => {
  const { perms } = await assertCanCall(callerId, receiverId, callType);
  const channelName = generateChannelName();
  const callerUid = Math.floor(Math.random() * 1000000) + 1;
  const receiverUid = Math.floor(Math.random() * 1000000) + 1;

  const call = await CallSession.create({
    caller: callerId,
    receiver: receiverId,
    callType,
    status: 'RINGING',
    channelName,
    agoraUidCaller: callerUid,
    agoraUidReceiver: receiverUid,
    ringingAt: new Date(),
    packageAtCall: perms.package?._id,
  });

  const callerToken = generateRtcToken({ channelName, uid: callerUid });
  const durationLimit =
    callType === 'AUDIO' ? perms.audioCallDurationLimit : perms.videoCallDurationLimit;

  if (io) {
    io.to(`user:${receiverId}`).emit('incoming_call', {
      callId: call._id,
      callType,
      channelName,
      callerId,
      durationLimit,
    });
  }

  await createNotification({
    userId: receiverId,
    title: `Incoming ${callType.toLowerCase()} call`,
    body: 'You have an incoming call',
    type: 'call',
    data: { callId: String(call._id), callType },
  });

  scheduleCallTimeout(call._id, io);

  return {
    call,
    token: callerToken,
    durationLimitMinutes: durationLimit,
  };
};

const scheduleCallTimeout = (callId, io) => {
  const timeoutMs = config.callRingTimeoutSeconds * 1000;
  setTimeout(async () => {
    try {
      const call = await CallSession.findById(callId);
      if (!call || !['INITIATED', 'RINGING'].includes(call.status)) return;
      call.status = 'MISSED';
      call.endedAt = new Date();
      call.endReason = 'ring_timeout';
      await call.save();
      if (io) {
        io.to(`user:${call.caller}`).emit('call_ended', { callId: call._id, status: 'MISSED' });
        io.to(`user:${call.receiver}`).emit('call_ended', { callId: call._id, status: 'MISSED' });
      }
    } catch (err) {
      console.error('Call timeout cleanup failed:', err.message);
    }
  }, timeoutMs);
};

const acceptCall = async ({ callId, userId }) => {
  const call = await CallSession.findById(callId);
  if (!call) throw new AppError('Call not found', 404);
  if (String(call.receiver) !== String(userId)) throw new AppError('Only receiver can accept', 403);
  if (!['INITIATED', 'RINGING'].includes(call.status)) {
    throw new AppError(`Call cannot be accepted in status ${call.status}`, 400);
  }

  call.status = 'ONGOING';
  call.acceptedAt = new Date();
  call.startedAt = new Date();
  await call.save();

  const token = generateRtcToken({
    channelName: call.channelName,
    uid: call.agoraUidReceiver,
  });

  return { call, token };
};

const rejectCall = async ({ callId, userId }) => {
  const call = await CallSession.findById(callId);
  if (!call) throw new AppError('Call not found', 404);
  if (String(call.receiver) !== String(userId)) throw new AppError('Only receiver can reject', 403);
  if (!['INITIATED', 'RINGING'].includes(call.status)) {
    throw new AppError(`Call cannot be rejected in status ${call.status}`, 400);
  }
  call.status = 'REJECTED';
  call.endedAt = new Date();
  call.endReason = 'rejected';
  await call.save();
  return call;
};

const endCall = async ({ callId, userId, endReason = 'user_ended' }) => {
  const call = await CallSession.findById(callId);
  if (!call) throw new AppError('Call not found', 404);

  const isParticipant =
    String(call.caller) === String(userId) || String(call.receiver) === String(userId);
  if (!isParticipant) throw new AppError('Not a call participant', 403);

  if (['COMPLETED', 'REJECTED', 'MISSED', 'CANCELLED', 'FAILED'].includes(call.status)) {
    return call;
  }

  const now = new Date();
  if (['INITIATED', 'RINGING'].includes(call.status)) {
    call.status = String(call.caller) === String(userId) ? 'CANCELLED' : 'MISSED';
    call.endedAt = now;
    call.endReason = endReason;
    await call.save();
    return call;
  }

  call.status = 'COMPLETED';
  call.endedAt = now;
  call.endReason = endReason;
  if (call.startedAt) {
    call.durationSeconds = Math.max(0, Math.floor((now - call.startedAt) / 1000));
  }
  await call.save();
  return call;
};

const renewToken = async ({ callId, userId }) => {
  const call = await CallSession.findById(callId);
  if (!call) throw new AppError('Call not found', 404);
  if (!['ONGOING', 'ACCEPTED'].includes(call.status)) {
    throw new AppError('Call is not active', 400);
  }

  let uid;
  if (String(call.caller) === String(userId)) uid = call.agoraUidCaller;
  else if (String(call.receiver) === String(userId)) uid = call.agoraUidReceiver;
  else throw new AppError('Not a call participant', 403);

  return generateRtcToken({ channelName: call.channelName, uid });
};

module.exports = {
  generateRtcToken,
  generateChannelName,
  initiateCall,
  acceptCall,
  rejectCall,
  endCall,
  renewToken,
  getEffectivePermissions,
};
