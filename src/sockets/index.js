const jwt = require('jsonwebtoken');
const config = require('../config');
const { User, Conversation, Message } = require('../models');
const { assertCanChat } = require('../services/permission.service');

const onlineUsers = new Map();

const initSockets = (io) => {
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token || socket.handshake.query?.token;
      if (!token) return next(new Error('Authentication required'));
      const decoded = jwt.verify(token, config.jwt.secret);
      if (decoded.type !== 'user') return next(new Error('Invalid token type'));
      const user = await User.findById(decoded.id);
      if (!user || !user.isActive || user.isBlocked) return next(new Error('Unauthorized'));
      socket.user = user;
      return next();
    } catch (err) {
      return next(new Error('Authentication failed'));
    }
  });

  io.on('connection', async (socket) => {
    const userId = String(socket.user._id);
    onlineUsers.set(userId, socket.id);
    socket.join(`user:${userId}`);

    await User.findByIdAndUpdate(userId, { isOnline: true, lastSeenAt: new Date() });
    io.emit('user_online', { userId });

    socket.on('send_message', async (payload, ack) => {
      try {
        const { conversationId, content, type = 'text', mediaUrl } = payload || {};
        const conversation = await Conversation.findById(conversationId);
        if (!conversation) throw new Error('Conversation not found');
        if (!conversation.participants.some((p) => String(p) === userId)) {
          throw new Error('Not a participant');
        }
        const other = conversation.participants.find((p) => String(p) !== userId);
        await assertCanChat(userId, other);

        const message = await Message.create({
          conversation: conversation._id,
          sender: userId,
          type,
          content,
          mediaUrl,
          readBy: [userId],
        });

        conversation.lastMessage = message._id;
        conversation.lastMessageAt = new Date();
        const otherKey = String(other);
        const current = conversation.unreadCounts?.get?.(otherKey) || 0;
        conversation.unreadCounts.set(otherKey, current + 1);
        conversation.unreadCounts.set(userId, 0);
        await conversation.save();

        io.to(`user:${other}`).emit('receive_message', {
          message,
          conversationId: conversation._id,
        });
        if (typeof ack === 'function') ack({ success: true, message });
      } catch (err) {
        if (typeof ack === 'function') ack({ success: false, message: err.message });
      }
    });

    socket.on('typing_start', ({ conversationId, toUserId }) => {
      if (toUserId) io.to(`user:${toUserId}`).emit('typing_start', { conversationId, userId });
    });

    socket.on('typing_stop', ({ conversationId, toUserId }) => {
      if (toUserId) io.to(`user:${toUserId}`).emit('typing_stop', { conversationId, userId });
    });

    socket.on('message_read', async ({ conversationId }) => {
      const conversation = await Conversation.findById(conversationId);
      if (!conversation) return;
      await Message.updateMany(
        { conversation: conversationId, sender: { $ne: userId }, readBy: { $ne: userId } },
        { $addToSet: { readBy: userId } }
      );
      conversation.unreadCounts.set(userId, 0);
      await conversation.save();
      const other = conversation.participants.find((p) => String(p) !== userId);
      io.to(`user:${other}`).emit('message_read', { conversationId, userId });
    });

    socket.on('disconnect', async () => {
      onlineUsers.delete(userId);
      await User.findByIdAndUpdate(userId, { isOnline: false, lastSeenAt: new Date() });
      io.emit('user_offline', { userId });
    });
  });
};

module.exports = { initSockets, onlineUsers };
