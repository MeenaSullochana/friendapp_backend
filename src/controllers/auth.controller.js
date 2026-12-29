const { User, UserProfile } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const { generateOtp } = require('../utils/otp');
const { signAccessToken, signRefreshToken, verifyRefreshToken } = require('../utils/tokens');
const config = require('../config');
const { sendWhatsAppOtp } = require('../services/whatsapp.service');
const { verifyGoogleToken, verifyFacebookToken } = require('../services/social.service');
const { ensureUserSideData } = require('../services/userBootstrap.service');

const normalizeMobile = (mobile) => String(mobile || '').replace(/\D/g, '');

const issueTokens = async (user, device = {}) => {
  const accessToken = signAccessToken({ id: user._id, type: 'user' });
  const refreshToken = signRefreshToken({ id: user._id, type: 'user' });
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  user.refreshTokens = (user.refreshTokens || []).filter((t) => t.expiresAt > new Date());
  user.refreshTokens.push({ token: refreshToken, expiresAt, deviceId: device.deviceId });

  if (device.deviceId || device.fcmToken) {
    const devices = user.devices || [];
    const idx = devices.findIndex((d) => d.deviceId && d.deviceId === device.deviceId);
    const entry = {
      deviceId: device.deviceId,
      deviceType: device.deviceType || 'other',
      fcmToken: device.fcmToken,
      lastActiveAt: new Date(),
    };
    if (idx >= 0) devices[idx] = { ...(devices[idx].toObject?.() || devices[idx]), ...entry };
    else devices.push(entry);
    user.devices = devices;
  }

  await user.save();
  return { accessToken, refreshToken };
};

const addAuthProvider = (user, provider) => {
  const providers = new Set(user.authProviders || []);
  providers.add(provider);
  user.authProviders = [...providers];
};

const register = asyncHandler(async (req, res) => {
  const { fullName, email, mobile, password, deviceId, deviceType, fcmToken } = req.body;

  if (email) {
    const exists = await User.findOne({ email });
    if (exists) throw new AppError('Email already registered', 409);
  }
  if (mobile) {
    const exists = await User.findOne({ mobile: normalizeMobile(mobile) });
    if (exists) throw new AppError('Mobile already registered', 409);
  }

  const user = await User.create({
    fullName,
    email,
    mobile: mobile ? normalizeMobile(mobile) : undefined,
    password,
    authProviders: ['password'],
    isEmailVerified: false,
    isMobileVerified: false,
  });

  await ensureUserSideData(user._id);

  const tokens = await issueTokens(user, { deviceId, deviceType, fcmToken });

  return success(
    res,
    { user: user.toSafeObject(), ...tokens },
    'Registration successful',
    201
  );
});

const login = asyncHandler(async (req, res) => {
  const { email, mobile, password, deviceId, deviceType, fcmToken } = req.body;
  const query = email ? { email } : { mobile: normalizeMobile(mobile) };
  const user = await User.findOne(query).select('+password');
  if (!user) throw new AppError('Invalid credentials', 401);
  if (!user.isActive || user.isBlocked) throw new AppError('Account is inactive or blocked', 403);

  const match = await user.comparePassword(password);
  if (!match) throw new AppError('Invalid credentials', 401);

  const tokens = await issueTokens(user, { deviceId, deviceType, fcmToken });
  return success(res, { user: user.toSafeObject(), ...tokens }, 'Login successful');
});

const sendOtp = asyncHandler(async (req, res) => {
  const { email, mobile, purpose } = req.body;
  const query = email ? { email } : { mobile: normalizeMobile(mobile) };
  let user = await User.findOne(query).select('+otp.code +otp.expiresAt +otp.purpose +otp.channel');

  if (!user && ['register', 'verify_email', 'verify_mobile'].includes(purpose)) {
    user = await User.create({
      email,
      mobile: mobile ? normalizeMobile(mobile) : undefined,
      fullName: 'Pending User',
      authProviders: [],
    });
    await ensureUserSideData(user._id);
  }
  if (!user) throw new AppError('User not found', 404);

  const code = generateOtp(6);
  user.otp = {
    code,
    expiresAt: new Date(Date.now() + config.otpExpiryMinutes * 60 * 1000),
    purpose,
    channel: email ? 'email' : 'sms',
  };
  await user.save();

  const payload =
    config.nodeEnv === 'production'
      ? { expiresInMinutes: config.otpExpiryMinutes }
      : { otp: code, expiresInMinutes: config.otpExpiryMinutes };
  return success(res, payload, 'OTP sent successfully');
});

