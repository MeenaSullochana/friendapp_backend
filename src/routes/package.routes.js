const express = require('express');
const packageController = require('../controllers/package.controller');
const { requireAdmin, optionalAuth } = require('../middleware/auth');

const router = express.Router();

router.get('/', optionalAuth, packageController.listPackages);
router.get('/:id', optionalAuth, packageController.getPackage);
router.post('/', requireAdmin, packageController.createPackage);
router.put('/:id', requireAdmin, packageController.updatePackage);
router.delete('/:id', requireAdmin, packageController.deletePackage);

module.exports = router;
