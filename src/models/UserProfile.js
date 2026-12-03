const mongoose = require('mongoose');

const photoSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    publicId: String,
    isPrimary: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const privacySchema = new mongoose.Schema(
  {
    showAge: { type: Boolean, default: true },
    showLocation: { type: Boolean, default: true },
    showOnlineStatus: { type: Boolean, default: true },
    profileVisibility: {
      type: String,
      enum: ['public', 'friends', 'private'],
      default: 'public',
    },
    allowDiscover: { type: Boolean, default: true },
  },
  { _id: false }
);

const userProfileSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    dateOfBirth: Date,
    age: Number,
    gender: { type: String, enum: ['male', 'female', 'other', 'prefer_not_to_say'] },
    profilePhoto: String,
    photos: [photoSchema],
    location: {
      city: String,
      state: String,
      country: String,
      coordinates: {
        type: { type: String, enum: ['Point'], default: 'Point' },
        coordinates: { type: [Number], default: undefined },
      },
    },
    aboutMe: { type: String, maxlength: 1000 },
    interests: [{ type: String, trim: true }],
    hobbies: [{ type: String, trim: true }],
    occupation: String,
    languages: [{ type: String, trim: true }],
    relationshipPreferences: {
      lookingFor: { type: String, enum: ['friendship', 'dating', 'networking', 'other'] },
      ageMin: Number,
      ageMax: Number,
      genders: [{ type: String }],
    },
    privacy: { type: privacySchema, default: () => ({}) },
    profileCompleted: { type: Boolean, default: false },
  },
  { timestamps: true }
);

userProfileSchema.index({ 'location.coordinates': '2dsphere' });
userProfileSchema.index({ gender: 1, age: 1 });
userProfileSchema.index({ interests: 1 });

module.exports = mongoose.model('UserProfile', userProfileSchema);
