process.env.TURSO_DATABASE_URL = ':memory:';
delete process.env.TURSO_AUTH_TOKEN;

import './_ts_alias_loader.mjs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'next/server') {
      return nextResolve('next/server.js', context);
    }
    return nextResolve(specifier, context);
  },
});

const { CURRENT_SCHEMA_VERSION, ensureSchemaOnClient, turso } = await import('@/lib/turso_client');
const {
  isPoseSignificantlyDifferent,
  parseDbPlayerPose,
  sanitizePlayerPoseInput,
  serializePlayerPoseKey,
} = await import('@/lib/player_pose');
const { PATCH: patchUser } = await import('@/app/api/users/route');
const { GET: getWeights } = await import('@/app/api/weights/route');
const { POST: signInUser } = await import('@/app/api/auth/signin/route');

test('player_pose helpers sanitize coordinates, validate Onsen seats, and throttle insignificant updates', () => {
  assert.equal(sanitizePlayerPoseInput(null), null);
  assert.equal(sanitizePlayerPoseInput({ x: Number.NaN, z: 10 }), null);

  const dry = sanitizePlayerPoseInput({
    x: 240.129,
    z: -195.884,
    rotY: Math.PI * 3,
    onsenSeatId: 'invalid_seat_id',
    onsenTier: 'upper',
  });
  assert.deepEqual(dry, {
    x: 180,
    z: -180,
    rotY: 3.14,
    onsenSeatId: null,
    onsenTier: null,
  });

  const soaking = sanitizePlayerPoseInput({
    x: -33.456,
    z: -38.123,
    rotY: -1.234,
    onsenSeatId: 'upper_e',
    onsenTier: 'upper',
  });
  assert.deepEqual(soaking, {
    x: -33.46,
    z: -38.12,
    rotY: -1.23,
    onsenSeatId: 'upper_e',
    onsenTier: 'upper',
  });

  assert.equal(parseDbPlayerPose({ last_pos_x: null, last_pos_z: null }), null);
  assert.deepEqual(
    parseDbPlayerPose({
      last_pos_x: -33.46,
      last_pos_z: -38.12,
      last_rot_y: -1.23,
      last_onsen_seat_id: 'upper_e',
      last_onsen_tier: 'upper',
    }),
    soaking
  );

  // Small jitter below 0.25u / 0.25rad should NOT trigger a DB write
  assert.equal(
    isPoseSignificantlyDifferent(soaking, { ...soaking, x: soaking.x + 0.1, rotY: soaking.rotY + 0.1 }),
    false
  );
  // Meaningful move or Onsen seat/tier change MUST trigger a DB write
  assert.equal(
    isPoseSignificantlyDifferent(soaking, { ...soaking, x: soaking.x + 0.4 }),
    true
  );
  assert.equal(
    isPoseSignificantlyDifferent(soaking, { ...soaking, onsenSeatId: null, onsenTier: null }),
    true
  );
  assert.equal(serializePlayerPoseKey(soaking), '-33.46,-38.12,-1.23,upper_e,upper');
});

test('Schema v6 upgrades legacy v5 DB cleanly with position & Onsen columns and skips cold-start migrations', async () => {
  assert.ok(CURRENT_SCHEMA_VERSION >= 6);
  const mem = createClient({ url: ':memory:' });

  await mem.batch(
    [
      `CREATE TABLE schema_version (id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL, updated_at TEXT)`,
      `INSERT INTO schema_version (id, version, updated_at) VALUES (1, 5, '2026-12-01')`,
      `CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'competitor')`,
    ],
    'write'
  );

  const mig = await ensureSchemaOnClient(mem);
  assert.equal(mig.migrated, true);
  assert.equal(mig.fromVersion, 5);
  assert.equal(mig.toVersion, CURRENT_SCHEMA_VERSION);

  const colsRes = await mem.execute(`PRAGMA table_info(users)`);
  const cols = new Set(colsRes.rows.map((r) => String(r.name)));
  assert.equal(cols.has('last_pos_x'), true);
  assert.equal(cols.has('last_pos_z'), true);
  assert.equal(cols.has('last_rot_y'), true);
  assert.equal(cols.has('last_onsen_seat_id'), true);
  assert.equal(cols.has('last_onsen_tier'), true);

  const second = await ensureSchemaOnClient(mem);
  assert.equal(second.migrated, false);
  mem.close();
});

