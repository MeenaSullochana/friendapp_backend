const express = require('express');
const authController = require('../controllers/auth.controller');
const validate = require('../middleware/validate');
const authValidator = require('../validators/auth.validator');
const { requireUser } = require('../middleware/auth');

const router = express.Router();

/**
 * @swagger
 * tags:
 *   name: Auth
 *   description: Password, WhatsApp OTP, Google and Facebook authentication
 */

router.post('/register', validate(authValidator.register), authController.register);
router.post('/login', validate(authValidator.login), authController.login);
router.post('/send-otp', validate(authValidator.sendOtp), authController.sendOtp);
router.post('/verify-otp', validate(authValidator.verifyOtp), authController.verifyOtp);
router.post('/forgot-password', validate(authValidator.forgotPassword), authController.forgotPassword);
router.post('/reset-password', validate(authValidator.resetPassword), authController.resetPassword);
router.post('/logout', requireUser, authController.logout);
router.get('/me', requireUser, authController.me);
router.post('/refresh-token', validate(authValidator.refreshToken), authController.refreshToken);
router.delete('/account', requireUser, authController.deleteAccount);

// WhatsApp OTP login / register
router.post('/whatsapp/send-otp', validate(authValidator.whatsappSendOtp), authController.whatsappSendOtp);
router.post('/whatsapp/verify-otp', validate(authValidator.whatsappVerifyOtp), authController.whatsappVerifyOtp);

// Social login / register (same endpoint creates account if new)
router.post('/social/google', validate(authValidator.googleAuth), authController.googleAuth);
router.post('/social/facebook', validate(authValidator.facebookAuth), authController.facebookAuth);

module.exports = router;
