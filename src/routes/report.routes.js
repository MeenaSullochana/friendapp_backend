const express = require('express');
const reportController = require('../controllers/report.controller');
const { requireUser } = require('../middleware/auth');

const router = express.Router();
router.post('/', requireUser, reportController.createReport);

module.exports = router;
