const { WalletTransaction } = require('../models');
const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const { getOrCreateWallet, creditWallet, debitWallet } = require('../services/wallet.service');
const { logAudit } = require('../services/audit.service');
const { v4: uuidv4 } = require('uuid');

const getBalance = asyncHandler(async (req, res) => {
  const wallet = await getOrCreateWallet(req.user._id);
  return success(res, { wallet });
});

const getTransactions = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page || '1', 10));
  const limit = Math.min(50, parseInt(req.query.limit || '20', 10));
  const filter = {};

  if (req.authType === 'admin') {
    if (req.query.userId) filter.user = req.query.userId;
  } else {
    filter.user = req.user._id;
  }

  const [transactions, total] = await Promise.all([
    WalletTransaction.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    WalletTransaction.countDocuments(filter),
  ]);

  return success(res, {
    transactions,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});


const adminCredit = asyncHandler(async (req, res) => {
  const { userId, amount, description } = req.body;
  const result = await creditWallet({
    userId,
    amount,
    category: 'admin_adjustment',
    reference: `admin_credit_${uuidv4()}`,
    description: description || 'Admin credit',
    performedBy: req.admin._id,
  });
  await logAudit({
    actorType: 'admin',
    actorId: req.admin._id,
    action: 'wallet.credit',
    module: 'wallet',
    resourceType: 'User',
    resourceId: userId,
    details: { amount },
    req,
  });
  return success(res, result, 'Wallet credited');
});

const adminDebit = asyncHandler(async (req, res) => {
  const { userId, amount, description } = req.body;
  const result = await debitWallet({
    userId,
    amount,
    category: 'admin_adjustment',
    reference: `admin_debit_${uuidv4()}`,
    description: description || 'Admin debit',
    performedBy: req.admin._id,
  });
  await logAudit({
    actorType: 'admin',
    actorId: req.admin._id,
    action: 'wallet.debit',
    module: 'wallet',
    resourceType: 'User',
    resourceId: userId,
    details: { amount },
    req,
  });
  return success(res, result, 'Wallet debited');
});

module.exports = {
  getBalance,
  getTransactions,
  adminCredit,
  adminDebit,
};
