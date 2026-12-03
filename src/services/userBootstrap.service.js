const { UserProfile, Wallet, UserPermission } = require('../models');

const ensureUserSideData = async (userId) => {
  await Promise.all([
    UserProfile.findOneAndUpdate({ user: userId }, {}, { upsert: true, setDefaultsOnInsert: true }),
    Wallet.findOneAndUpdate({ user: userId }, {}, { upsert: true, setDefaultsOnInsert: true }),
    UserPermission.findOneAndUpdate({ user: userId }, {}, { upsert: true, setDefaultsOnInsert: true }),
  ]);
};

module.exports = { ensureUserSideData };
