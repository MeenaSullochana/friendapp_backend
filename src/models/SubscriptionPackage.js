const mongoose = require('mongoose');

const subscriptionPackageSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    description: { type: String, maxlength: 1000 },
    price: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },
    validityDays: { type: Number, required: true, min: 1 },
    interestLimitPerDay: { type: Number, default: 5, min: 0 },
    chatEnabled: { type: Boolean, default: true },
    audioCallingEnabled: { type: Boolean, default: false },
    videoCallingEnabled: { type: Boolean, default: false },
    audioCallDurationLimit: { type: Number, default: 0, comment: 'minutes per call' },
    videoCallDurationLimit: { type: Number, default: 0, comment: 'minutes per call' },
    dailyCallLimit: { type: Number, default: 0 },
    monthlyCallLimit: { type: Number, default: 0 },
    priorityProfileVisibility: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);

subscriptionPackageSchema.index({ isActive: 1, sortOrder: 1 });

module.exports = mongoose.model('SubscriptionPackage', subscriptionPackageSchema);
