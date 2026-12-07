/**
 * Local bootstrap when system MongoDB is unavailable.
 * Starts an ephemeral MongoMemoryServer, seeds data, then runs the API.
 */
require('dotenv').config();
const { MongoMemoryServer } = require('mongodb-memory-server');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const app = require('./app');
const config = require('./config');
const { initSockets } = require('./sockets');

const runSeed = async () => {
  // Inline minimal seed so we don't process.exit from seeds/seed.js
  const {
    Admin,
    AdminRole,
    AdminPermission,
    SubscriptionPackage,
    SystemSetting,
    User,
    UserProfile,
    Wallet,
    UserPermission,
  } = require('./models');

  const PERMISSIONS = [
    { key: '*', name: 'All Access', module: 'system' },
    { key: 'users.read', name: 'View Users', module: 'users' },
    { key: 'users.write', name: 'Manage Users', module: 'users' },
  ];
  for (const p of PERMISSIONS) {
    await AdminPermission.findOneAndUpdate({ key: p.key }, p, { upsert: true });
  }

  let superRole = await AdminRole.findOne({ name: 'Super Admin' });
  if (!superRole) {
    superRole = await AdminRole.create({
      name: 'Super Admin',
      description: 'Full system access',
      permissions: ['*'],
    });
  }

  const adminEmail = config.admin.email;
  if (!(await Admin.findOne({ email: adminEmail }))) {
    await Admin.create({
      name: config.admin.name,
      email: adminEmail,
      password: config.admin.password,
      isSuperAdmin: true,
      role: superRole._id,
    });
    console.log(`Seeded admin: ${adminEmail} / ${config.admin.password}`);
  }

  const packages = [
    {
      name: 'Free',
      description: 'Basic free package',
      price: 0,
      validityDays: 3650,
      interestLimitPerDay: 3,
      chatEnabled: true,
      audioCallingEnabled: false,
      videoCallingEnabled: false,
      sortOrder: 1,
    },
    {
      name: 'Silver',
      description: 'Silver with audio',
      price: 199,
      validityDays: 30,
      interestLimitPerDay: 10,
      chatEnabled: true,
      audioCallingEnabled: true,
      videoCallingEnabled: false,
      audioCallDurationLimit: 15,
      dailyCallLimit: 5,
      monthlyCallLimit: 50,
      sortOrder: 2,
    },
    {
      name: 'Gold',
      description: 'Gold with video',
      price: 499,
      validityDays: 30,
      interestLimitPerDay: 25,
      chatEnabled: true,
      audioCallingEnabled: true,
      videoCallingEnabled: true,
      audioCallDurationLimit: 30,
      videoCallDurationLimit: 10,
      dailyCallLimit: 10,
      monthlyCallLimit: 100,
      priorityProfileVisibility: true,
      sortOrder: 3,
    },
    {
      name: 'Premium',
      description: 'Premium',
      price: 999,
      validityDays: 30,
      interestLimitPerDay: 100,
      chatEnabled: true,
      audioCallingEnabled: true,
      videoCallingEnabled: true,
      audioCallDurationLimit: 60,
      videoCallDurationLimit: 30,
      dailyCallLimit: 30,
      monthlyCallLimit: 300,
      priorityProfileVisibility: true,
      sortOrder: 4,
    },
  ];
  for (const pkg of packages) {
    await SubscriptionPackage.findOneAndUpdate({ name: pkg.name }, pkg, { upsert: true });
  }

  await SystemSetting.findOneAndUpdate(
    { key: 'require_friendship_for_chat' },
    { value: true, group: 'chat' },
    { upsert: true }
  );
  await SystemSetting.findOneAndUpdate(
    { key: 'require_friendship_for_calls' },
    { value: true, group: 'calls' },
    { upsert: true }
  );

  const demos = [
    { fullName: 'Alice Sharma', email: 'alice@example.com', mobile: '9000000001', gender: 'female' },
    { fullName: 'Rahul Verma', email: 'rahul@example.com', mobile: '9000000002', gender: 'male' },
    { fullName: 'Priya Nair', email: 'priya@example.com', mobile: '9000000003', gender: 'female' },
  ];
  for (const demo of demos) {
    if (await User.findOne({ email: demo.email })) continue;
    const user = await User.create({
      fullName: demo.fullName,
      email: demo.email,
      mobile: demo.mobile,
      password: 'User@12345',
      isEmailVerified: true,
      isMobileVerified: true,
      isVerified: true,
    });
    await UserProfile.create({
      user: user._id,
      gender: demo.gender,
      aboutMe: `Hi, I am ${demo.fullName}`,
      interests: ['music', 'travel'],
      age: 25,
      dateOfBirth: new Date('1999-01-15'),
      profileCompleted: true,
      location: {
        city: 'Mumbai',
        country: 'India',
        coordinates: { type: 'Point', coordinates: [72.8777, 19.076] },
      },
    });
    await Wallet.create({ user: user._id, balance: 100 });
    await UserPermission.create({ user: user._id });
    console.log(`Seeded user: ${demo.email}`);
  }
};

const start = async () => {
  console.log('Starting MongoMemoryServer (system MongoDB not required)...');
  const mongod = await MongoMemoryServer.create({
    instance: { dbName: 'friendapp', launchTimeout: 120000 },
    binary: { version: '6.0.19' },
  });
  const uri = mongod.getUri();
  process.env.MONGODB_URI = uri;
  config.mongodbUri = uri;

  await mongoose.connect(uri);
  console.log('In-memory MongoDB connected');
  await runSeed();

  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
  });
  app.set('io', io);
  initSockets(io);

  server.listen(config.port, () => {
    console.log(`FriendApp API running on http://localhost:${config.port}`);
    console.log(`Swagger: http://localhost:${config.port}/api/docs`);
    console.log('Admin login: admin@friendapp.com / Admin@12345');
  });

  const shutdown = async () => {
    await mongoose.disconnect();
    await mongod.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
};

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
