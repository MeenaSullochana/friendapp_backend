const express = require('express');
const paymentController = require('../controllers/payment.controller');
const { requireUser } = require('../middleware/auth');

const router = express.Router();

router.get('/config', requireUser, paymentController.getConfig);
router.get('/history', requireUser, paymentController.myPayments);
router.post('/create-order', requireUser, paymentController.createOrder);
router.post('/verify', requireUser, paymentController.verifyPayment);
router.post('/webhook', paymentController.webhook);

module.exports = router;
