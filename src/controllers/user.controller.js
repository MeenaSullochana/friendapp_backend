const { User, UserProfile, BlockedUser, Friendship } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const { calculateAge } = require('../utils/age');
const cloudinary = require('../config/cloudinary');
const config = require('../config');
const path = require('path');

const getOrCreateProfile = async (userId) => {
  let profile = await UserProfile.findOne({ user: userId });
  if (!profile) {
    const { ensureUserSideData } = require('../services/userBootstrap.service');
    await ensureUserSideData(userId);
    profile = await UserProfile.findOne({ user: userId });
  }
  return profile;
};

const createOrUpdateProfile = asyncHandler(async (req, res) => {
  const profile = await getOrCreateProfile(req.user._id);
  const body = req.body;

  if (body.fullName) {
    req.user.fullName = body.fullName;
    await req.user.save();
  }

  if (body.dateOfBirth) {
    profile.dateOfBirth = body.dateOfBirth;
    profile.age = calculateAge(body.dateOfBirth);
  }

  [
    'gender',
    'aboutMe',
    'interests',
    'hobbies',
    'occupation',
    'languages',
    'relationshipPreferences',
    'privacy',
  ].forEach((key) => {
    if (body[key] !== undefined) profile[key] = body[key];
  });

  if (body.location !== undefined) {
    const loc = { ...body.location };
    if (Array.isArray(loc.coordinates) && loc.coordinates.length === 2) {
      loc.coordinates = { type: 'Point', coordinates: loc.coordinates };
    }
    profile.location = loc;
  }

  profile.profileCompleted = !!(profile.gender && profile.dateOfBirth && (profile.profilePhoto || req.user.fullName));
  await profile.save();

  return success(res, { user: req.user.toSafeObject(), profile }, 'Profile saved');
});

const getProfile = asyncHandler(async (req, res) => {
  const profile = await getOrCreateProfile(req.user._id);
  return success(res, { user: req.user.toSafeObject(), profile }, 'Profile fetched');
});

const uploadPhoto = asyncHandler(async (req, res) => {
  if (!req.file) throw new AppError('No file uploaded', 400);
  const profile = await getOrCreateProfile(req.user._id);

  let url;
  let publicId;
  if (config.uploadProvider === 'cloudinary' && config.cloudinary.cloudName) {
    const result = await cloudinary.uploader.upload(req.file.path, { folder: 'friendapp/profiles' });
    url = result.secure_url;
    publicId = result.public_id;
  } else {
    url = `/uploads/${req.file.filename}`;
  }

  const isPrimary = !profile.profilePhoto || req.body.isPrimary === 'true';
  if (isPrimary) {
    profile.photos.forEach((p) => {
      p.isPrimary = false;
    });
    profile.profilePhoto = url;
  }

  profile.photos.push({ url, publicId, isPrimary });
  await profile.save();

  return success(res, { profile }, 'Photo uploaded', 201);
});

const deletePhoto = asyncHandler(async (req, res) => {
  const profile = await getOrCreateProfile(req.user._id);
  const photo = profile.photos.id(req.params.id);
  if (!photo) throw new AppError('Photo not found', 404);

  if (photo.publicId && config.uploadProvider === 'cloudinary') {
    await cloudinary.uploader.destroy(photo.publicId);
  }

  const wasPrimary = photo.isPrimary || photo.url === profile.profilePhoto;
  photo.deleteOne();
  if (wasPrimary) {
    const next = profile.photos[0];
    profile.profilePhoto = next?.url || null;
    if (next) next.isPrimary = true;
  }
  await profile.save();
  return success(res, { profile }, 'Photo deleted');
});

/** Map preference labels (men/women/male/female/...) to profile gender values. */
const normalizePreferredGenders = (preferred = []) => {
  const map = {
    male: 'male',
    men: 'male',
    man: 'male',
    female: 'female',
    women: 'female',
    woman: 'female',
    other: 'other',
    prefer_not_to_say: 'prefer_not_to_say',
  };
  const out = new Set();
  for (const raw of preferred) {
    const key = String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '_');
    if (map[key]) out.add(map[key]);
    else if (['male', 'female', 'other', 'prefer_not_to_say'].includes(key)) out.add(key);
  }
  return [...out];
};

const discoverUsers = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page || '1', 10));
  const limit = Math.min(50, parseInt(req.query.limit || '20', 10));
  const skip = (page - 1) * limit;

  const blocked = await BlockedUser.find({
    $or: [{ blocker: req.user._id }, { blocked: req.user._id }],
  });
  const blockedIds = blocked.map((b) =>
    String(b.blocker) === String(req.user._id) ? b.blocked : b.blocker
  );

  const myProfile = await UserProfile.findOne({ user: req.user._id });
  const prefs = myProfile?.relationshipPreferences || {};

  const filter = {
    user: { $nin: [req.user._id, ...blockedIds] },
    'privacy.allowDiscover': { $ne: false },
  };

  // Explicit query wins; otherwise filter by the user's preferred genders
  // (e.g. prefer men → only male profiles; prefer women → only female).
  if (req.query.gender) {
    filter.gender = req.query.gender;
  } else {
    const preferredGenders = normalizePreferredGenders(prefs.genders || []);
    if (preferredGenders.length === 1) filter.gender = preferredGenders[0];
    else if (preferredGenders.length > 1) filter.gender = { $in: preferredGenders };
  }

  const minAge = req.query.minAge ? parseInt(req.query.minAge, 10) : prefs.ageMin;
  const maxAge = req.query.maxAge ? parseInt(req.query.maxAge, 10) : prefs.ageMax;
  if (minAge || maxAge) {
    filter.age = {};
    if (minAge) filter.age.$gte = minAge;
    if (maxAge) filter.age.$lte = maxAge;
  }

  const [profiles, total] = await Promise.all([
    UserProfile.find(filter)
      .populate('user', 'fullName isOnline lastSeenAt isVerified')
      .skip(skip)
      .limit(limit)
      .sort({ updatedAt: -1 }),
    UserProfile.countDocuments(filter),
  ]);

  return success(res, {
    profiles,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

const getUserById = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user || user.deletedAt) throw new AppError('User not found', 404);
  const profile = await UserProfile.findOne({ user: user._id });
  return success(res, { user: user.toSafeObject(), profile });
});

const searchUsers = asyncHandler(async (req, res) => {
  const q = (req.query.q || '').trim();
  if (!q) throw new AppError('Search query required', 400);
  const users = await User.find({
    _id: { $ne: req.user._id },
    isActive: true,
    isBlocked: false,
    $or: [
      { fullName: new RegExp(q, 'i') },
      { email: new RegExp(q, 'i') },
      { mobile: new RegExp(q, 'i') },
    ],
  })
    .limit(20)
    .select('fullName email mobile isOnline isVerified');

  return success(res, { users });
});

const blockUser = asyncHandler(async (req, res) => {
  if (String(req.params.id) === String(req.user._id)) {
    throw new AppError('Cannot block yourself', 400);
  }
  await BlockedUser.findOneAndUpdate(
    { blocker: req.user._id, blocked: req.params.id },
    { reason: req.body.reason },
    { upsert: true, new: true }
  );
  return success(res, {}, 'User blocked');
});

const unblockUser = asyncHandler(async (req, res) => {
  await BlockedUser.findOneAndDelete({ blocker: req.user._id, blocked: req.params.id });
  return success(res, {}, 'User unblocked');
});

module.exports = {
  createOrUpdateProfile,
  getProfile,
  uploadPhoto,
  deletePhoto,
  discoverUsers,
  getUserById,
  searchUsers,
  blockUser,
  unblockUser,
};
