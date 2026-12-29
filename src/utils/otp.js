const crypto = require('crypto');

const generateOtp = (length = 6) => {
  const max = 10 ** length;
  const min = 10 ** (length - 1);
  return String(crypto.randomInt(min, max));
};

module.exports = { generateOtp };
