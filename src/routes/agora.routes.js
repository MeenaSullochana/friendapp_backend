const express = require('express');
const agoraController = require('../controllers/agora.controller');
const { requireUser } = require('../middleware/auth');

const router = express.Router();
router.use(requireUser);

router.post('/token', agoraController.createToken);
router.post('/token/renew', agoraController.renewToken);
router.post('/call/initiate', agoraController.initiateCall);
router.post('/call/accept', agoraController.acceptCall);
router.post('/call/reject', agoraController.rejectCall);
router.post('/call/end', agoraController.endCall);
router.get('/call/history', agoraController.callHistory);
router.get('/call/:id', agoraController.getCall);

module.exports = router;
