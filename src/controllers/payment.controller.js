const crypto = require('crypto');
const mongoose = require('mongoose');
const Razorpay = require('razorpay');
const { Payment, SubscriptionPackage, User, UserSubscription } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const config = require('../config');
const { logAudit } = require('../services/audit.service');
const {
  PAYMENT_MODES,
  isGatewayConfigured,
  getPaymentConfig,
  savePaymentConfig,
  storeUpload,
  discardUpload,
  absoluteUrl,
  settlePayment,
} = require('../services/payment.service');
const { v4: uuidv4 } = require('uuid');

const MANUAL_STATUSES = ['paid', 'pending', 'failed'];

const getRazorpay = () => {
  if (!isGatewayConfigured()) {
    throw new AppError('Razorpay is not configured', 503);
  }
  return new Razorpay({
    key_id: config.razorpay.keyId,
    key_secret: config.razorpay.keySecret,
  });
};

const verifyHmac = (secret, payload, signature) => {
  const expected = Buffer.from(crypto.createHmac('sha256', secret).update(payload).digest('hex'));
  const received = Buffer.from(String(signature || ''));
  return expected.length === received.length && crypto.timingSafeEqual(expected, received);
};

const isValidId = (id) => typeof id === 'string' && mongoose.isValidObjectId(id);

const asString = (value, max = 200) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

const gatewayDetails = (entity) => {
  if (!entity) return {};
  const transaction = {};
  ['method', 'vpa', 'bank', 'wallet', 'contact', 'email', 'fee', 'tax', 'amount', 'currency'].forEach((key) => {
    if (entity[key] !== undefined && entity[key] !== null) transaction[key] = entity[key];
  });
  const rrn = entity.acquirer_data?.rrn || entity.acquirer_data?.upi_transaction_id || entity.acquirer_data?.bank_transaction_id;
  if (rrn) transaction.reference = rrn;
  return {
    gatewayMethod: entity.method || undefined,
    notes: { transaction },
  };
};

const presentConfig = (req, paymentConfig) => ({
  mode: paymentConfig.mode,
  ...(paymentConfig.mode === 'manual'
    ? {
        qrCodeUrl: paymentConfig.qrCodeUrl,
        qrCodeAbsoluteUrl: absoluteUrl(req, paymentConfig.qrCodeUrl),
        upiId: paymentConfig.upiId,
      }
    : { gateway: 'razorpay', keyId: config.razorpay.keyId || '' }),
});

const presentAdminConfig = (paymentConfig) => ({
  ...paymentConfig,
  gateway: {
    provider: 'razorpay',
    configured: isGatewayConfigured(),
    keyId: config.razorpay.keyId || '',
    webhookSecretConfigured: Boolean(config.razorpay.webhookSecret),
    webhookPath: '/api/payment/webhook',
  },
});

// Mobile: tells the app which payment flow to show.
const getConfig = asyncHandler(async (req, res) => {
  const paymentConfig = await getPaymentConfig();
  return success(res, { config: presentConfig(req, paymentConfig) });
});

const myPayments = asyncHandler(async (req, res) => {
  const payments = await Payment.find({ user: req.user._id })
    .select('-razorpaySignature -recordedBy')
    .populate('package', 'name price validityDays')
    .sort({ createdAt: -1 })
    .limit(50);
  return success(res, { payments });
});

const createOrder = asyncHandler(async (req, res) => {
  const { packageId, purpose = 'subscription', amount: customAmount } = req.body;
  if (!['subscription', 'wallet_topup', 'other'].includes(purpose)) {
    throw new AppError('Invalid payment purpose', 400);
  }

  let amount = Number(customAmount);
  let pkg = null;

  if (purpose === 'subscription') {
    const paymentConfig = await getPaymentConfig();
    if (paymentConfig.mode === 'manual') {
      throw new AppError('Payments are currently manual. Please pay using the QR code.', 400);
    }
    if (!isValidId(packageId)) throw new AppError('Valid packageId is required', 400);
    pkg = await SubscriptionPackage.findById(packageId);
    if (!pkg || !pkg.isActive) throw new AppError('Package not found', 404);
    amount = pkg.price;
  }

  if (!amount || !Number.isFinite(amount) || amount <= 0) throw new AppError('Invalid amount', 400);

  const receipt = `rcpt_${uuidv4().slice(0, 20)}`;
  const razorpay = getRazorpay();
  const order = await razorpay.orders.create({
    amount: Math.round(amount * 100),
    currency: 'INR',
    receipt,
    notes: { userId: String(req.user._id), packageId: pkg ? String(pkg._id) : '', purpose },
  });

  const payment = await Payment.create({
    user: req.user._id,
    package: pkg?._id,
    amount,
    purpose,
    method: 'gateway',
    status: 'created',
    razorpayOrderId: order.id,
    receipt,
  });

  return success(
    res,
    {
      payment,
      order,
      keyId: config.razorpay.keyId,
    },
    'Order created',
    201
  );
});