const verifyOtp = asyncHandler(async (req, res) => {
  const { email, mobile, otp, purpose, fullName, deviceId, deviceType, fcmToken } = req.body;
  const query = email ? { email } : { mobile: normalizeMobile(mobile) };
  const user = await User.findOne(query).select('+otp.code +otp.expiresAt +otp.purpose +otp.channel');
  if (!user || !user.otp?.code) throw new AppError('OTP not found', 400);
  if (user.otp.purpose !== purpose) throw new AppError('OTP purpose mismatch', 400);
  if (user.otp.expiresAt < new Date()) throw new AppError('OTP expired', 400);
  if (user.otp.code !== otp) throw new AppError('Invalid OTP', 400);

  if (purpose === 'verify_email' || (purpose === 'register' && email)) user.isEmailVerified = true;
  if (purpose === 'verify_mobile' || (purpose === 'register' && mobile)) user.isMobileVerified = true;
  if (fullName && user.fullName === 'Pending User') user.fullName = fullName;
  user.otp = undefined;

  let isNewUser = false;
  if (purpose === 'register' || purpose === 'login') {
    await ensureUserSideData(user._id);
    const tokens = await issueTokens(user, { deviceId, deviceType, fcmToken });
    isNewUser = purpose === 'register';
    return success(
      res,
      { user: user.toSafeObject(), isNewUser, ...tokens },
      purpose === 'login' ? 'Login successful' : 'Registration successful'
    );
  }

  await user.save();
  return success(res, { user: user.toSafeObject() }, 'OTP verified successfully');
});

const forgotPassword = asyncHandler(async (req, res) => {
  req.body.purpose = 'forgot';
  return sendOtp(req, res);
});

const resetPassword = asyncHandler(async (req, res) => {
  const { email, mobile, otp, newPassword } = req.body;
  const query = email ? { email } : { mobile: normalizeMobile(mobile) };
  const user = await User.findOne(query).select('+otp.code +otp.expiresAt +otp.purpose +password');
  if (!user || !user.otp?.code) throw new AppError('OTP not found', 400);
  if (user.otp.purpose !== 'forgot') throw new AppError('Invalid OTP purpose', 400);
  if (user.otp.expiresAt < new Date()) throw new AppError('OTP expired', 400);
  if (user.otp.code !== otp) throw new AppError('Invalid OTP', 400);

  user.password = newPassword;
  addAuthProvider(user, 'password');
  user.otp = undefined;
  user.refreshTokens = [];
  await user.save();

  return success(res, {}, 'Password reset successful');
});

const logout = asyncHandler(async (req, res) => {
  const { refreshToken } = req.body || {};
  if (refreshToken && req.user) {
    req.user.refreshTokens = (req.user.refreshTokens || []).filter((t) => t.token !== refreshToken);
    await req.user.save();
  }
  return success(res, {}, 'Logged out successfully');
});

const me = asyncHandler(async (req, res) => {
  const profile = await UserProfile.findOne({ user: req.user._id });
  return success(res, { user: req.user.toSafeObject(), profile }, 'Profile fetched');
});

const refreshToken = asyncHandler(async (req, res) => {
  const { refreshToken: token } = req.body;
  let decoded;
  try {
    decoded = verifyRefreshToken(token);
  } catch (_) {
    throw new AppError('Invalid refresh token', 401);
  }

  const user = await User.findById(decoded.id);
  if (!user) throw new AppError('User not found', 401);
  const stored = (user.refreshTokens || []).find((t) => t.token === token && t.expiresAt > new Date());
  if (!stored) throw new AppError('Refresh token revoked', 401);

  user.refreshTokens = user.refreshTokens.filter((t) => t.token !== token);
  const tokens = await issueTokens(user);
  return success(res, tokens, 'Token refreshed');
});

const deleteAccount = asyncHandler(async (req, res) => {
  const user = req.user;
  user.isActive = false;
  user.deletedAt = new Date();
  user.refreshTokens = [];
  user.email = user.email ? `deleted_${user._id}_${user.email}` : undefined;
  user.mobile = user.mobile ? `deleted_${user._id}_${user.mobile}` : undefined;
  user.googleId = undefined;
  user.facebookId = undefined;
  user.isOnline = false;
  await user.save();
  return success(res, {}, 'Account deleted successfully');
});

const MOBILE_OTP_EXPIRY_MINUTES = 5;
const OTP_FIELDS = '+otp.code +otp.expiresAt +otp.purpose +otp.channel';

const isMobileOtp = (user) =>
  ['mobile_login', 'mobile_register'].includes(user.otp?.purpose);

const assertActiveUser = (user) => {
  if (!user.isActive || user.isBlocked) throw new AppError('Account is inactive or blocked', 403);
};

