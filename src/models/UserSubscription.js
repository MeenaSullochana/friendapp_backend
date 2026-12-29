const mongoose = require('mongoose');

const userSubscriptionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    package: { type: mongoose.Schema.Types.ObjectId, ref: 'SubscriptionPackage', required: true },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment' },
    status: {
      type: String,
      enum: ['active', 'expired', 'cancelled', 'pending'],
      default: 'pending',
    },
    startDate: Date,
    endDate: Date,
    autoRenew: { type: Boolean, default: false },
    cancelledAt: Date,
    cancelReason: String,
  },
  { timestamps: true }
);

userSubscriptionSchema.index({ user: 1, status: 1 });
userSubscriptionSchema.index({ endDate: 1 });
userSubscriptionSchema.index({ payment: 1 });

module.exports = mongoose.model('UserSubscription', userSubscriptionSchema);
