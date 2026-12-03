const { Conversation, Message } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const { assertCanChat } = require('../services/permission.service');

const createConversation = asyncHandler(async (req, res) => {
  const otherUserId = req.body.userId;
  if (!otherUserId) throw new AppError('userId is required', 400);
  await assertCanChat(req.user._id, otherUserId);

  let conversation = await Conversation.findOne({
    participants: { $all: [req.user._id, otherUserId], $size: 2 },
  });

  if (!conversation) {
    conversation = await Conversation.create({
      participants: [req.user._id, otherUserId],
      unreadCounts: { [String(req.user._id)]: 0, [String(otherUserId)]: 0 },
    });
  }

  return success(res, { conversation }, 'Conversation ready', 201);
});

const getConversations = asyncHandler(async (req, res) => {
  const conversations = await Conversation.find({ participants: req.user._id })
    .populate('participants', 'fullName isOnline lastSeenAt')
    .populate('lastMessage')
    .sort({ lastMessageAt: -1 });
  return success(res, { conversations });
});

const getMessages = asyncHandler(async (req, res) => {
  const conversation = await Conversation.findById(req.params.conversationId);
  if (!conversation) throw new AppError('Conversation not found', 404);
  if (!conversation.participants.some((p) => String(p) === String(req.user._id))) {
    throw new AppError('Not a participant', 403);
  }

  const page = Math.max(1, parseInt(req.query.page || '1', 10));
  const limit = Math.min(100, parseInt(req.query.limit || '50', 10));
  const skip = (page - 1) * limit;

  const [messages, total] = await Promise.all([
    Message.find({ conversation: conversation._id, isDeleted: false })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('sender', 'fullName'),
    Message.countDocuments({ conversation: conversation._id, isDeleted: false }),
  ]);

  return success(res, {
    messages: messages.reverse(),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

const sendMessage = asyncHandler(async (req, res) => {
  const { conversationId, content, type = 'text', mediaUrl } = req.body;
  const conversation = await Conversation.findById(conversationId);
  if (!conversation) throw new AppError('Conversation not found', 404);
  if (!conversation.participants.some((p) => String(p) === String(req.user._id))) {
    throw new AppError('Not a participant', 403);
  }

  const other = conversation.participants.find((p) => String(p) !== String(req.user._id));
  await assertCanChat(req.user._id, other);

  const message = await Message.create({
    conversation: conversation._id,
    sender: req.user._id,
    type,
    content,
    mediaUrl,
    readBy: [req.user._id],
  });

  conversation.lastMessage = message._id;
  conversation.lastMessageAt = new Date();
  const otherKey = String(other);
  const current = conversation.unreadCounts?.get?.(otherKey) || 0;
  conversation.unreadCounts.set(otherKey, current + 1);
  conversation.unreadCounts.set(String(req.user._id), 0);
  await conversation.save();

  const io = req.app.get('io');
  if (io) {
    io.to(`user:${other}`).emit('receive_message', {
      message,
      conversationId: conversation._id,
    });
  }

  return success(res, { message }, 'Message sent', 201);
});

const deleteMessage = asyncHandler(async (req, res) => {
  const message = await Message.findById(req.params.id);
  if (!message) throw new AppError('Message not found', 404);
  if (String(message.sender) !== String(req.user._id)) {
    throw new AppError('Only sender can delete', 403);
  }
  message.isDeleted = true;
  message.content = '';
  message.mediaUrl = undefined;
  await message.save();
  return success(res, {}, 'Message deleted');
});

const markRead = asyncHandler(async (req, res) => {
  const conversation = await Conversation.findById(req.params.conversationId);
  if (!conversation) throw new AppError('Conversation not found', 404);
  if (!conversation.participants.some((p) => String(p) === String(req.user._id))) {
    throw new AppError('Not a participant', 403);
  }

  await Message.updateMany(
    {
      conversation: conversation._id,
      sender: { $ne: req.user._id },
      readBy: { $ne: req.user._id },
    },
    { $addToSet: { readBy: req.user._id } }
  );

  conversation.unreadCounts.set(String(req.user._id), 0);
  await conversation.save();

  const other = conversation.participants.find((p) => String(p) !== String(req.user._id));
  const io = req.app.get('io');
  if (io) {
    io.to(`user:${other}`).emit('message_read', {
      conversationId: conversation._id,
      userId: req.user._id,
    });
  }

  return success(res, {}, 'Messages marked as read');
});

module.exports = {
  createConversation,
  getConversations,
  getMessages,
  sendMessage,
  deleteMessage,
  markRead,
};
