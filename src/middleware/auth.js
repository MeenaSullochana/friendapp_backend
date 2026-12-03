const jwt = require('jsonwebtoken');
const config = require('../config');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { User, Admin } = require('../models');

const authenticate = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    throw new AppError('Authentication required', 401);
  }

  const token = header.split(' ')[1];
  const decoded = jwt.verify(token, config.jwt.secret);

  if (decoded.type === 'admin') {
    const admin = await Admin.findById(decoded.id).populate('role');
    if (!admin || !admin.isActive) throw new AppError('Admin not found or inactive', 401);
    req.admin = admin;
    req.authType = 'admin';
    return next();
  }

  const user = await User.findById(decoded.id);
  if (!user || !user.isActive || user.isBlocked || user.deletedAt) {
    throw new AppError('User not found or inactive', 401);
  }

  req.user = user;
  req.authType = 'user';
  return next();
});

const requireUser = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    throw new AppError('Authentication required', 401);
  }

  const token = header.split(' ')[1];
  const decoded = jwt.verify(token, config.jwt.secret);
  if (decoded.type === 'admin') throw new AppError('User access required', 403);

  const user = await User.findById(decoded.id);
  if (!user || !user.isActive || user.isBlocked || user.deletedAt) {
    throw new AppError('User not found or inactive', 401);
  }

  req.user = user;
  req.authType = 'user';
  return next();
});

const requireAdmin = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    throw new AppError('Authentication required', 401);
  }

  const token = header.split(' ')[1];
  const decoded = jwt.verify(token, config.jwt.secret);
  if (decoded.type !== 'admin') throw new AppError('Admin access required', 403);

  const admin = await Admin.findById(decoded.id).populate('role');
  if (!admin || !admin.isActive) throw new AppError('Admin not found or inactive', 401);

  req.admin = admin;
  req.authType = 'admin';
  return next();
});

const optionalAuth = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return next();
  try {
    const token = header.split(' ')[1];
    const decoded = jwt.verify(token, config.jwt.secret);
    if (decoded.type === 'admin') {
      req.admin = await Admin.findById(decoded.id);
      req.authType = 'admin';
    } else {
      req.user = await User.findById(decoded.id);
      req.authType = 'user';
    }
  } catch (_) {
    // ignore invalid optional token
  }
  return next();
});

const requirePermission = (...permissions) =>
  asyncHandler(async (req, res, next) => {
    if (!req.admin) throw new AppError('Admin access required', 403);
    if (req.admin.isSuperAdmin) return next();
    const rolePerms = req.admin.role?.permissions || [];
    const allowed = permissions.every((p) => rolePerms.includes(p) || rolePerms.includes('*'));
    if (!allowed) throw new AppError('Insufficient permissions', 403);
    return next();
  });

module.exports = {
  authenticate,
  requireUser,
  requireAdmin,
  optionalAuth,
  requirePermission,
};