const verifyPayment = asyncHandler(async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    throw new AppError('Missing payment verification fields', 400);
  }

  if (
    !config.razorpay.keySecret ||
    !verifyHmac(config.razorpay.keySecret, `${razorpay_order_id}|${razorpay_payment_id}`, razorpay_signature)
  ) {
    throw new AppError('Invalid payment signature', 400);
  }

  const payment = await Payment.findOne({ razorpayOrderId: String(razorpay_order_id) });
  if (!payment) throw new AppError('Payment not found', 404);
  if (String(payment.user) !== String(req.user._id)) {
    throw new AppError('Payment does not belong to user', 403);
  }

  let details = {};
  if (payment.status !== 'paid') {
    try {
      details = gatewayDetails(await getRazorpay().payments.fetch(String(razorpay_payment_id)));
    } catch (err) {
      console.warn('Could not fetch Razorpay payment details:', err?.message || err?.error?.description);
    }
  }

  const result = await settlePayment(payment._id, {
    ...details,
    razorpayPaymentId: String(razorpay_payment_id),
    razorpaySignature: String(razorpay_signature),
  });

  return success(
    res,
    { payment: result.payment, subscription: result.subscription },
    result.alreadySettled ? 'Payment already verified' : 'Payment verified'
  );
});

const webhook = asyncHandler(async (req, res) => {
  const signature = req.headers['x-razorpay-signature'];
  const secret = config.razorpay.webhookSecret || config.razorpay.keySecret;
  const body = req.rawBody || (typeof req.body === 'string' ? req.body : JSON.stringify(req.body));

  if (!secret || !verifyHmac(secret, body, signature)) {
    throw new AppError('Invalid webhook signature', 400);
  }

  const event = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  const entity = event.payload?.payment?.entity;

  if (entity?.order_id) {
    const payment = await Payment.findOne({ razorpayOrderId: entity.order_id });
    if (payment) {
      if (event.event === 'payment.captured' || event.event === 'order.paid') {
        if (entity.amount === undefined || Number(entity.amount) === Math.round(payment.amount * 100)) {
          await settlePayment(payment._id, { ...gatewayDetails(entity), razorpayPaymentId: entity.id });
        } else {
          console.warn(`Razorpay amount mismatch for order ${entity.order_id}`);
        }
      } else if (event.event === 'payment.failed') {
        await Payment.updateOne(
          { _id: payment._id, status: { $in: ['created', 'pending'] } },
          { status: 'failed', failureReason: entity.error_description || 'Payment failed' }
        );
      }
    }
  }

  return success(res, {}, 'Webhook processed');
});

// ---------- Admin ----------

const getAdminConfig = asyncHandler(async (req, res) => {
  const paymentConfig = await getPaymentConfig();
  return success(res, { config: presentAdminConfig(paymentConfig) });
});

const updateAdminConfig = asyncHandler(async (req, res) => {
  const updates = {};
  if (req.body.mode !== undefined) {
    if (!PAYMENT_MODES.includes(req.body.mode)) throw new AppError('Invalid payment mode', 400);
    updates.mode = req.body.mode;
  }
  if (req.body.upiId !== undefined) updates.upiId = asString(req.body.upiId, 100);
  if (req.body.removeQrCode) updates.qrCodeUrl = '';

  const paymentConfig = await savePaymentConfig(updates);
  await logAudit({
    actorType: 'admin',
    actorId: req.admin._id,
    action: 'payment.config_update',
    module: 'payments',
    details: updates,
    req,
  });
  return success(res, { config: presentAdminConfig(paymentConfig) }, 'Payment settings saved');
});

const uploadQrCode = asyncHandler(async (req, res) => {
  if (!req.file) throw new AppError('QR code image is required', 400);
  const qrCodeUrl = await storeUpload(req.file);
  const paymentConfig = await savePaymentConfig({ qrCodeUrl });
  await logAudit({
    actorType: 'admin',
    actorId: req.admin._id,
    action: 'payment.qr_upload',
    module: 'payments',
    details: { qrCodeUrl },
    req,
  });
  return success(res, { config: presentAdminConfig(paymentConfig) }, 'QR code uploaded');
});

