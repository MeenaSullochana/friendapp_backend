const config = require('../config');
const AppError = require('../utils/AppError');

const verifyGoogleToken = async (idToken) => {
  if (!idToken) throw new AppError('Google idToken is required', 400);

  const url = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`;
  const response = await fetch(url);
  if (!response.ok) throw new AppError('Invalid Google token', 401);

  const data = await response.json();
  if (config.google.clientId && data.aud !== config.google.clientId) {
    throw new AppError('Google token audience mismatch', 401);
  }

  return {
    provider: 'google',
    providerId: data.sub,
    email: data.email ? String(data.email).toLowerCase() : undefined,
    fullName: data.name || data.email?.split('@')[0] || 'Google User',
    picture: data.picture,
    emailVerified: data.email_verified === 'true' || data.email_verified === true,
  };
};

const verifyFacebookToken = async (accessToken) => {
  if (!accessToken) throw new AppError('Facebook accessToken is required', 400);

  if (config.facebook.appId && config.facebook.appSecret) {
    const appToken = `${config.facebook.appId}|${config.facebook.appSecret}`;
    const debugUrl =
      `https://graph.facebook.com/debug_token?input_token=${encodeURIComponent(accessToken)}` +
      `&access_token=${encodeURIComponent(appToken)}`;
    const debugRes = await fetch(debugUrl);
    if (!debugRes.ok) throw new AppError('Invalid Facebook token', 401);
    const debug = await debugRes.json();
    if (!debug?.data?.is_valid) throw new AppError('Facebook token is not valid', 401);
    if (debug.data.app_id && debug.data.app_id !== config.facebook.appId) {
      throw new AppError('Facebook token app mismatch', 401);
    }
  }

  const profileUrl =
    `https://graph.facebook.com/me?fields=id,name,email,picture.type(large)` +
    `&access_token=${encodeURIComponent(accessToken)}`;
  const response = await fetch(profileUrl);
  if (!response.ok) throw new AppError('Invalid Facebook token', 401);
  const data = await response.json();

  return {
    provider: 'facebook',
    providerId: data.id,
    email: data.email ? String(data.email).toLowerCase() : undefined,
    fullName: data.name || 'Facebook User',
    picture: data.picture?.data?.url,
    emailVerified: !!data.email,
  };
};

module.exports = {
  verifyGoogleToken,
  verifyFacebookToken,
};
