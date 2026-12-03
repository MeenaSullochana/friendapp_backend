const express = require('express');
const chatController = require('../controllers/chat.controller');
const { requireUser } = require('../middleware/auth');
const upload = require('../middleware/upload');

const router = express.Router();
router.use(requireUser);

router.post('/create', chatController.createConversation);
router.get('/conversations', chatController.getConversations);
router.get('/messages/:conversationId', chatController.getMessages);
router.post('/send', upload.single('image'), (req, res, next) => {
  if (req.file) {
    req.body.type = 'image';
    req.body.mediaUrl = `/uploads/${req.file.filename}`;
  }
  return chatController.sendMessage(req, res, next);
});
router.delete('/message/:id', chatController.deleteMessage);
router.post('/read/:conversationId', chatController.markRead);

module.exports = router;
