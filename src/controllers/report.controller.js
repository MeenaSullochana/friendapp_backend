const { UserReport } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');

const createReport = asyncHandler(async (req, res) => {
  const { type, reportedUser, reportedMessage, reportedConversation, reason, description } = req.body;
  if (!type || !reason) throw new AppError('type and reason are required', 400);

  const report = await UserReport.create({
    reporter: req.user._id,
    type,
    reportedUser,
    reportedMessage,
    reportedConversation,
    reason,
    description,
  });

  return success(res, { report }, 'Report submitted', 201);
});

module.exports = { createReport };
