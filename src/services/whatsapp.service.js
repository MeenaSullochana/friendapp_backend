const config = require('../config');
const AppError = require('../utils/AppError');

/**
 * Send OTP over WhatsApp.
 * Uses Twilio WhatsApp when credentials are configured; otherwise logs in development.
 */
const sendWhatsAppOtp = async ({ mobile, otp }) => {
  const to = normalizeWhatsAppNumber(mobile);

  if (config.twilio.accountSid && config.twilio.authToken && config.twilio.whatsappFrom) {
    const auth = Buffer.from(`${config.twilio.accountSid}:${config.twilio.authToken}`).toString('base64');
    const body = new URLSearchParams({
      From: config.twilio.whatsappFrom.startsWith('whatsapp:')
        ? config.twilio.whatsappFrom
        : `whatsapp:${config.twilio.whatsappFrom}`,
      To: `whatsapp:${to}`,
      Body: `Your FriendApp verification code is ${otp}. Valid for ${config.otpExpiryMinutes} minutes.`,
    });

    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${config.twilio.accountSid}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body,
      }
    );

    if (!response.ok) {
      const err = await response.text();
      console.error('Twilio WhatsApp error:', err);
      throw new AppError('Failed to send WhatsApp OTP', 502);
    }

    return { channel: 'whatsapp', provider: 'twilio', to };
  }

  if (config.nodeEnv === 'production') {
    throw new AppError('WhatsApp OTP provider is not configured', 503);
  }

  console.log(`[DEV WhatsApp OTP] to=${to} otp=${otp}`);
  return { channel: 'whatsapp', provider: 'dev', to };
};

const normalizeWhatsAppNumber = (mobile) => {
  const digits = String(mobile || '').replace(/\D/g, '');
  if (!digits) throw new AppError('Valid mobile number is required', 400);
  // If 10-digit Indian number, prefix country code
  if (digits.length === 10) return `+91${digits}`;
  if (digits.startsWith('00')) return `+${digits.slice(2)}`;
  if (!digits.startsWith('+') && digits.length > 10) return `+${digits}`;
  return digits.startsWith('+') ? digits : `+${digits}`;
};

module.exports = {
  sendWhatsAppOtp,
  normalizeWhatsAppNumber,
};
