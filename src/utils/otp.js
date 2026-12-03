const generateOtp = (length = 6) => {
  const max = 10 ** length;
  const min = 10 ** (length - 1);
  return String(Math.floor(min + Math.random() * (max - min)));
};

module.exports = { generateOtp };
