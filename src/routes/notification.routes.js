const express = require('express');
const notificationController = require('../controllers/notification.controller');
const { requireUser } = require('../middleware/auth');

const router = express.Router();
router.use(requireUser);
router.get('/', notificationController.myNotifications);
router.post('/read', notificationController.markRead);

module.exports = router;
