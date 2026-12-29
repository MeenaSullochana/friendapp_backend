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

/**
 * @swagger
 * /auth/mobile/send-otp:
 *   post:
 *     tags: [Auth]
 *     summary: Request a 4-digit OTP for mobile login or registration
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [mobile]
 *             properties:
 *               mobile: { type: string, example: "9876543210" }
 *     responses:
 *       200: { description: OTP generated, valid for 5 minutes }
 * /auth/mobile/resend-otp:
 *   post:
 *     tags: [Auth]
 *     summary: Replace the pending mobile OTP with a new one
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [mobile]
 *             properties:
 *               mobile: { type: string, example: "9876543210" }
 *     responses:
 *       200: { description: New OTP generated, valid for 5 minutes }
 * /auth/mobile/verify-otp:
 *   post:
 *     tags: [Auth]
 *     summary: Verify the 4-digit mobile OTP and issue tokens
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [mobile, otp]
 *             properties:
 *               mobile: { type: string, example: "9876543210" }
 *               otp: { type: string, example: "1234" }
 *     responses:
 *       200: { description: Login or registration successful }
 *       410: { description: OTP expired }
 */
router.post('/mobile/send-otp', validate(authValidator.mobileSendOtp), authController.mobileSendOtp);
router.post('/mobile/verify-otp', validate(authValidator.mobileVerifyOtp), authController.mobileVerifyOtp);
router.post('/mobile/resend-otp', validate(authValidator.mobileSendOtp), authController.mobileResendOtp);

// WhatsApp OTP login / register
router.post('/whatsapp/send-otp', validate(authValidator.whatsappSendOtp), authController.whatsappSendOtp);
router.post('/whatsapp/verify-otp', validate(authValidator.whatsappVerifyOtp), authController.whatsappVerifyOtp);

// Social login / register (same endpoint creates account if new)
router.post('/social/google', validate(authValidator.googleAuth), authController.googleAuth);
router.post('/social/facebook', validate(authValidator.facebookAuth), authController.facebookAuth);

module.exports = router;