const saveMobileOtp = async (user, purpose) => {
  const code = generateOtp(4);
  const expiresAt = new Date(Date.now() + MOBILE_OTP_EXPIRY_MINUTES * 60 * 1000);
  user.otp = { code, expiresAt, purpose, channel: 'manual' };
  await user.save();

  const payload = {
    mobile: user.mobile,
    isNewUser: purpose === 'mobile_register',
    expiresAt,
    expiresInSeconds: MOBILE_OTP_EXPIRY_MINUTES * 60,
  };
  // Manual OTP flow: return the code until an SMS provider is connected.
  if (process.env.EXPOSE_MOBILE_OTP !== 'false') payload.otp = code;
  return payload;
};

const mobileSendOtp = asyncHandler(async (req, res) => {
  const mobile = normalizeMobile(req.body.mobile);
  let user = await User.findOne({ mobile }).select(OTP_FIELDS);

  if (!user) {
    try {
      user = await User.create({ mobile });
    } catch (err) {
      if (err.code !== 11000) throw err;
      user = await User.findOne({ mobile }).select(OTP_FIELDS);
    }
  }
  assertActiveUser(user);

  const isNew = !user.isMobileVerified && !(user.authProviders || []).length;
  const payload = await saveMobileOtp(user, isNew ? 'mobile_register' : 'mobile_login');
  return success(res, payload, 'OTP generated successfully');
});

const mobileResendOtp = asyncHandler(async (req, res) => {
  const mobile = normalizeMobile(req.body.mobile);
  const user = await User.findOne({ mobile }).select(OTP_FIELDS);
  if (!user || !isMobileOtp(user)) {
    throw new AppError('No OTP request found. Please request an OTP first.', 400);
  }
  assertActiveUser(user);

  const payload = await saveMobileOtp(user, user.otp.purpose);
  return success(res, payload, 'OTP resent successfully');
});

const mobileVerifyOtp = asyncHandler(async (req, res) => {
  const mobile = normalizeMobile(req.body.mobile);
  const { otp, deviceId, deviceType, fcmToken } = req.body;
  const user = await User.findOne({ mobile }).select(OTP_FIELDS);
  if (!user || !user.otp?.code || !isMobileOtp(user)) {
    throw new AppError('OTP not found. Please request a new OTP.', 400);
  }
  assertActiveUser(user);
  if (user.otp.expiresAt <= new Date()) {
    throw new AppError('OTP expired. Please resend OTP.', 410);
  }
  if (user.otp.code !== otp) throw new AppError('Invalid OTP', 400);

  const isNewUser = user.otp.purpose === 'mobile_register';
  user.isMobileVerified = true;
  user.otp = undefined;
  addAuthProvider(user, 'mobile_otp');
  await ensureUserSideData(user._id);

  const tokens = await issueTokens(user, { deviceId, deviceType, fcmToken });
  return success(
    res,
    { user: user.toSafeObject(), isNewUser, ...tokens },
    isNewUser ? 'Registration successful' : 'Login successful'
  );
});

const whatsappSendOtp = asyncHandler(async (req, res) => {
  const mobile = normalizeMobile(req.body.mobile);
  const { purpose, fullName } = req.body;
  const otpPurpose = purpose === 'register' ? 'whatsapp_register' : 'whatsapp_login';

  let user = await User.findOne({ mobile }).select('+otp.code +otp.expiresAt +otp.purpose +otp.channel');

  if (!user && purpose === 'login') {
    throw new AppError('No account found for this WhatsApp number. Please register first.', 404);
  }

  if (!user && purpose === 'register') {
    user = await User.create({
      mobile,
      fullName: fullName || 'WhatsApp User',
      authProviders: ['whatsapp'],
      isMobileVerified: false,
    });
    await ensureUserSideData(user._id);
  }

  if (user && purpose === 'register' && user.isMobileVerified && user.fullName !== 'Pending User') {
    // Existing verified account — still allow OTP for re-login style register flow as login
  }

  const code = generateOtp(6);
  user.otp = {
    code,
    expiresAt: new Date(Date.now() + config.otpExpiryMinutes * 60 * 1000),
    purpose: otpPurpose,
    channel: 'whatsapp',
  };
  if (fullName) user.fullName = fullName;
  addAuthProvider(user, 'whatsapp');
  await user.save();

  await sendWhatsAppOtp({ mobile, otp: code });

  const payload =
    config.nodeEnv === 'production'
      ? { channel: 'whatsapp', expiresInMinutes: config.otpExpiryMinutes }
      : { channel: 'whatsapp', otp: code, expiresInMinutes: config.otpExpiryMinutes };

  return success(res, payload, 'WhatsApp OTP sent successfully');
});

