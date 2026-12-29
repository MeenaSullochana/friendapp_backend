const Joi = require('joi');

const deviceFields = {
  deviceId: Joi.string().optional(),
  deviceType: Joi.string().valid('android', 'ios', 'web', 'other').optional(),
  fcmToken: Joi.string().optional(),
};

const register = Joi.object({
  fullName: Joi.string().min(2).max(100).required(),
  email: Joi.string().email().optional(),
  mobile: Joi.string().pattern(/^[0-9]{10,15}$/).optional(),
  password: Joi.string().min(6).max(72).required(),
  ...deviceFields,
}).or('email', 'mobile');

const login = Joi.object({
  email: Joi.string().email().optional(),
  mobile: Joi.string().optional(),
  password: Joi.string().required(),
  ...deviceFields,
}).or('email', 'mobile');

const sendOtp = Joi.object({
  email: Joi.string().email().optional(),
  mobile: Joi.string().optional(),
  purpose: Joi.string()
    .valid('register', 'login', 'forgot', 'verify_email', 'verify_mobile')
    .required(),
}).or('email', 'mobile');

const verifyOtp = Joi.object({
  email: Joi.string().email().optional(),
  mobile: Joi.string().optional(),
  otp: Joi.string().length(6).required(),
  purpose: Joi.string()
    .valid('register', 'login', 'forgot', 'verify_email', 'verify_mobile')
    .required(),
  fullName: Joi.string().min(2).max(100).optional(),
  ...deviceFields,
}).or('email', 'mobile');

const forgotPassword = Joi.object({
  email: Joi.string().email().optional(),
  mobile: Joi.string().optional(),
}).or('email', 'mobile');

const resetPassword = Joi.object({
  email: Joi.string().email().optional(),
  mobile: Joi.string().optional(),
  otp: Joi.string().length(6).required(),
  newPassword: Joi.string().min(6).max(72).required(),
}).or('email', 'mobile');

const refreshToken = Joi.object({
  refreshToken: Joi.string().required(),
});

const whatsappSendOtp = Joi.object({
  mobile: Joi.string().pattern(/^[0-9+]{10,15}$/).required(),
  purpose: Joi.string().valid('login', 'register').required(),
  fullName: Joi.string().min(2).max(100).when('purpose', {
    is: 'register',
    then: Joi.optional(),
    otherwise: Joi.forbidden(),
  }),
});

const whatsappVerifyOtp = Joi.object({
  mobile: Joi.string().pattern(/^[0-9+]{10,15}$/).required(),
  otp: Joi.string().length(6).required(),
  purpose: Joi.string().valid('login', 'register').required(),
  fullName: Joi.string().min(2).max(100).optional(),
  ...deviceFields,
});

const googleAuth = Joi.object({
  idToken: Joi.string().required(),
  fullName: Joi.string().min(2).max(100).optional(),
  ...deviceFields,
});

const facebookAuth = Joi.object({
  accessToken: Joi.string().required(),
  fullName: Joi.string().min(2).max(100).optional(),
  ...deviceFields,
});

const mobileNumber = Joi.string()
  .trim()
  .pattern(/^\+?[0-9]{10,15}$/)
  .required()
  .messages({ 'string.pattern.base': 'mobile must be 10 to 15 digits' });

const mobileSendOtp = Joi.object({
  mobile: mobileNumber,
});

const mobileVerifyOtp = Joi.object({
  mobile: mobileNumber,
  otp: Joi.string()
    .pattern(/^[0-9]{4}$/)
    .required()
    .messages({ 'string.pattern.base': 'otp must be 4 digits' }),
  ...deviceFields,
});

module.exports = {
  mobileSendOtp,
  mobileVerifyOtp,
  register,
  login,
  sendOtp,
  verifyOtp,
  forgotPassword,
  resetPassword,
  refreshToken,
  whatsappSendOtp,
  whatsappVerifyOtp,
  googleAuth,
  facebookAuth,
};
