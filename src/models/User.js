const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const deviceSchema = new mongoose.Schema(
  {
    deviceId: String,
    deviceType: { type: String, enum: ['android', 'ios', 'web', 'other'], default: 'other' },
    fcmToken: String,
    lastActiveAt: Date,
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    fullName: { type: String, trim: true, maxlength: 100 },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      sparse: true,
      unique: true,
      match: [/^\S+@\S+\.\S+$/, 'Invalid email'],
    },
    mobile: {
      type: String,
      trim: true,
      sparse: true,
      unique: true,
    },
    password: { type: String, minlength: 6, select: false },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    authProviders: {
      type: [{ type: String, enum: ['password', 'mobile_otp', 'whatsapp', 'google', 'facebook'] }],
      default: [],
    },
    googleId: { type: String, sparse: true, unique: true },
    facebookId: { type: String, sparse: true, unique: true },
    avatarUrl: String,
    isEmailVerified: { type: Boolean, default: false },
    isMobileVerified: { type: Boolean, default: false },
    isVerified: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    isBlocked: { type: Boolean, default: false },
    blockReason: String,
    isOnline: { type: Boolean, default: false },
    lastSeenAt: Date,
    otp: {
      code: { type: String, select: false },
      expiresAt: { type: Date, select: false },
      purpose: {
        type: String,
        enum: [
          'register',
          'login',
          'forgot',
          'verify_email',
          'verify_mobile',
          'whatsapp_login',
          'whatsapp_register',
          'mobile_login',
          'mobile_register',
        ],
        select: false,
      },
      channel: { type: String, enum: ['sms', 'email', 'whatsapp', 'manual'], select: false },
    },
    refreshTokens: [{ token: String, expiresAt: Date, deviceId: String }],
    devices: [deviceSchema],
    deletedAt: Date,
  },
  { timestamps: true }
);

userSchema.index({ isActive: 1, isBlocked: 1 });
userSchema.index({ createdAt: -1 });

userSchema.pre('save', async function hashPassword(next) {
  if (!this.isModified('password') || !this.password) return next();
  this.password = await bcrypt.hash(this.password, 12);
  return next();
});

userSchema.methods.comparePassword = async function comparePassword(candidate) {
  if (!this.password) return false;
  return bcrypt.compare(candidate, this.password);
};

userSchema.methods.toSafeObject = function toSafeObject() {
  const obj = this.toObject({ virtuals: true });
  delete obj.password;
  delete obj.otp;
  delete obj.refreshTokens;
  return obj;
};

module.exports = mongoose.model('User', userSchema);
