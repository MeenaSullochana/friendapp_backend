const { SubscriptionPackage, UserSubscription } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const { logAudit } = require('../services/audit.service');

const createPackage = asyncHandler(async (req, res) => {
  const pkg = await SubscriptionPackage.create(req.body);
  await logAudit({
    actorType: 'admin',
    actorId: req.admin._id,
    action: 'package.create',
    module: 'packages',
    resourceType: 'SubscriptionPackage',
    resourceId: pkg._id,
    req,
  });
  return success(res, { package: pkg }, 'Package created', 201);
});

const listPackages = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.authType !== 'admin') filter.isActive = true;
  else if (req.query.isActive !== undefined) filter.isActive = req.query.isActive === 'true';

  const packages = await SubscriptionPackage.find(filter).sort({ sortOrder: 1, price: 1 });
  return success(res, { packages });
});

const getPackage = asyncHandler(async (req, res) => {
  const pkg = await SubscriptionPackage.findById(req.params.id);
  if (!pkg) throw new AppError('Package not found', 404);
  return success(res, { package: pkg });
});

const updatePackage = asyncHandler(async (req, res) => {
  const pkg = await SubscriptionPackage.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  });
  if (!pkg) throw new AppError('Package not found', 404);
  await logAudit({
    actorType: 'admin',
    actorId: req.admin._id,
    action: 'package.update',
    module: 'packages',
    resourceType: 'SubscriptionPackage',
    resourceId: pkg._id,
    details: req.body,
    req,
  });
  return success(res, { package: pkg }, 'Package updated');
});

const deletePackage = asyncHandler(async (req, res) => {
  const activeSubs = await UserSubscription.countDocuments({
    package: req.params.id,
    status: 'active',
  });
  if (activeSubs > 0) {
    throw new AppError('Cannot delete package with active subscriptions. Deactivate instead.', 400);
  }
  const pkg = await SubscriptionPackage.findByIdAndDelete(req.params.id);
  if (!pkg) throw new AppError('Package not found', 404);
  return success(res, {}, 'Package deleted');
});

module.exports = {
  createPackage,
  listPackages,
  getPackage,
  updatePackage,
  deletePackage,
};
