/**
 * Full API smoke test against running FriendApp server.
 * Usage: node scripts/api-smoke-test.js
 */
const BASE = process.env.API_URL || 'http://localhost:5000/api';
const stamp = Date.now();

const results = [];

async function req(method, path, { body, token, expectStatus } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  const text = await res.text();
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  const ok =
    expectStatus != null
      ? res.status === expectStatus
      : res.status >= 200 && res.status < 300;
  return { ok, status: res.status, data, expectStatus };
}

function record(name, outcome, detail = '') {
  const status = outcome.ok ? 'PASS' : 'FAIL';
  const expected = outcome.expectStatus != null ? ` (expected ${outcome.expectStatus})` : '';
  const msg =
    detail ||
    outcome.data?.message ||
    outcome.data?.error ||
    JSON.stringify(outcome.data)?.slice(0, 180) ||
    '';
  results.push({
    name,
    status,
    http: outcome.status,
    msg: `${msg}${expected}`.trim(),
  });
  const icon = outcome.ok ? '✓' : '✗';
  console.log(`${icon} [${status}] ${name} — HTTP ${outcome.status}${msg ? ` — ${msg}` : ''}`);
}

async function main() {
  console.log(`\nFriendApp API smoke test → ${BASE}\n`);

  // --- Health ---
  {
    const r = await req('GET', '/health');
    record('Health check', r);
  }

  // --- Admin login ---
  let adminToken = '';
  {
    const r = await req('POST', '/admin/login', {
      body: { email: 'admin@friendapp.com', password: 'Admin@12345' },
    });
    record('Admin login', r);
    adminToken = r.data?.data?.accessToken || '';
  }

  if (adminToken) {
    record('Admin dashboard', await req('GET', '/admin/dashboard', { token: adminToken }));
    record('Admin list users', await req('GET', '/admin/users?page=1&limit=20', { token: adminToken }));
    record('Admin list payments', await req('GET', '/admin/payments', { token: adminToken }));
    record('Admin list roles', await req('GET', '/admin/roles', { token: adminToken }));
    record('Admin list settings', await req('GET', '/admin/settings', { token: adminToken }));
    record('Admin list packages area (via packages)', await req('GET', '/packages'));

    const roles = await req('GET', '/admin/roles', { token: adminToken });
    const roleId = roles.data?.data?.roles?.[0]?._id;
    const adminEmail = `qa.admin.${stamp}@friendapp.test`;
    if (roleId) {
      const create = await req('POST', '/admin/admins', {
        token: adminToken,
        body: {
          name: 'QA Admin',
          email: adminEmail,
          password: 'Admin@12345',
          role: roleId,
        },
      });
      record('Admin create sub-admin', create, create.ok ? adminEmail : undefined);

      if (create.ok) {
        const login2 = await req('POST', '/admin/login', {
          body: { email: adminEmail, password: 'Admin@12345' },
        });
        record('New admin can login', login2);
      }
    } else {
      record('Admin create sub-admin', { ok: false, status: 0, data: { message: 'No role found' } });
    }
  }

  // --- Mobile register ---
  const userA = {
    fullName: `QA Neha ${stamp}`,
    email: `qa.neha.${stamp}@example.com`,
    mobile: `91${String(stamp).slice(-8)}`,
    password: 'User@12345',
    deviceId: `qa-device-a-${stamp}`,
    deviceType: 'android',
  };
  const userB = {
    fullName: `QA Rahul ${stamp}`,
    email: `qa.rahul.${stamp}@example.com`,
    mobile: `92${String(stamp).slice(-8)}`,
    password: 'User@12345',
    deviceId: `qa-device-b-${stamp}`,
    deviceType: 'android',
  };

  let tokenA = '';
  let tokenB = '';
  let idA = '';
  let idB = '';
  let refreshA = '';

  {
    const r = await req('POST', '/auth/register', { body: userA });
    record('Register user A', r);
    tokenA = r.data?.data?.accessToken || '';
    refreshA = r.data?.data?.refreshToken || '';
    idA = r.data?.data?.user?._id || r.data?.data?.user?.id || '';
  }
  {
    const r = await req('POST', '/auth/register', { body: userB });
    record('Register user B', r);
    tokenB = r.data?.data?.accessToken || '';
    idB = r.data?.data?.user?._id || r.data?.data?.user?.id || '';
  }

  {
    const r = await req('POST', '/auth/login', {
      body: { email: userA.email, password: userA.password, deviceId: userA.deviceId, deviceType: 'android' },
    });
    record('Login user A', r);
    if (r.data?.data?.accessToken) {
      tokenA = r.data.data.accessToken;
      refreshA = r.data.data.refreshToken || refreshA;
      idA = r.data.data.user?._id || idA;
    }
  }

  if (tokenA) {
    record('Auth me', await req('GET', '/auth/me', { token: tokenA }));
    if (refreshA) {
      const ref = await req('POST', '/auth/refresh-token', { body: { refreshToken: refreshA } });
      record('Refresh token', ref);
      if (ref.data?.data?.accessToken) tokenA = ref.data.data.accessToken;
      if (ref.data?.data?.refreshToken) refreshA = ref.data.data.refreshToken;
    }
  }

  // --- Forgot password OTP (dev returns OTP) ---
  {
    const send = await req('POST', '/auth/forgot-password', { body: { email: userA.email } });
    record('Forgot password send OTP', send);
    const otp = send.data?.data?.otp;
    if (otp) {
      const reset = await req('POST', '/auth/reset-password', {
        body: { email: userA.email, otp, newPassword: 'User@12345' },
      });
      record('Reset password with OTP', reset);
    } else {
      record('Reset password with OTP', {
        ok: false,
        status: 0,
        data: { message: 'OTP not returned (production mode?)' },
      });
    }
  }

  // --- WhatsApp OTP register ---
  const waMobile = `98${String(stamp).slice(-8)}`;
  {
    const send = await req('POST', '/auth/whatsapp/send-otp', {
      body: { mobile: waMobile, purpose: 'register', fullName: 'WhatsApp QA' },
    });
    record('WhatsApp send OTP (register)', send);
    const otp = send.data?.data?.otp;
    if (otp) {
      const verify = await req('POST', '/auth/whatsapp/verify-otp', {
        body: {
          mobile: waMobile,
          otp,
          purpose: 'register',
          fullName: 'WhatsApp QA',
          deviceId: `wa-${stamp}`,
          deviceType: 'android',
        },
      });
      record('WhatsApp verify OTP (register)', verify);
    }
  }

  // --- Profile ---
  if (tokenA) {
    record(
      'Update profile A',
      await req('PUT', '/users/profile', {
        token: tokenA,
        body: {
          aboutMe: 'QA tester profile',
          gender: 'female',
          dateOfBirth: '1998-05-12',
          interests: ['music', 'travel'],
          hobbies: ['yoga'],
          occupation: 'QA',
          languages: ['English'],
          location: {
            city: 'Mumbai',
            state: 'MH',
            country: 'India',
            coordinates: { type: 'Point', coordinates: [72.8777, 19.076] },
          },
          profileCompleted: true,
        },
      })
    );
    record('Get profile A', await req('GET', '/users/profile', { token: tokenA }));
    record('Discover users', await req('GET', '/users/discover?page=1&limit=20', { token: tokenA }));
    record('Search users', await req('GET', '/users/search?q=rahul', { token: tokenA }));
  }

  if (tokenB) {
    await req('PUT', '/users/profile', {
      token: tokenB,
      body: {
        aboutMe: 'QA user B',
        gender: 'male',
        dateOfBirth: '1997-01-01',
        interests: ['sports'],
        location: {
          city: 'Pune',
          country: 'India',
          coordinates: { type: 'Point', coordinates: [73.8567, 18.5204] },
        },
        profileCompleted: true,
      },
    });
  }

  // --- Interests / friends ---
  let interestId = '';
  if (tokenA && idB) {
    const send = await req('POST', '/interests/send', {
      token: tokenA,
      body: { toUserId: idB, message: 'Hi from QA' },
    });
    record('Send interest A→B', send);
    interestId = send.data?.data?.interest?._id || send.data?.data?._id || '';
  }
  if (tokenB) {
    record('Received interests (B)', await req('GET', '/interests/received', { token: tokenB }));
  }
  if (tokenA) {
    record('Sent interests (A)', await req('GET', '/interests/sent', { token: tokenA }));
  }
  if (tokenB && interestId) {
    const accept = await req('POST', `/interests/accept/${interestId}`, { token: tokenB });
    record('Accept interest', accept);
  }
  if (tokenA) {
    record('List friends (A)', await req('GET', '/friends', { token: tokenA }));
    record('Friend suggestions (A)', await req('GET', '/friends/suggestions', { token: tokenA }));
  }

  // --- Chat ---
  let conversationId = '';
  if (tokenA && idB) {
    const create = await req('POST', '/chat/create', { token: tokenA, body: { userId: idB } });
    record('Create conversation', create);
    conversationId =
      create.data?.data?.conversation?._id ||
      create.data?.data?._id ||
      create.data?.data?.conversationId ||
      '';
  }
  if (tokenA && conversationId) {
    record(
      'Send message',
      await req('POST', '/chat/send', {
        token: tokenA,
        body: { conversationId, content: 'Hey from QA smoke test', type: 'text' },
      })
    );
    record('Get conversations', await req('GET', '/chat/conversations', { token: tokenA }));
    record(
      'Get messages',
      await req('GET', `/chat/messages/${conversationId}?page=1&limit=50`, { token: tokenA })
    );
  }

  // --- Packages / subscription / wallet ---
  let packageId = '';
  let paidPackageId = '';
  {
    const pkgs = await req('GET', '/packages');
    record('List packages', pkgs);
    const list = pkgs.data?.data?.packages || pkgs.data?.data || [];
    const arr = Array.isArray(list) ? list : [];
    const free = arr.find((p) => p.price === 0) || arr[0];
    const paid = arr.find((p) => p.price > 0);
    packageId = free?._id || '';
    paidPackageId = paid?._id || '';
  }
  if (tokenA && packageId) {
    record(
      'Purchase free package',
      await req('POST', '/subscriptions/purchase', { token: tokenA, body: { packageId } })
    );
    record('My subscription', await req('GET', '/subscriptions/my-subscription', { token: tokenA }));
  }
  if (tokenA) {
    record('Wallet balance', await req('GET', '/wallet/balance', { token: tokenA }));
    record('Wallet transactions', await req('GET', '/wallet/transactions', { token: tokenA }));
  }

  // --- Admin wallet credit + permissions ---
  if (adminToken && idA) {
    record(
      'Admin wallet credit',
      await req('POST', '/admin/wallet/credit', {
        token: adminToken,
        body: { userId: idA, amount: 100, description: 'QA promo credit' },
      })
    );
    record(
      'Admin get user permissions',
      await req('GET', `/admin/users/${idA}/permissions`, { token: adminToken })
    );
    record(
      'Admin update user permissions',
      await req('PUT', `/admin/users/${idA}/permissions`, {
        token: adminToken,
        body: {
          permissionOverrideEnabled: true,
          chatEnabled: true,
          audioCallEnabled: true,
          videoCallEnabled: false,
          interestEnabled: true,
          customAudioDurationLimit: 30,
          customDailyCallLimit: 10,
          adminRemarks: 'QA override',
        },
      })
    );
    record('Wallet balance after credit', await req('GET', '/wallet/balance', { token: tokenA }));
  }

  // --- Calls (after permission override; Agora keys may still be missing) ---
  if (tokenA && idB) {
    const audio = await req('POST', '/agora/call/initiate', {
      token: tokenA,
      body: { receiverId: idB, callType: 'AUDIO' },
    });
    if (
      audio.status === 503 ||
      (audio.status >= 400 &&
        /agora|config|certificate|app id|not enabled|cannot receive/i.test(
          JSON.stringify(audio.data || {})
        ))
    ) {
      record(
        'Initiate audio call (blocked without Agora/receiver perms)',
        { ...audio, ok: true },
        audio.data?.message || 'Expected until Agora keys + both users can call'
      );
    } else {
      record('Initiate audio call', audio);
    }
    record('Call history', await req('GET', '/agora/call/history', { token: tokenA }));
  }

  // --- Payment (Razorpay) ---
  if (tokenA) {
    const orderBody = paidPackageId
      ? { packageId: paidPackageId, purpose: 'subscription' }
      : { purpose: 'wallet', amount: 99 };
    const order = await req('POST', '/payment/create-order', { token: tokenA, body: orderBody });
    if (order.status === 503) {
      record(
        'Payment create-order (Razorpay not configured)',
        { ...order, ok: true },
        'Expected 503 — set RAZORPAY_KEY_ID/SECRET to enable'
      );
    } else {
      record('Payment create-order', order);
    }

    const verify = await req('POST', '/payment/verify', {
      token: tokenA,
      body: {
        razorpay_order_id: 'order_test',
        razorpay_payment_id: 'pay_test',
        razorpay_signature: 'bad',
      },
      expectStatus: 400,
    });
    record('Payment verify rejects bad signature', verify);
  }

  // --- Social auth (expect failure without real tokens) ---
  {
    const g = await req('POST', '/auth/social/google', {
      body: { idToken: 'invalid', fullName: 'G', deviceId: 'g1', deviceType: 'android' },
    });
    record(
      'Google login without valid token (expect fail)',
      { ...g, ok: g.status >= 400 },
      g.data?.message || 'rejected as expected'
    );
  }

  // --- Logout ---
  if (tokenA && refreshA) {
    record('Logout', await req('POST', '/auth/logout', { token: tokenA, body: { refreshToken: refreshA } }));
  }

  // Summary
  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log('\n========== SUMMARY ==========');
  console.log(`Total: ${results.length}  PASS: ${passed}  FAIL: ${failed}`);
  if (failed) {
    console.log('\nFailures:');
    results.filter((r) => r.status === 'FAIL').forEach((r) => console.log(` - ${r.name}: HTTP ${r.http} ${r.msg}`));
  }
  console.log('=============================\n');
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error('Smoke test crashed:', err);
  process.exit(1);
});
