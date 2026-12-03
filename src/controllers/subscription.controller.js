const { UserSubscription, SubscriptionPackage, Payment } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const { getActiveSubscription } = require('../services/permission.service');

const purchase = asyncHandler(async (req, res) => {
  const { packageId, paymentId } = req.body;
  const pkg = await SubscriptionPackage.findById(packageId);
  if (!pkg || !pkg.isActive) throw new AppError('Package not available', 404);

  if (paymentId) {
    const payment = await Payment.findById(paymentId);
    if (!payment || payment.status !== 'paid') {
      throw new AppError('Payment not verified', 400);
    }
    if (String(payment.user) !== String(req.user._id)) {
      throw new AppError('Payment does not belong to user', 403);
    }
  } else if (pkg.price > 0) {
    throw new AppError('Payment required for this package', 400);
  }

  const existing = await getActiveSubscription(req.user._id);
  if (existing) {
    existing.status = 'cancelled';
    existing.cancelledAt = new Date();
    existing.cancelReason = 'Upgraded/replaced';
    await existing.save();
  }

  const startDate = new Date();
  const endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + pkg.validityDays);

  const subscription = await UserSubscription.create({
    user: req.user._id,
    package: pkg._id,
    payment: paymentId,
    status: 'active',
    startDate,
    endDate,
  });

  return success(res, { subscription }, 'Subscription activated', 201);
});

const mySubscription = asyncHandler(async (req, res) => {
  const subscription = await getActiveSubscription(req.user._id);
  return success(res, { subscription });
});

const history = asyncHandler(async (req, res) => {
  const subscriptions = await UserSubscription.find({ user: req.user._id })
    .populate('package')
    .sort({ createdAt: -1 });
  return success(res, { subscriptions });
});

const cancel = asyncHandler(async (req, res) => {
  const subscription = await getActiveSubscription(req.user._id);
  if (!subscription) throw new AppError('No active subscription', 404);
  subscription.status = 'cancelled';
  subscription.cancelledAt = new Date();
  subscription.cancelReason = req.body.reason || 'User cancelled';
  await subscription.save();
  return success(res, { subscription }, 'Subscription cancelled');
});

module.exports = {
  purchase,
  mySubscription,
  history,
  cancel,
};
