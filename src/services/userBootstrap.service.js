const { UserProfile, Wallet, UserPermission } = require('../models');

const ensureUserSideData = async (userId) => {
  // Avoid Model.create()/empty upserts — they can materialize invalid empty GeoJSON
  // arrays that break the 2dsphere index on Atlas.
  const [profile, wallet, permission] = await Promise.all([
    UserProfile.findOne({ user: userId }).select('_id'),
    Wallet.findOne({ user: userId }).select('_id'),
    UserPermission.findOne({ user: userId }).select('_id'),
  ]);

  const jobs = [];
  if (!profile) {
    jobs.push(
      UserProfile.collection.insertOne({
        user: userId,
        photos: [],
        interests: [],
        hobbies: [],
        languages: [],
        privacy: {
          showAge: true,
          showLocation: true,
          showOnlineStatus: true,
          profileVisibility: 'public',
          allowDiscover: true,
        },
        relationshipPreferences: { genders: [] },
        profileCompleted: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
    );
  }
  if (!wallet) {
    jobs.push(
      Wallet.collection.insertOne({
        user: userId,
        balance: 0,
        currency: 'INR',
        createdAt: new Date(),
        updatedAt: new Date(),
      })
    );
  }
  if (!permission) {
    jobs.push(
      UserPermission.collection.insertOne({
        user: userId,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
    );
  }
  if (jobs.length) await Promise.all(jobs);
};

module.exports = { ensureUserSideData };
