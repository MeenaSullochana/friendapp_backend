const { UserSubscription, SubscriptionPackage, Payment } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const { getActiveSubscription } = require('../services/permission.service');
const { activateSubscription, findPaymentSubscription } = require('../services/payment.service');

const purchase = asyncHandler(async (req, res) => {
  const { packageId, paymentId } = req.body;
  const pkg = await SubscriptionPackage.findById(packageId);
  if (!pkg || !pkg.isActive) throw new AppError('Package not available', 404);

  let payment = null;
  if (paymentId) {
    payment = await Payment.findById(paymentId);
    if (!payment || payment.status !== 'paid') {
      throw new AppError('Payment not verified', 400);
    }
    if (String(payment.user) !== String(req.user._id)) {
      throw new AppError('Payment does not belong to user', 403);
    }
    if (payment.purpose !== 'subscription' || String(payment.package) !== String(pkg._id)) {
      throw new AppError('Payment does not match this package', 400);
    }
    // Payments now activate their subscription automatically, so a follow-up
    // purchase call returns that subscription instead of creating another.
    const existing = await findPaymentSubscription(payment._id);
    if (existing) return success(res, { subscription: existing }, 'Subscription already activated');
  } else if (pkg.price > 0) {
    throw new AppError('Payment required for this package', 400);
  }

  const subscription = await activateSubscription({
    userId: req.user._id,
    pkg,
    paymentId: payment?._id,
  });
  if (payment) await Payment.updateOne({ _id: payment._id }, { subscription: subscription._id });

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
