const mongoose = require('mongoose');

const userReportSchema = new mongoose.Schema(
  {
    reporter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reportedUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reportedMessage: { type: mongoose.Schema.Types.ObjectId, ref: 'Message' },
    reportedConversation: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation' },
    type: {
      type: String,
      enum: ['user', 'message', 'conversation', 'complaint'],
      required: true,
    },
    reason: { type: String, required: true, maxlength: 500 },
    description: { type: String, maxlength: 2000 },
    status: {
      type: String,
      enum: ['open', 'under_review', 'resolved', 'dismissed'],
      default: 'open',
    },
    resolutionNote: String,
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    resolvedAt: Date,
  },
  { timestamps: true }
);

userReportSchema.index({ status: 1, createdAt: -1 });
userReportSchema.index({ reportedUser: 1 });

module.exports = mongoose.model('UserReport', userReportSchema);
