const mongoose = require('mongoose');

const friendshipSchema = new mongoose.Schema(
  {
    users: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }],
    initiatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    interest: { type: mongoose.Schema.Types.ObjectId, ref: 'Interest' },
    status: { type: String, enum: ['active', 'removed'], default: 'active' },
  },
  { timestamps: true }
);

friendshipSchema.index({ users: 1 });
friendshipSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('Friendship', friendshipSchema);
