// Automated end-to-end API verification for Nasir Jump Attendance System
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');

const PORT = 3099;
const BASE = `http://127.0.0.1:${PORT}`;

function makeDescriptor(seed, noise = 0) {
  const arr = [];
  for (let i = 0; i < 128; i++) {
    const val = Math.sin(seed * 13.37 + i * 0.71) * 0.25 + Math.cos(i * 1.13 + seed) * noise;
    arr.push(Number(val.toFixed(6)));
  }
  return arr;
}

async function req(urlPath, { method = 'GET', token = '', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, data: json };
}

async function waitForServer(timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await req('/api/health');
      if (r.status === 200) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Server failed to start within timeout');
}

async function run() {
  const serverProc = spawn(process.execPath, [path.join(__dirname, 'index.js')], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let createdWorkerId = null;

  try {
    await waitForServer();
    console.log('1. Health check passed');

    // Login
    const login = await req('/api/auth/login', {
      method: 'POST',
      body: { password: 'nasir1234' },
    });
    assert.equal(login.status, 200, 'Default admin login should succeed');
    const token = login.data.token;
    assert.ok(token, 'JWT token returned');
    console.log('2. Manager auth passed');

    // Read settings
    const settingsRes = await req('/api/settings', { token });
    assert.equal(settingsRes.status, 200);
    const { godownLat, godownLng } = settingsRes.data;
    console.log(`3. Loaded godown settings (${godownLat}, ${godownLng})`);

    // Create test worker & enroll 128-D face
    const workerFace = makeDescriptor(1);
    const createW = await req('/api/workers', {
      method: 'POST',
      token,
      body: {
        name: 'Test Worker Ali',
        workerCode: `TEST-${Date.now().toString().slice(-4)}`,
        role: 'Loader',
        phone: '0300-0000000',
        dailyWage: 1500,
      },
    });
    assert.equal(createW.status, 201);
    createdWorkerId = createW.data.id;

    const enroll = await req(`/api/workers/${createdWorkerId}/enroll-face`, {
      method: 'POST',
      token,
      body: { descriptors: [workerFace] },
    });
    assert.equal(enroll.status, 200);
    assert.equal(enroll.data.faceEnrolled, true);
    console.log('4. Worker creation & 128-D Face ID enrollment passed');

    // Anti-Cheat Test A: Outside GPS geofence (~550m north)
    const farAttempt = await req('/api/attendance/mark', {
      method: 'POST',
      body: {
        workerId: createdWorkerId,
        action: 'CHECK_IN',
        location: { lat: godownLat + 0.005, lng: godownLng, accuracy: 15 },
        descriptor: workerFace,
        liveness: { passed: true, challenge: 'blink' },
      },
    });
    assert.equal(farAttempt.status, 403);
    assert.equal(farAttempt.data.reasonCode, 'OUTSIDE_GEOFENCE');
    console.log(`5. Blocked outside geofence (${farAttempt.data.distanceMeters}m away)`);

    // Anti-Cheat Test B: Weak GPS accuracy
    const weakGps = await req('/api/attendance/mark', {
      method: 'POST',
      body: {
        workerId: createdWorkerId,
        action: 'CHECK_IN',
        location: { lat: godownLat, lng: godownLng, accuracy: 400 },
        descriptor: workerFace,
        liveness: { passed: true, challenge: 'blink' },
      },
    });
    assert.equal(weakGps.status, 403);
    assert.equal(weakGps.data.reasonCode, 'POOR_GPS_ACCURACY');
    console.log('6. Blocked weak GPS accuracy (±400m)');

    // Anti-Cheat Test C: Failed Liveness (photo spoof)
    const spoofAttempt = await req('/api/attendance/mark', {
      method: 'POST',
      body: {
        workerId: createdWorkerId,
        action: 'CHECK_IN',
        location: { lat: godownLat, lng: godownLng, accuracy: 12 },
        descriptor: workerFace,
        liveness: { passed: false },
      },
    });
    assert.equal(spoofAttempt.status, 403);
    assert.equal(spoofAttempt.data.reasonCode, 'LIVENESS_FAILED');
    console.log('7. Blocked failed liveness / photo spoof');

    // Anti-Cheat Test D: Proxy Face Mismatch (different person's face)
    const impostorFace = makeDescriptor(99);
    const proxyAttempt = await req('/api/attendance/mark', {
      method: 'POST',
      body: {
        workerId: createdWorkerId,
        action: 'CHECK_IN',
        location: { lat: godownLat, lng: godownLng, accuracy: 12 },
        descriptor: impostorFace,
        liveness: { passed: true, challenge: 'turn_head' },
      },
    });
    assert.equal(proxyAttempt.status, 403);
    assert.equal(proxyAttempt.data.reasonCode, 'FACE_MISMATCH');
    console.log(`8. Blocked proxy Face ID mismatch (distance ${proxyAttempt.data.faceDistance})`);

    // Valid Check-In (inside godown + matching face with slight real-world variance + liveness passed)
    const liveProbeFace = makeDescriptor(1, 0.015);
    const validIn = await req('/api/attendance/mark', {
      method: 'POST',
      body: {
        workerId: createdWorkerId,
        action: 'CHECK_IN',
        location: { lat: godownLat + 0.0001, lng: godownLng, accuracy: 10 },
        descriptor: liveProbeFace,
        liveness: { passed: true, challenge: 'blink' },
      },
    });
    assert.equal(validIn.status, 200);
    assert.equal(validIn.data.action, 'CHECK_IN');
    console.log(`9. Valid Check-In succeeded (${validIn.data.verification.distanceMeters}m, ${validIn.data.verification.faceConfidence}% face match)`);

    // Valid Auto-Identify Check-Out (no workerId passed — server identifies worker by Face ID!)
    const validOut = await req('/api/attendance/mark', {
      method: 'POST',
      body: {
        action: 'AUTO',
        location: { lat: godownLat, lng: godownLng + 0.0001, accuracy: 12 },
        descriptor: liveProbeFace,
        liveness: { passed: true, challenge: 'turn_head' },
      },
    });
    assert.equal(validOut.status, 200);
    assert.equal(validOut.data.action, 'CHECK_OUT');
    assert.equal(validOut.data.worker.id, createdWorkerId);
    console.log('10. Auto-identify Face ID Check-Out succeeded');

    // Reports, CSV, and Audit Logs
    const todayBoard = await req('/api/attendance/today', { token });
    assert.equal(todayBoard.status, 200);
    assert.ok(todayBoard.data.summary.blockedAttemptsToday >= 4, 'At least 4 blocked attempts logged');

    const csvRes = await req('/api/reports/export.csv', { token });
    assert.equal(csvRes.status, 200);
    assert.ok(String(csvRes.data).includes('Test Worker Ali'), 'CSV export contains test worker');
    console.log('11. Live board, cheat audit log, and CSV export passed');

    // Clean up test worker & test audit rows
    await req(`/api/workers/${createdWorkerId}`, { method: 'DELETE', token });
    const { db, ensureInit } = require('./db');
    await ensureInit();
    await db.run("DELETE FROM audit_logs WHERE worker_name = 'Test Worker Ali'");
    console.log('12. Cleaned up test records. ALL TESTS PASSED! ✅');
  } finally {
    serverProc.kill();
  }
}

run().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
