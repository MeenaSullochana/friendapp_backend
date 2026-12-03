const express = require('express');
const friendController = require('../controllers/friend.controller');
const { requireUser } = require('../middleware/auth');

const router = express.Router();
router.use(requireUser);

router.get('/', friendController.getFriends);
router.get('/suggestions', friendController.getSuggestions);
router.delete('/:id', friendController.removeFriend);

module.exports = router;
