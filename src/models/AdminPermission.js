const mongoose = require('mongoose');

const adminPermissionSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    module: { type: String, required: true },
    description: String,
  },
  { timestamps: true }
);

module.exports = mongoose.model('AdminPermission', adminPermissionSchema);
