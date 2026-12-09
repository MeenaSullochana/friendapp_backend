const { Friendship, UserProfile, BlockedUser, Interest } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');

const getFriends = asyncHandler(async (req, res) => {
  const friendships = await Friendship.find({
    users: req.user._id,
    status: 'active',
  }).populate('users', 'fullName email mobile isOnline lastSeenAt isVerified');

  const friends = friendships.map((f) => {
    const other = f.users.find((u) => String(u._id) !== String(req.user._id));
    return { friendshipId: f._id, friend: other, since: f.createdAt };
  });

  return success(res, { friends });
});

const removeFriend = asyncHandler(async (req, res) => {
  const friendship = await Friendship.findOne({
    _id: req.params.id,
    users: req.user._id,
    status: 'active',
  });
  if (!friendship) throw new AppError('Friendship not found', 404);
  friendship.status = 'removed';
  await friendship.save();
  return success(res, {}, 'Friend removed');
});

const getSuggestions = asyncHandler(async (req, res) => {
  const friendships = await Friendship.find({ users: req.user._id, status: 'active' });
  const friendIds = friendships.flatMap((f) => f.users.map(String));
  const blocked = await BlockedUser.find({
    $or: [{ blocker: req.user._id }, { blocked: req.user._id }],
  });
  const blockedIds = blocked.map((b) =>
    String(b.blocker) === String(req.user._id) ? String(b.blocked) : String(b.blocker)
  );
  const interests = await Interest.find({
    $or: [{ fromUser: req.user._id }, { toUser: req.user._id }],
  });
  const interestIds = interests.flatMap((i) => [String(i.fromUser), String(i.toUser)]);

  const exclude = new Set([
    String(req.user._id),
    ...friendIds,
    ...blockedIds,
    ...interestIds,
  ]);

  const myProfile = await UserProfile.findOne({ user: req.user._id });
  const prefs = myProfile?.relationshipPreferences || {};
  const preferredRaw = prefs.genders || [];
  const genderMap = {
    male: 'male',
    men: 'male',
    man: 'male',
    female: 'female',
    women: 'female',
    woman: 'female',
    other: 'other',
    prefer_not_to_say: 'prefer_not_to_say',
  };
  const preferredGenders = [
    ...new Set(
      preferredRaw
        .map((g) =>
          genderMap[
            String(g || '')
              .trim()
              .toLowerCase()
              .replace(/\s+/g, '_')
          ]
        )
        .filter(Boolean)
    ),
  ];

  const filter = {
    user: { $nin: [...exclude] },
    'privacy.allowDiscover': { $ne: false },
  };
  if (preferredGenders.length === 1) filter.gender = preferredGenders[0];
  else if (preferredGenders.length > 1) filter.gender = { $in: preferredGenders };
  if (prefs.ageMin || prefs.ageMax) {
    filter.age = {};
    if (prefs.ageMin) filter.age.$gte = prefs.ageMin;
    if (prefs.ageMax) filter.age.$lte = prefs.ageMax;
  }
  if (myProfile?.interests?.length) {
    filter.interests = { $in: myProfile.interests };
  }

  const suggestions = await UserProfile.find(filter)
    .populate('user', 'fullName isOnline isVerified')
    .limit(20)
    .sort({ updatedAt: -1 });

  return success(res, { suggestions });
});

module.exports = {
  getFriends,
  removeFriend,
  getSuggestions,
};