const searchUserByMobile = asyncHandler(async (req, res) => {
  let digits = String(req.query.mobile || '').replace(/\D/g, '');
  if (digits.length < 3) throw new AppError('Enter at least 3 digits of the phone number', 400);
  if (digits.length > 10) digits = digits.slice(-10);

  const users = await User.find({ role: 'user', deletedAt: null, mobile: new RegExp(digits) })
    .select('fullName email mobile isActive isBlocked')
    .sort({ createdAt: -1 })
    .limit(10)
    .lean();

  const now = new Date();
  const subscriptions = await UserSubscription.find({
    user: { $in: users.map((u) => u._id) },
    status: 'active',
    endDate: { $gte: now },
  })
    .populate('package', 'name')
    .lean();
  const subMap = Object.fromEntries(subscriptions.map((s) => [String(s.user), s]));

  return success(res, {
    users: users.map((u) => ({ ...u, subscription: subMap[String(u._id)] || null })),
  });
});

const createManualPayment = asyncHandler(async (req, res) => {
  let payment;
  let status;
  try {
    const paymentConfig = await getPaymentConfig();
    if (paymentConfig.mode !== 'manual') {
      throw new AppError('Switch payment mode to Manual to record a manual payment', 400);
    }

    const { userId, packageId } = req.body;
    status = req.body.status || 'paid';
    if (!isValidId(userId)) throw new AppError('Select a user', 400);
    if (!isValidId(packageId)) throw new AppError('Select a package', 400);
    if (!MANUAL_STATUSES.includes(status)) throw new AppError('Invalid payment status', 400);

    const [user, pkg] = await Promise.all([
      User.findOne({ _id: userId, role: 'user', deletedAt: null }),
      SubscriptionPackage.findById(packageId),
    ]);
    if (!user) throw new AppError('User not found', 404);
    if (!pkg || !pkg.isActive) throw new AppError('Package not available', 404);

    const transactionId = asString(req.body.transactionId, 100);
    if (transactionId) {
      const duplicate = await Payment.exists({
        method: 'manual',
        'notes.transactionId': transactionId,
        status: { $ne: 'failed' },
      });
      if (duplicate) throw new AppError('This transaction ID is already recorded', 409);
    }

    const proofUrl = req.file ? await storeUpload(req.file, 'payments/proofs') : undefined;
    const remark = asString(req.body.remark, 500);

    payment = await Payment.create({
      user: user._id,
      package: pkg._id,
      amount: pkg.price,
      currency: pkg.currency || 'INR',
      purpose: 'subscription',
      method: 'manual',
      status: status === 'paid' ? 'pending' : status,
      receipt: `mnl_${uuidv4().slice(0, 20)}`,
      proofUrl,
      recordedBy: req.admin._id,
      notes: transactionId || remark ? { transactionId, remark } : undefined,
    });
  } catch (err) {
    discardUpload(req.file);
    throw err;
  }

  let subscription = null;
  if (status === 'paid') {
    try {
      ({ payment, subscription } = await settlePayment(payment._id));
    } catch (err) {
      await Payment.deleteOne({ _id: payment._id, subscription: { $exists: false } });
      discardUpload(req.file);
      throw err;
    }
  }

  await logAudit({
    actorType: 'admin',
    actorId: req.admin._id,
    action: 'payment.manual_create',
    module: 'payments',
    resourceType: 'Payment',
    resourceId: payment._id,
    details: { userId: payment.user, packageId: payment.package, status: payment.status, amount: payment.amount },
    req,
  });

  return success(
    res,
    { payment, subscription },
    subscription ? 'Payment recorded and subscription activated' : 'Payment recorded',
    201
  );
});

const updateManualPaymentStatus = asyncHandler(async (req, res) => {
  if (!isValidId(req.params.id)) throw new AppError('Invalid payment id', 400);
  const { status } = req.body;
  if (!['paid', 'failed'].includes(status)) throw new AppError('Invalid payment status', 400);

  let payment = await Payment.findOne({ _id: req.params.id, method: 'manual' });
  if (!payment) throw new AppError('Manual payment not found', 404);
  if (payment.status !== 'pending') throw new AppError('Only pending payments can be updated', 400);

  let subscription = null;
  if (status === 'paid') {
    ({ payment, subscription } = await settlePayment(payment._id, { recordedBy: req.admin._id }));
  } else {
    payment = await Payment.findOneAndUpdate(
      { _id: payment._id, status: 'pending' },
      { status: 'failed', recordedBy: req.admin._id },
      { new: true }
    );
    if (!payment) throw new AppError('Payment was already updated', 409);
  }

  await logAudit({
    actorType: 'admin',
    actorId: req.admin._id,
    action: 'payment.manual_update',
    module: 'payments',
    resourceType: 'Payment',
    resourceId: payment._id,
    details: { status },
    req,
  });

  return success(
    res,
    { payment, subscription },
    subscription ? 'Payment marked paid and subscription activated' : 'Payment updated'
  );
});

module.exports = {
  getConfig,
  myPayments,
  createOrder,
  verifyPayment,
  webhook,
  getAdminConfig,
  updateAdminConfig,
  uploadQrCode,
  searchUserByMobile,
  createManualPayment,
  updateManualPaymentStatus,
};
