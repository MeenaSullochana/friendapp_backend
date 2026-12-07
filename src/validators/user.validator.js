const Joi = require('joi');

const updateProfile = Joi.object({
  fullName: Joi.string().min(2).max(100),
  dateOfBirth: Joi.date().iso().max('now'),
  gender: Joi.string().valid('male', 'female', 'other', 'prefer_not_to_say'),
  aboutMe: Joi.string().max(1000).allow(''),
  interests: Joi.array().items(Joi.string().trim().max(50)).max(30),
  hobbies: Joi.array().items(Joi.string().trim().max(50)).max(30),
  occupation: Joi.string().max(100).allow(''),
  languages: Joi.array().items(Joi.string().trim().max(50)).max(20),
  location: Joi.object({
    city: Joi.string().allow(''),
    state: Joi.string().allow(''),
    country: Joi.string().allow(''),
    // Accept [lng, lat] or GeoJSON { type: 'Point', coordinates: [lng, lat] }
    coordinates: Joi.alternatives().try(
      Joi.array().items(Joi.number()).length(2),
      Joi.object({
        type: Joi.string().valid('Point').default('Point'),
        coordinates: Joi.array().items(Joi.number()).length(2).required(),
      })
    ),
  }),
  relationshipPreferences: Joi.object({
    lookingFor: Joi.string().valid('friendship', 'dating', 'networking', 'other'),
    ageMin: Joi.number().min(18).max(100),
    ageMax: Joi.number().min(18).max(100),
    genders: Joi.array().items(Joi.string()),
  }),
  privacy: Joi.object({
    showAge: Joi.boolean(),
    showLocation: Joi.boolean(),
    showOnlineStatus: Joi.boolean(),
    profileVisibility: Joi.string().valid('public', 'friends', 'private'),
    allowDiscover: Joi.boolean(),
  }),
});

module.exports = { updateProfile };
