const express = require('express');
const subscriptionController = require('../controllers/subscription.controller');
const { requireUser } = require('../middleware/auth');

const router = express.Router();
router.use(requireUser);

router.post('/purchase', subscriptionController.purchase);
router.get('/my-subscription', subscriptionController.mySubscription);
router.get('/history', subscriptionController.history);
router.post('/cancel', subscriptionController.cancel);

module.exports = router;
