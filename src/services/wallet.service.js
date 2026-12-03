const mongoose = require('mongoose');
const { Wallet, WalletTransaction } = require('../models');
const AppError = require('../utils/AppError');

const getOrCreateWallet = async (userId) => {
  let wallet = await Wallet.findOne({ user: userId });
  if (!wallet) {
    wallet = await Wallet.create({ user: userId, balance: 0 });
  }
  return wallet;
};

const creditWallet = async ({
  userId,
  amount,
  category,
  reference,
  description,
  performedBy,
  metadata,
  session,
}) => {
  if (amount <= 0) throw new AppError('Amount must be positive', 400);

  const existing = await WalletTransaction.findOne({ reference });
  if (existing) throw new AppError('Duplicate transaction reference', 409);

  const run = async (sess) => {
    const wallet = await getOrCreateWallet(userId);
    wallet.balance += amount;
    await wallet.save({ session: sess });

    const tx = await WalletTransaction.create(
      [
        {
          wallet: wallet._id,
          user: userId,
          type: 'credit',
          category,
          amount,
          balanceAfter: wallet.balance,
          reference,
          description,
          performedBy,
          metadata,
        },
      ],
      { session: sess }
    );

    return { wallet, transaction: tx[0] };
  };

  if (session) return run(session);

  const sess = await mongoose.startSession();
  sess.startTransaction();
  try {
    const result = await run(sess);
    await sess.commitTransaction();
    return result;
  } catch (err) {
    await sess.abortTransaction();
    throw err;
  } finally {
    sess.endSession();
  }
};

const debitWallet = async ({
  userId,
  amount,
  category,
  reference,
  description,
  performedBy,
  metadata,
  session,
}) => {
  if (amount <= 0) throw new AppError('Amount must be positive', 400);

  const existing = await WalletTransaction.findOne({ reference });
  if (existing) throw new AppError('Duplicate transaction reference', 409);

  const run = async (sess) => {
    const wallet = await getOrCreateWallet(userId);
    if (wallet.balance < amount) throw new AppError('Insufficient wallet balance', 400);
    wallet.balance -= amount;
    await wallet.save({ session: sess });

    const tx = await WalletTransaction.create(
      [
        {
          wallet: wallet._id,
          user: userId,
          type: 'debit',
          category,
          amount,
          balanceAfter: wallet.balance,
          reference,
          description,
          performedBy,
          metadata,
        },
      ],
      { session: sess }
    );

    return { wallet, transaction: tx[0] };
  };

  if (session) return run(session);

  const sess = await mongoose.startSession();
  sess.startTransaction();
  try {
    const result = await run(sess);
    await sess.commitTransaction();
    return result;
  } catch (err) {
    await sess.abortTransaction();
    throw err;
  } finally {
    sess.endSession();
  }
};

module.exports = {
  getOrCreateWallet,
  creditWallet,
  debitWallet,
};
