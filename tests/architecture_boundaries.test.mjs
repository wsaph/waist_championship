import './_ts_alias_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcRoot = path.resolve(__dirname, '..', 'src');

function collectFilesRecursively(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursively(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

test('Architecture Rule 1: All files and folders inside src/ strictly follow lowercase snake_case naming', () => {
  const allFiles = collectFilesRecursively(srcRoot);
  assert.ok(allFiles.length >= 30, `Expected >= 30 modular files in src/, found ${allFiles.length}`);

  for (const fullPath of allFiles) {
    const rel = path.relative(srcRoot, fullPath).replace(/\\/g, '/');
    const segments = rel.split('/');
    for (const seg of segments) {
      const base = seg.replace(/\.(ts|tsx)$/, '');
      assert.match(
        base,
        /^[a-z0-9_]+$/,
        `Expected snake_case segment in src/${rel}, got "${seg}"`
      );
    }
  }
});

test('Architecture Rule 2: src/engine/** is 100% Pure TypeScript with ZERO React imports or Hooks', () => {
  const engineDir = path.join(srcRoot, 'engine');
  const engineFiles = collectFilesRecursively(engineDir);
  assert.ok(engineFiles.length >= 20);

  for (const fullPath of engineFiles) {
    const rel = path.relative(srcRoot, fullPath).replace(/\\/g, '/');
    const code = fs.readFileSync(fullPath, 'utf8');
    assert.ok(
      !/from\s+['"]react['"]/.test(code) && !/import\s+React\b/.test(code),
      `Forbidden React import found in pure engine module src/${rel}`
    );
    assert.ok(
      !/\b(useState|useEffect|useRef|useMemo|useCallback|useSyncExternalStore)\s*\(/.test(code),
      `Forbidden React Hook call found in pure engine module src/${rel}`
    );
  }
});

test('Engine Core & Scene: GameLoop, InputManager, and SceneManager enforce 60 FPS bounds and devicePixelRatio <= 2', async () => {
  const { GameLoop } = await import('@/engine/core/game_loop');
  const { InputManager } = await import('@/engine/core/input_manager');
  const { clampDevicePixelRatio, disposeObject3D } = await import('@/engine/scene/scene_manager');

  assert.equal(clampDevicePixelRatio(3.5, 2), 2);
  assert.equal(clampDevicePixelRatio(1.5, 2), 1.5);

  let lastDt = 0;
  let frames = 0;
  let paused = false;
  const loop = new GameLoop({
    maxDeltaSec: 0.05,
    shouldPause: () => paused,
    onFrame: (dt) => {
      lastDt = dt;
      frames++;
    },
  });
  loop.stepManual(0.25); // Huge tab-switch spike clamped to 0.05s
  assert.equal(lastDt, 0.05);
  assert.equal(frames, 1);
  paused = true;
  loop.stepManual(0.016);
  assert.equal(frames, 1);
  loop.dispose();

  const input = new InputManager();
  input.setVirtualJoystick(0.6, -0.8);
  const axes = input.getCombinedMoveAxes();
  assert.ok(Math.abs(axes.right - 0.6) < 1e-6);
  assert.ok(Math.abs(axes.forward - 0.8) < 1e-6);

  let sprintEvents = 0;
  const unsub = input.onAction((act, pressed, fresh) => {
    if (act === 'sprint' && pressed && fresh) sprintEvents++;
  });
  input.setActionButton('sprint', true);
  input.setActionButton('sprint', true);
  assert.equal(sprintEvents, 1);
  assert.equal(input.isActionHeld('sprint'), true);
  assert.equal(input.consumeFreshAction('sprint'), true);
  assert.equal(input.consumeFreshAction('sprint'), false);
  unsub();
  input.dispose();

  const group = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ color: 0xff0000 })
  );
  group.add(mesh);
  disposeObject3D(group);
});

test('Network & Store: IslandEntityInterpolator smooths remote movement and GameUiStore emits only on discrete UI changes', async () => {
  const { IslandEntityInterpolator } = await import('@/network/state_interpolator');
  const { GameUiStore } = await import('@/store/game_ui_store');

  const interp = new IslandEntityInterpolator(100);
  interp.recordMove({ userId: 7, x: 0, y: 0, z: 0, rotY: 0, isWalking: true }, 1000);
  interp.recordMove({ userId: 7, x: 4, y: 0, z: 0, vx: 6, vz: 0, rotY: 0, isWalking: true }, 1100);
  const pose = interp.samplePose(7, 0, 0, 0, 0, 1150, 1 / 60);
  assert.ok(pose);
  assert.ok(pose.x > 0 && pose.x < 4);
  assert.equal(pose.isWalking, true);

  const store = new GameUiStore();
  let notifications = 0;
  const unsub = store.subscribe(() => {
    notifications++;
  });
  store.setProximityIfChanged({ nearOcean: false }); // unchanged -> 0 notifications
  assert.equal(notifications, 0);
  store.setProximityIfChanged({ nearOcean: true }); // crossed threshold -> 1 notification
  assert.equal(notifications, 1);
  store.setProximityIfChanged({ nearOcean: true }); // still true -> 1 notification
  assert.equal(notifications, 1);
  unsub();
});
