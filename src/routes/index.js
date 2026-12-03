const express = require('express');
const authRoutes = require('./auth.routes');
const userRoutes = require('./user.routes');
const interestRoutes = require('./interest.routes');
const friendRoutes = require('./friend.routes');
const chatRoutes = require('./chat.routes');
const agoraRoutes = require('./agora.routes');
const packageRoutes = require('./package.routes');
const subscriptionRoutes = require('./subscription.routes');
const walletRoutes = require('./wallet.routes');
const paymentRoutes = require('./payment.routes');
const reportRoutes = require('./report.routes');
const notificationRoutes = require('./notification.routes');
const adminRoutes = require('./admin.routes');

const router = express.Router();

router.get('/health', (req, res) => {
  res.json({ success: true, message: 'FriendApp API is healthy', data: { uptime: process.uptime() } });
});

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/interests', interestRoutes);
router.use('/friends', friendRoutes);
router.use('/chat', chatRoutes);
router.use('/agora', agoraRoutes);
router.use('/packages', packageRoutes);
router.use('/subscriptions', subscriptionRoutes);
router.use('/wallet', walletRoutes);
router.use('/payment', paymentRoutes);
router.use('/reports', reportRoutes);
router.use('/notifications', notificationRoutes);
router.use('/admin', adminRoutes);

module.exports = router;
