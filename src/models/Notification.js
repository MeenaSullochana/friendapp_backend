const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true },
    body: { type: String, required: true },
    type: {
      type: String,
      enum: [
        'interest',
        'friend',
        'chat',
        'call',
        'payment',
        'subscription',
        'system',
        'admin',
      ],
      default: 'system',
    },
    data: mongoose.Schema.Types.Mixed,
    isRead: { type: Boolean, default: false },
    sentVia: [{ type: String, enum: ['in_app', 'push', 'email'] }],
  },
  { timestamps: true }
);

notificationSchema.index({ user: 1, isRead: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
