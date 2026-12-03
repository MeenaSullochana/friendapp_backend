const mongoose = require('mongoose');

const interestSchema = new mongoose.Schema(
  {
    fromUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    toUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    message: { type: String, maxlength: 300 },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected', 'cancelled'],
      default: 'pending',
    },
    respondedAt: Date,
  },
  { timestamps: true }
);

interestSchema.index({ fromUser: 1, toUser: 1 }, { unique: true });
interestSchema.index({ toUser: 1, status: 1 });
interestSchema.index({ fromUser: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('Interest', interestSchema);
