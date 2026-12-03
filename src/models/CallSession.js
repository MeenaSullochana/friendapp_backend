const mongoose = require('mongoose');

const callSessionSchema = new mongoose.Schema(
  {
    caller: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    receiver: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    callType: { type: String, enum: ['AUDIO', 'VIDEO'], required: true },
    status: {
      type: String,
      enum: [
        'INITIATED',
        'RINGING',
        'ACCEPTED',
        'REJECTED',
        'MISSED',
        'ONGOING',
        'COMPLETED',
        'CANCELLED',
        'FAILED',
      ],
      default: 'INITIATED',
    },
    channelName: { type: String, required: true, unique: true },
    agoraUidCaller: Number,
    agoraUidReceiver: Number,
    initiatedAt: { type: Date, default: Date.now },
    ringingAt: Date,
    acceptedAt: Date,
    startedAt: Date,
    endedAt: Date,
    durationSeconds: { type: Number, default: 0 },
    endReason: String,
    creditsCharged: { type: Number, default: 0 },
    packageAtCall: { type: mongoose.Schema.Types.ObjectId, ref: 'SubscriptionPackage' },
    metadata: mongoose.Schema.Types.Mixed,
  },
  { timestamps: true }
);

callSessionSchema.index({ caller: 1, createdAt: -1 });
callSessionSchema.index({ receiver: 1, createdAt: -1 });
callSessionSchema.index({ callType: 1, status: 1 });
callSessionSchema.index({ status: 1, initiatedAt: 1 });

module.exports = mongoose.model('CallSession', callSessionSchema);
