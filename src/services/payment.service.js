const fs = require('fs');
const { Payment, SubscriptionPackage, UserSubscription, SystemSetting } = require('../models');
const AppError = require('../utils/AppError');
const config = require('../config');
const cloudinary = require('../config/cloudinary');
const { creditWallet } = require('./wallet.service');
const { createNotification } = require('./notification.service');

const PAYMENT_CONFIG_KEY = 'payment_config';
const PAYMENT_MODES = ['manual', 'gateway'];

const isGatewayConfigured = () => Boolean(config.razorpay.keyId && config.razorpay.keySecret);

const getPaymentConfig = async () => {
  const setting = await SystemSetting.findOne({ key: PAYMENT_CONFIG_KEY });
  const value = setting?.value && typeof setting.value === 'object' ? setting.value : {};
  return {
    mode: PAYMENT_MODES.includes(value.mode) ? value.mode : 'gateway',
    qrCodeUrl: value.qrCodeUrl || '',
    upiId: value.upiId || '',
  };
};

const savePaymentConfig = async (updates) => {
  const next = { ...(await getPaymentConfig()), ...updates };
  if (!PAYMENT_MODES.includes(next.mode)) throw new AppError('Invalid payment mode', 400);
  await SystemSetting.findOneAndUpdate(
    { key: PAYMENT_CONFIG_KEY },
    {
      value: next,
      description: 'Payment mode (manual / gateway) and manual payment QR code',
      group: 'payments',
    },
    { upsert: true, new: true }
  );
  return next;
};

const discardUpload = (file) => {
  if (file?.path) fs.unlink(file.path, () => {});
};

const storeUpload = async (file, folder = 'payments') => {
  if (config.uploadProvider === 'cloudinary' && config.cloudinary.cloudName) {
    const result = await cloudinary.uploader.upload(file.path, { folder: `friendapp/${folder}` });
    discardUpload(file);
    return result.secure_url;
  }
  return `/uploads/${file.filename}`;
};

const absoluteUrl = (req, url) => {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  return `${req.protocol}://${req.get('host')}${url}`;
};

const activateSubscription = async ({ userId, pkg, paymentId, reason = 'Upgraded/replaced' }) => {
  if (paymentId) {
    const existing = await UserSubscription.findOne({ payment: paymentId });
    if (existing) return existing;
  }

  const startDate = new Date();
  await UserSubscription.updateMany(
    { user: userId, status: 'active' },
    { status: 'cancelled', cancelledAt: startDate, cancelReason: reason }
  );

  const endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + pkg.validityDays);

  const subscription = await UserSubscription.create({
    user: userId,
    package: pkg._id,
    payment: paymentId,
    status: 'active',
    startDate,
    endDate,
  });

  try {
    await createNotification({
      userId,
      title: 'Subscription activated',
      body: `Your ${pkg.name} package is active until ${endDate.toDateString()}.`,
      type: 'subscription',
      data: { subscriptionId: String(subscription._id), packageId: String(pkg._id) },
    });
  } catch (err) {
    console.warn('Subscription notification failed:', err.message);
  }

  return subscription;
};

const findPaymentSubscription = (paymentId) => UserSubscription.findOne({ payment: paymentId });

/**
 * Marks a payment paid exactly once and applies its effects
 * (subscription activation or wallet credit).
 */
const settlePayment = async (paymentId, details = {}) => {
  const before = await Payment.findById(paymentId);
  if (!before) throw new AppError('Payment not found', 404);

  const payment = await Payment.findOneAndUpdate(
    { _id: paymentId, status: { $in: ['created', 'pending', 'failed'] } },
    { $set: { ...details, status: 'paid', verifiedAt: new Date(), failureReason: '' } },
    { new: true }
  );

  if (!payment) {
    const current = await Payment.findById(paymentId);
    return {
      payment: current,
      subscription: await findPaymentSubscription(paymentId),
      alreadySettled: true,
    };
  }

  try {
    let subscription = null;
    if (payment.purpose === 'subscription' && payment.package) {
      const pkg = await SubscriptionPackage.findById(payment.package);
      if (!pkg) throw new AppError('Package for this payment no longer exists', 404);
      subscription = await activateSubscription({ userId: payment.user, pkg, paymentId: payment._id });
      payment.subscription = subscription._id;
      await payment.save();
    } else if (payment.purpose === 'wallet_topup') {
      await creditWallet({
        userId: payment.user,
        amount: payment.amount,
        category: 'wallet_credit',
        reference: `rzp_${payment.razorpayPaymentId || payment._id}`,
        description: 'Wallet top-up via Razorpay',
        metadata: { paymentId: payment._id },
      });
    }
    return { payment, subscription, alreadySettled: false };
  } catch (err) {
    await Payment.updateOne({ _id: payment._id }, { status: 'pending' });
    throw err;
  }
};

module.exports = {
  PAYMENT_CONFIG_KEY,
  PAYMENT_MODES,
  isGatewayConfigured,
  getPaymentConfig,
  savePaymentConfig,
  storeUpload,
  discardUpload,
  absoluteUrl,
  activateSubscription,
  findPaymentSubscription,
  settlePayment,
};
