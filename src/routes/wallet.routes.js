const express = require('express');
const walletController = require('../controllers/wallet.controller');
const { requireUser, requireAdmin } = require('../middleware/auth');

const router = express.Router();

router.get('/balance', requireUser, walletController.getBalance);
router.get('/transactions', requireUser, walletController.getTransactions);

module.exports = router;
