const express = require('express');
const adminController = require('../controllers/admin.controller');
const walletController = require('../controllers/wallet.controller');
const { requireAdmin } = require('../middleware/auth');

const router = express.Router();

router.post('/login', adminController.adminLogin);

router.use(requireAdmin);

router.get('/dashboard', adminController.dashboardStats);
router.get('/users', adminController.listUsers);
router.get('/users/:id', adminController.getUserDetail);
router.put('/users/:id/status', adminController.updateUserStatus);
router.post('/users/:id/assign-package', adminController.assignPackage);
router.get('/users/:id/permissions', adminController.getUserPermissions);
router.put('/users/:id/permissions', adminController.updateUserPermissions);
router.post('/users/:id/permissions/reset', adminController.resetUserPermissions);

router.get('/calls', adminController.listCalls);
router.get('/conversations', adminController.listConversations);
router.get('/interests', adminController.listInterests);
router.get('/friendships', adminController.listFriendships);
router.get('/payments', adminController.listPayments);

router.get('/reports', adminController.listReports);
router.put('/reports/:id', adminController.updateReport);

router.get('/notifications', adminController.listNotifications);
router.post('/notifications', adminController.sendNotification);

router.get('/admins', adminController.listAdmins);
router.post('/admins', adminController.createAdmin);
router.get('/roles', adminController.listRoles);
router.post('/roles', adminController.createRole);
router.put('/roles/:id', adminController.updateRole);

router.get('/settings', adminController.getSettings);
router.put('/settings/:key', adminController.updateSetting);
router.get('/audit-logs', adminController.listAuditLogs);

router.post('/wallet/credit', walletController.adminCredit);
router.post('/wallet/debit', walletController.adminDebit);
router.get('/wallet/transactions', walletController.getTransactions);

module.exports = router;