const whatsappVerifyOtp = asyncHandler(async (req, res) => {
  const mobile = normalizeMobile(req.body.mobile);
  const { otp, purpose, fullName, deviceId, deviceType, fcmToken } = req.body;
  const otpPurpose = purpose === 'register' ? 'whatsapp_register' : 'whatsapp_login';

  const user = await User.findOne({ mobile }).select('+otp.code +otp.expiresAt +otp.purpose +otp.channel');
  if (!user || !user.otp?.code) throw new AppError('OTP not found. Request a new WhatsApp OTP.', 400);
  if (user.otp.purpose !== otpPurpose) throw new AppError('OTP purpose mismatch', 400);
  if (user.otp.channel && user.otp.channel !== 'whatsapp') {
    throw new AppError('OTP was not sent via WhatsApp', 400);
  }
  if (user.otp.expiresAt < new Date()) throw new AppError('OTP expired', 400);
  if (user.otp.code !== otp) throw new AppError('Invalid OTP', 400);

  const isNewUser = purpose === 'register' && !user.isMobileVerified;
  user.isMobileVerified = true;
  if (fullName) user.fullName = fullName;
  user.otp = undefined;
  addAuthProvider(user, 'whatsapp');
  await ensureUserSideData(user._id);

  const tokens = await issueTokens(user, { deviceId, deviceType, fcmToken });
  return success(
    res,
    { user: user.toSafeObject(), isNewUser, ...tokens },
    isNewUser ? 'WhatsApp registration successful' : 'WhatsApp login successful'
  );
});

const socialLoginOrRegister = async ({ profile, device, preferredName }) => {
  const { provider, providerId, email, fullName, picture, emailVerified } = profile;
  const idField = provider === 'google' ? 'googleId' : 'facebookId';

  let user =
    (await User.findOne({ [idField]: providerId })) ||
    (email ? await User.findOne({ email }) : null);

  let isNewUser = false;

  if (!user) {
    isNewUser = true;
    user = await User.create({
      fullName: preferredName || fullName,
      email,
      [idField]: providerId,
      avatarUrl: picture,
      authProviders: [provider],
      isEmailVerified: !!emailVerified,
      isActive: true,
    });
    await ensureUserSideData(user._id);
    if (picture) {
      await UserProfile.findOneAndUpdate(
        { user: user._id },
        { profilePhoto: picture },
        { upsert: true }
      );
    }
  } else {
    if (!user[idField]) user[idField] = providerId;
    addAuthProvider(user, provider);
    if (picture && !user.avatarUrl) user.avatarUrl = picture;
    if (email && !user.email) user.email = email;
    if (emailVerified) user.isEmailVerified = true;
    if (preferredName && (!user.fullName || user.fullName === 'Pending User')) {
      user.fullName = preferredName;
    }
    if (!user.isActive || user.isBlocked) {
      throw new AppError('Account is inactive or blocked', 403);
    }
    await ensureUserSideData(user._id);
  }

  const tokens = await issueTokens(user, device);
  return { user, tokens, isNewUser };
};

const googleAuth = asyncHandler(async (req, res) => {
  const { idToken, fullName, deviceId, deviceType, fcmToken } = req.body;
  const profile = await verifyGoogleToken(idToken);
  const result = await socialLoginOrRegister({
    profile,
    preferredName: fullName,
    device: { deviceId, deviceType, fcmToken },
  });

  return success(
    res,
    {
      user: result.user.toSafeObject(),
      isNewUser: result.isNewUser,
      provider: 'google',
      ...result.tokens,
    },
    result.isNewUser ? 'Google registration successful' : 'Google login successful',
    result.isNewUser ? 201 : 200
  );
});

const facebookAuth = asyncHandler(async (req, res) => {
  const { accessToken, fullName, deviceId, deviceType, fcmToken } = req.body;
  const profile = await verifyFacebookToken(accessToken);
  const result = await socialLoginOrRegister({
    profile,
    preferredName: fullName,
    device: { deviceId, deviceType, fcmToken },
  });

  return success(
    res,
    {
      user: result.user.toSafeObject(),
      isNewUser: result.isNewUser,
      provider: 'facebook',
      ...result.tokens,
    },
    result.isNewUser ? 'Facebook registration successful' : 'Facebook login successful',
    result.isNewUser ? 201 : 200
  );
});

module.exports = {
  register,
  login,
  sendOtp,
  verifyOtp,
  forgotPassword,
  resetPassword,
  logout,
  me,
  refreshToken,
  deleteAccount,
  mobileSendOtp,
  mobileVerifyOtp,
  mobileResendOtp,
  whatsappSendOtp,
  whatsappVerifyOtp,
  googleAuth,
  facebookAuth,
};
