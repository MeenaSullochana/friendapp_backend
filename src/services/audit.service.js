const { AuditLog } = require('../models');

const logAudit = async ({
  actorType,
  actorId,
  action,
  module,
  resourceType,
  resourceId,
  details,
  req,
}) => {
  try {
    await AuditLog.create({
      actorType,
      actorId,
      action,
      module,
      resourceType,
      resourceId,
      details,
      ipAddress: req?.ip,
      userAgent: req?.headers?.['user-agent'],
    });
  } catch (err) {
    console.error('Audit log failed:', err.message);
  }
};

module.exports = { logAudit };
