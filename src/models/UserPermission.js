const mongoose = require('mongoose');

const userPermissionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    chatEnabled: { type: Boolean, default: null },
    audioCallEnabled: { type: Boolean, default: null },
    videoCallEnabled: { type: Boolean, default: null },
    interestEnabled: { type: Boolean, default: null },
    customAudioDurationLimit: { type: Number, default: null },
    customVideoDurationLimit: { type: Number, default: null },
    customDailyCallLimit: { type: Number, default: null },
    customMonthlyCallLimit: { type: Number, default: null },
    permissionOverrideEnabled: { type: Boolean, default: false },
    adminRemarks: { type: String, maxlength: 1000 },
    updatedByAdmin: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('UserPermission', userPermissionSchema);
