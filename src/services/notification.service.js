const { Notification, User } = require('../models');
const config = require('../config');

let firebaseApp = null;

const initFirebase = () => {
  if (firebaseApp) return firebaseApp;
  if (!config.firebase.projectId || !config.firebase.clientEmail || !config.firebase.privateKey) {
    return null;
  }
  try {
    // eslint-disable-next-line global-require
    const admin = require('firebase-admin');
    if (!admin.apps.length) {
      firebaseApp = admin.initializeApp({
        credential: admin.credential.cert({
          projectId: config.firebase.projectId,
          clientEmail: config.firebase.clientEmail,
          privateKey: config.firebase.privateKey,
        }),
      });
    } else {
      firebaseApp = admin.app();
    }
    return firebaseApp;
  } catch (err) {
    console.warn('Firebase init skipped:', err.message);
    return null;
  }
};

const createNotification = async ({ userId, title, body, type = 'system', data = {}, sendPush = true }) => {
  const notification = await Notification.create({
    user: userId,
    title,
    body,
    type,
    data,
    sentVia: ['in_app'],
  });

  if (sendPush) {
    await sendPushNotification(userId, title, body, data);
    notification.sentVia.push('push');
    await notification.save();
  }

  return notification;
};

const sendPushNotification = async (userId, title, body, data = {}) => {
  const app = initFirebase();
  if (!app) return false;

  const user = await User.findById(userId);
  if (!user) return false;

  const tokens = (user.devices || []).map((d) => d.fcmToken).filter(Boolean);
  if (!tokens.length) return false;

  try {
    // eslint-disable-next-line global-require
    const admin = require('firebase-admin');
    await admin.messaging().sendEachForMulticast({
      tokens,
      notification: { title, body },
      data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v)])),
    });
    return true;
  } catch (err) {
    console.warn('Push notification failed:', err.message);
    return false;
  }
};

module.exports = {
  createNotification,
  sendPushNotification,
  initFirebase,
};
