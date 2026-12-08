require('dotenv').config();

const config = {
  port: process.env.PORT || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/friendapp',
  jwt: {
    secret: process.env.JWT_SECRET || 'dev_jwt_secret_change_me',
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'dev_refresh_secret_change_me',
    accessExpiry: process.env.JWT_ACCESS_EXPIRY || '15m',
    refreshExpiry: process.env.JWT_REFRESH_EXPIRY || '7d',
  },
  agora: {
    appId: process.env.AGORA_APP_ID || '',
    appCertificate: process.env.AGORA_APP_CERTIFICATE || '',
    tokenExpiry: parseInt(process.env.AGORA_TOKEN_EXPIRY || '3600', 10),
  },
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
  },
  uploadProvider: process.env.UPLOAD_PROVIDER || 'local',
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET || '',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
  },
  firebase: {
    projectId: process.env.FIREBASE_PROJECT_ID || '',
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL || '',
    privateKey: (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
  },
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || '',
  },
  facebook: {
    appId: process.env.FACEBOOK_APP_ID || '',
    appSecret: process.env.FACEBOOK_APP_SECRET || '',
  },
  twilio: {
    accountSid: process.env.TWILIO_ACCOUNT_SID || '',
    authToken: process.env.TWILIO_AUTH_TOKEN || '',
    whatsappFrom: process.env.TWILIO_WHATSAPP_FROM || '',
  },
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  // MOBILE_ORIGIN=* allows Flutter (native + web) and other mobile clients.
  // Set to a comma list to restrict; leave * for mobile apps.
  mobileOrigin: (process.env.MOBILE_ORIGIN || '*').trim(),
  corsAllowAll: (process.env.MOBILE_ORIGIN || '*').trim() === '*',
  // Local admin + Netlify admin. Extra origins via comma-separated CLIENT_URL.
  allowedOrigins: [
    ...new Set(
      [
        'http://localhost:5173',
        'http://localhost:5174',
        'http://127.0.0.1:5173',
        'http://127.0.0.1:5174',
        'https://friend-app1.netlify.app',
        ...(process.env.CLIENT_URL || '').split(','),
        ...((process.env.MOBILE_ORIGIN || '*') === '*'
          ? []
          : (process.env.MOBILE_ORIGIN || '').split(',')),
      ]
        .map((origin) => origin.trim().replace(/\/$/, ''))
        .filter(Boolean)
    ),
  ],
  otpExpiryMinutes: parseInt(process.env.OTP_EXPIRY_MINUTES || '10', 10),
  callRingTimeoutSeconds: parseInt(process.env.CALL_RING_TIMEOUT_SECONDS || '45', 10),
  maxFileSizeMb: parseInt(process.env.MAX_FILE_SIZE_MB || '5', 10),
  admin: {
    email: process.env.ADMIN_EMAIL || 'admin@friendapp.com',
    password: process.env.ADMIN_PASSWORD || 'Admin@12345',
    name: process.env.ADMIN_NAME || 'Super Admin',
  },
};

module.exports = config;