test('End-to-end DB pose & Onsen persistence across PATCH /api/users, GET /api/weights (all participants), and POST /api/auth/signin', async () => {
  await turso.batch(
    [
      {
        sql: `INSERT INTO users (name, start_weight, goal_weight, active_session_token) VALUES (?, ?, ?, ?)`,
        args: ['Mochi', 62, 55, 'tok-mochi-device-a-0001'],
      },
      {
        sql: `INSERT INTO users (name, start_weight, goal_weight, active_session_token) VALUES (?, ?, ?, ?)`,
        args: ['Taro', 72, 65, 'tok-taro-device-b-0002'],
      },
    ],
    'write'
  );

  // 1. Stale/kicked session token MUST be rejected (401) before modifying DB pose
  const badRes = await patchUser(
    new Request('http://localhost/api/users', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-session-token': 'tok-wrong-stale-device',
      },
      body: JSON.stringify({
        userId: 1,
        isSelf: true,
        positionOnly: true,
        x: 12.5,
        z: -8.25,
        rotY: 1.5,
      }),
    })
  );
  assert.equal(badRes.status, 401);

  // 2. Invalid coordinates return 400
  const invalidCoordRes = await patchUser(
    new Request('http://localhost/api/users', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-session-token': 'tok-mochi-device-a-0001',
      },
      body: JSON.stringify({
        userId: 1,
        isSelf: true,
        positionOnly: true,
        x: 'not-a-number',
        z: 0,
      }),
    })
  );
  assert.equal(invalidCoordRes.status, 400);

  // 3. Valid Onsen soaking save for Mochi (user 1) & dry island save for Taro (user 2)
  const saveMochiRes = await patchUser(
    new Request('http://localhost/api/users', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-session-token': 'tok-mochi-device-a-0001',
      },
      body: JSON.stringify({
        userId: 1,
        isSelf: true,
        positionOnly: true,
        x: -35.82,
        z: -40.91,
        rotY: 0.72,
        onsenSeatId: 'upper_e',
        onsenTier: 'upper',
      }),
    })
  );
  assert.equal(saveMochiRes.status, 200);
  const saveMochiBody = await saveMochiRes.json();
  assert.deepEqual(saveMochiBody.savedPose, {
    x: -35.82,
    z: -40.91,
    rotY: 0.72,
    onsenSeatId: 'upper_e',
    onsenTier: 'upper',
  });

  const saveTaroRes = await patchUser(
    new Request('http://localhost/api/users', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-session-token': 'tok-taro-device-b-0002',
      },
      body: JSON.stringify({
        userId: 2,
        isSelf: true,
        positionOnly: true,
        x: 42.15,
        z: 18.4,
        rotY: -0.5,
        onsenSeatId: null,
        onsenTier: null,
      }),
    })
  );
  assert.equal(saveTaroRes.status, 200);

  // 4. GET /api/weights from Taro's perspective sees BOTH Taro's dry pose AND offline Mochi's Onsen soaking pose!
  const weightsRes = await getWeights(
    new Request('http://localhost/api/weights?viewerId=2', {
      headers: { 'x-session-token': 'tok-taro-device-b-0002' },
    })
  );
  assert.equal(weightsRes.status, 200);
  const weightsEtag = weightsRes.headers.get('etag');
  const weightsBody = await weightsRes.json();
  const mochi = weightsBody.participants.find((p) => p.id === 1);
  const taro = weightsBody.participants.find((p) => p.id === 2);
  assert.deepEqual(mochi.savedPose, {
    x: -35.82,
    z: -40.91,
    rotY: 0.72,
    onsenSeatId: 'upper_e',
    onsenTier: 'upper',
  });
  assert.deepEqual(taro.savedPose, {
    x: 42.15,
    z: 18.4,
    rotY: -0.5,
    onsenSeatId: null,
    onsenTier: null,
  });

  // Conditional GET still returns 304 Not Modified when poses are unchanged
  const weights304 = await getWeights(
    new Request('http://localhost/api/weights?viewerId=2', {
      headers: {
        'x-session-token': 'tok-taro-device-b-0002',
        'if-none-match': weightsEtag,
      },
    })
  );
  assert.equal(weights304.status, 304);

  // 5. Mochi signs in from a DIFFERENT device / origin via POST /api/auth/signin -> gets exact Onsen savedPose!
  const signInRes = await signInUser(
    new Request('http://deployed.example.com/api/auth/signin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Mochi' }),
    })
  );
  assert.equal(signInRes.status, 200);
  const signInBody = await signInRes.json();
  assert.equal(signInBody.exists, true);
  assert.deepEqual(signInBody.user.savedPose, {
    x: -35.82,
    z: -40.91,
    rotY: 0.72,
    onsenSeatId: 'upper_e',
    onsenTier: 'upper',
  });
});
