const crypto = require('crypto');
const Razorpay = require('razorpay');
const { Payment, SubscriptionPackage } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const config = require('../config');
const { creditWallet } = require('../services/wallet.service');
const { v4: uuidv4 } = require('uuid');

const getRazorpay = () => {
  if (!config.razorpay.keyId || !config.razorpay.keySecret) {
    throw new AppError('Razorpay is not configured', 503);
  }
  return new Razorpay({
    key_id: config.razorpay.keyId,
    key_secret: config.razorpay.keySecret,
  });
};

const createOrder = asyncHandler(async (req, res) => {
  const { packageId, purpose = 'subscription', amount: customAmount } = req.body;
  let amount = customAmount;
  let pkg = null;

  if (purpose === 'subscription') {
    pkg = await SubscriptionPackage.findById(packageId);
    if (!pkg || !pkg.isActive) throw new AppError('Package not found', 404);
    amount = pkg.price;
  }

  if (!amount || amount <= 0) throw new AppError('Invalid amount', 400);

  const receipt = `rcpt_${uuidv4().slice(0, 20)}`;
  const razorpay = getRazorpay();
  const order = await razorpay.orders.create({
    amount: Math.round(amount * 100),
    currency: 'INR',
    receipt,
    notes: { userId: String(req.user._id), packageId: packageId || '', purpose },
  });

  const payment = await Payment.create({
    user: req.user._id,
    package: packageId,
    amount,
    purpose,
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

  const expected = crypto
    .createHmac('sha256', config.razorpay.keySecret)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest('hex');

  if (expected !== razorpay_signature) {
    throw new AppError('Invalid payment signature', 400);
  }

  const payment = await Payment.findOne({ razorpayOrderId: razorpay_order_id });
  if (!payment) throw new AppError('Payment not found', 404);
  if (payment.status === 'paid') {
    return success(res, { payment }, 'Payment already verified');
  }

  payment.status = 'paid';
  payment.razorpayPaymentId = razorpay_payment_id;
  payment.razorpaySignature = razorpay_signature;
  payment.verifiedAt = new Date();
  await payment.save();

  if (payment.purpose === 'wallet_topup') {
    await creditWallet({
      userId: payment.user,
      amount: payment.amount,
      category: 'wallet_credit',
      reference: `rzp_${razorpay_payment_id}`,
      description: 'Wallet top-up via Razorpay',
      metadata: { paymentId: payment._id },
    });
  }

  return success(res, { payment }, 'Payment verified');
});

const webhook = asyncHandler(async (req, res) => {
  const signature = req.headers['x-razorpay-signature'];
  const secret = config.razorpay.webhookSecret || config.razorpay.keySecret;
  const body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
  const expected = crypto.createHmac('sha256', secret).update(body).digest('hex');

  if (signature !== expected) {
    throw new AppError('Invalid webhook signature', 400);
  }

  const event = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  if (event.event === 'payment.captured') {
    const entity = event.payload?.payment?.entity;
    if (entity?.order_id) {
      await Payment.findOneAndUpdate(
        { razorpayOrderId: entity.order_id, status: { $ne: 'paid' } },
        {
          status: 'paid',
          razorpayPaymentId: entity.id,
          verifiedAt: new Date(),
        }
      );
    }
  }

  return success(res, {}, 'Webhook processed');
});

module.exports = {
  createOrder,
  verifyPayment,
  webhook,
};
