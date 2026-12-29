const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    package: { type: mongoose.Schema.Types.ObjectId, ref: 'SubscriptionPackage' },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },
    purpose: {
      type: String,
      enum: ['subscription', 'wallet_topup', 'other'],
      default: 'subscription',
    },
    status: {
      type: String,
      enum: ['created', 'pending', 'paid', 'failed', 'refunded'],
      default: 'created',
    },
    method: { type: String, enum: ['gateway', 'manual'], default: 'gateway' },
    gatewayMethod: String,
    proofUrl: String,
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    subscription: { type: mongoose.Schema.Types.ObjectId, ref: 'UserSubscription' },
    failureReason: String,
    razorpayOrderId: { type: String, unique: true, sparse: true },
    razorpayPaymentId: { type: String, unique: true, sparse: true },
    razorpaySignature: String,
    receipt: String,
    notes: mongoose.Schema.Types.Mixed,
    verifiedAt: Date,
  },
  { timestamps: true }
);

paymentSchema.index({ user: 1, createdAt: -1 });
paymentSchema.index({ status: 1 });

module.exports = mongoose.model('Payment', paymentSchema);
