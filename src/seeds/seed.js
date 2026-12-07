require('dotenv').config();
const connectDB = require('../config/db');
const config = require('../config');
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
} = require('../models');

const PERMISSIONS = [
  { key: '*', name: 'All Access', module: 'system', description: 'Full access' },
  { key: 'users.read', name: 'View Users', module: 'users' },
  { key: 'users.write', name: 'Manage Users', module: 'users' },
  { key: 'packages.write', name: 'Manage Packages', module: 'packages' },
  { key: 'calls.read', name: 'View Calls', module: 'calls' },
  { key: 'chat.read', name: 'View Chat Metadata', module: 'chat' },
  { key: 'wallet.write', name: 'Manage Wallet', module: 'wallet' },
  { key: 'reports.write', name: 'Manage Reports', module: 'reports' },
  { key: 'settings.write', name: 'Manage Settings', module: 'settings' },
];

const PACKAGES = [
  {
    name: 'Free',
    description: 'Basic free package',
    price: 0,
    validityDays: 3650,
    interestLimitPerDay: 3,
    chatEnabled: true,
    audioCallingEnabled: false,
    videoCallingEnabled: false,
    audioCallDurationLimit: 0,
    videoCallDurationLimit: 0,
    dailyCallLimit: 0,
    monthlyCallLimit: 0,
    priorityProfileVisibility: false,
    sortOrder: 1,
  },
  {
    name: 'Silver',
    description: 'Silver membership with audio calls',
    price: 199,
    validityDays: 30,
    interestLimitPerDay: 10,
    chatEnabled: true,
    audioCallingEnabled: true,
    videoCallingEnabled: false,
    audioCallDurationLimit: 15,
    videoCallDurationLimit: 0,
    dailyCallLimit: 5,
    monthlyCallLimit: 50,
    priorityProfileVisibility: false,
    sortOrder: 2,
  },
  {
    name: 'Gold',
    description: 'Gold membership with audio and limited video',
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
    description: 'Premium unlimited social experience',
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

const seed = async () => {
  await connectDB();
  console.log('Seeding database...');

  for (const p of PERMISSIONS) {
    await AdminPermission.findOneAndUpdate({ key: p.key }, p, { upsert: true, new: true });
  }

  let superRole = await AdminRole.findOne({ name: 'Super Admin' });
  if (!superRole) {
    superRole = await AdminRole.create({
      name: 'Super Admin',
      description: 'Full system access',
      permissions: ['*'],
    });
  }

  let admin = await Admin.findOne({ email: config.admin.email });
  if (!admin) {
    admin = await Admin.create({
      name: config.admin.name,
      email: config.admin.email,
      password: config.admin.password,
      isSuperAdmin: true,
      role: superRole._id,
    });
    console.log(`Admin created: ${config.admin.email} / ${config.admin.password}`);
  } else {
    console.log(`Admin already exists: ${config.admin.email}`);
  }

  for (const pkg of PACKAGES) {
    await SubscriptionPackage.findOneAndUpdate({ name: pkg.name }, pkg, {
      upsert: true,
      new: true,
    });
  }
  console.log('Packages seeded');

  const settings = [
    {
      key: 'require_friendship_for_chat',
      value: true,
      description: 'Only friends can chat',
      group: 'chat',
    },
    {
      key: 'require_friendship_for_calls',
      value: true,
      description: 'Only friends can call',
      group: 'calls',
    },
    {
      key: 'free_tier_defaults',
      value: {
        chatEnabled: true,
        audioCallingEnabled: false,
        videoCallingEnabled: false,
        interestLimitPerDay: 3,
      },
      description: 'Defaults when user has no subscription',
      group: 'packages',
    },
    {
      key: 'app_name',
      value: 'FriendApp',
      description: 'Application display name',
      group: 'general',
    },
  ];

  for (const s of settings) {
    await SystemSetting.findOneAndUpdate({ key: s.key }, s, { upsert: true, new: true });
  }

  const demoUsers = [
    {
      fullName: 'Alice Sharma',
      email: 'alice@example.com',
      mobile: '9000000001',
      password: 'User@12345',
      gender: 'female',
    },
    {
      fullName: 'Rahul Verma',
      email: 'rahul@example.com',
      mobile: '9000000002',
      password: 'User@12345',
      gender: 'male',
    },
    {
      fullName: 'Priya Nair',
      email: 'priya@example.com',
      mobile: '9000000003',
      password: 'User@12345',
      gender: 'female',
    },
  ];

  for (const demo of demoUsers) {
    let user = await User.findOne({ email: demo.email });
    if (!user) {
      user = await User.create({
        fullName: demo.fullName,
        email: demo.email,
        mobile: demo.mobile,
        password: demo.password,
        isEmailVerified: true,
        isMobileVerified: true,
        isVerified: true,
        isActive: true,
      });
      await UserProfile.create({
        user: user._id,
        gender: demo.gender,
        aboutMe: `Hi, I am ${demo.fullName}`,
        interests: ['music', 'travel', 'movies'],
        hobbies: ['reading', 'cooking'],
        age: 25,
        dateOfBirth: new Date('1999-01-15'),
        profileCompleted: true,
        privacy: { allowDiscover: true, profileVisibility: 'public' },
        location: {
          city: 'Mumbai',
          country: 'India',
          coordinates: { type: 'Point', coordinates: [72.8777, 19.076] },
        },
      });
      await Wallet.create({ user: user._id, balance: 100 });
      await UserPermission.create({ user: user._id });
      console.log(`Demo user created: ${demo.email}`);
    }
  }

  console.log('Seed completed successfully');
  process.exit(0);
};

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
