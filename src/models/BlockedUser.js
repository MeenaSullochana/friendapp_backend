const mongoose = require('mongoose');

const blockedUserSchema = new mongoose.Schema(
  {
    blocker: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    blocked: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reason: String,
  },
  { timestamps: true }
);

blockedUserSchema.index({ blocker: 1, blocked: 1 }, { unique: true });
blockedUserSchema.index({ blocked: 1 });

module.exports = mongoose.model('BlockedUser', blockedUserSchema);
