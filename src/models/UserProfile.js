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
      // GeoJSON Point stored only when both type + [lng,lat] are set
      coordinates: {
        type: {
          type: String,
          enum: ['Point'],
        },
        coordinates: {
          type: [Number],
          default: undefined,
        },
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

userProfileSchema.index(
  { 'location.coordinates': '2dsphere' },
  { partialFilterExpression: { 'location.coordinates.type': 'Point' } }
);
userProfileSchema.index({ gender: 1, age: 1 });
userProfileSchema.index({ interests: 1 });

const isValidPoint = (coords) =>
  coords &&
  coords.type === 'Point' &&
  Array.isArray(coords.coordinates) &&
  coords.coordinates.length === 2 &&
  coords.coordinates.every((n) => typeof n === 'number');

// Drop incomplete GeoJSON so 2dsphere never indexes empty points
userProfileSchema.pre('save', function stripInvalidGeo(next) {
  if (this.location && !isValidPoint(this.location.coordinates)) {
    this.location.coordinates = undefined;
  }
  next();
});

userProfileSchema.pre('findOneAndUpdate', function stripInvalidGeoOnUpdate(next) {
  const update = this.getUpdate() || {};
  const loc = update.location || update.$set?.location;
  if (loc && !isValidPoint(loc.coordinates)) {
    if (update.location) update.location.coordinates = undefined;
    if (update.$set?.location) update.$set.location.coordinates = undefined;
    this.setUpdate(update);
  }
  next();
});

module.exports = mongoose.model('UserProfile', userProfileSchema);
