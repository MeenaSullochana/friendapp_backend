const express = require('express');
const userController = require('../controllers/user.controller');
const validate = require('../middleware/validate');
const { updateProfile } = require('../validators/user.validator');
const { requireUser } = require('../middleware/auth');
const upload = require('../middleware/upload');

const router = express.Router();

router.use(requireUser);

router.post('/profile', validate(updateProfile), userController.createOrUpdateProfile);
router.get('/profile', userController.getProfile);
router.put('/profile', validate(updateProfile), userController.createOrUpdateProfile);
router.post('/upload-photo', upload.single('photo'), userController.uploadPhoto);
router.delete('/photo/:id', userController.deletePhoto);
router.get('/discover', userController.discoverUsers);
router.get('/search', userController.searchUsers);
router.get('/:id', userController.getUserById);
router.post('/:id/block', userController.blockUser);
router.delete('/:id/block', userController.unblockUser);

module.exports = router;
