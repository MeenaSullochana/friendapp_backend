const express = require('express');
const interestController = require('../controllers/interest.controller');
const { requireUser } = require('../middleware/auth');

const router = express.Router();
router.use(requireUser);

router.post('/send', interestController.sendInterest);
router.get('/sent', interestController.getSent);
router.get('/received', interestController.getReceived);
router.post('/accept/:id', interestController.acceptInterest);
router.post('/reject/:id', interestController.rejectInterest);
router.delete('/cancel/:id', interestController.cancelInterest);

module.exports = router;
