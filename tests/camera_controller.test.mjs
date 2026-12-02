import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function resolveTsFileCandidate(absBase) {
  const candidates = [
    absBase,
    `${absBase}.ts`,
    `${absBase}.tsx`,
    `${absBase}.js`,
    path.join(absBase, 'index.ts'),
    path.join(absBase, 'index.tsx'),
    path.join(absBase, 'index.js'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) {
      return pathToFileURL(c).href;
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    const parentUrl = context.parentURL || '';
    const isWorkspaceParent =
      parentUrl.startsWith('file:') && !parentUrl.includes('/node_modules/');
    if (isWorkspaceParent && specifier.startsWith('@/')) {
      const sub = specifier.slice(2);
      const mapped = (sub.startsWith('engine/') || sub.startsWith('network/') || sub.startsWith('store/') || sub.startsWith('types/')) ? path.join(repoRoot, 'src', sub) : path.join(repoRoot, sub);
      const target = resolveTsFileCandidate(mapped);
      if (target) return nextResolve(target, context);
    }
    if (isWorkspaceParent && (specifier.startsWith('./') || specifier.startsWith('../'))) {
      const parentDir = path.dirname(fileURLToPath(parentUrl));
      const target = resolveTsFileCandidate(path.resolve(parentDir, specifier));
      if (target) return nextResolve(target, context);
    }
    return nextResolve(specifier, context);
  },
});

const { CameraController, CAMERA_STYLE_PRESETS } = await import('../src/engine/scene/camera_controller.ts');

function stepFrames(ctrl, count = 60, dt = 1 / 60) {
  for (let i = 0; i < count; i++) {
    ctrl.update(dt);
  }
}

test('CameraController enforces Pitch (-10°..+75°), Zoom (2.5..14.0), and Dragon Nest / Dekaron presets', () => {
  const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 300);
  const player = new THREE.Group();
  player.position.set(10, 0, -5);
  player.updateMatrixWorld(true);

  const ctrl = new CameraController(cam, null, {
    initialMode: 'follow',
    initialPreset: 'dekaron',
    initialYawRad: 0,
    initialPitchDeg: 15,
  });
  ctrl.setTarget(player, { immediate: true });

  // Clamp pitch at +75° and -10°
  ctrl.setAngles(0, THREE.MathUtils.degToRad(120), true);
  assert.ok(Math.abs(ctrl.getAngles().pitch - THREE.MathUtils.degToRad(75)) < 1e-5);

  ctrl.setAngles(0, THREE.MathUtils.degToRad(-45), true);
  assert.ok(Math.abs(ctrl.getAngles().pitch - THREE.MathUtils.degToRad(-10)) < 1e-5);

  // Clamp distance between 2.5 and 14.0
  ctrl.setDistance(0.4, true);
  assert.equal(ctrl.getDistance(), 2.5);
  ctrl.setDistance(42, true);
  assert.equal(ctrl.getDistance(), 14.0);

  // Centered wide preset (shoulderOffsetX = 0, FOV = 50)
  ctrl.applyPreset('wide_center');
  ctrl.setAngles(0, THREE.MathUtils.degToRad(15), true);
  stepFrames(ctrl, 90);
  assert.equal(ctrl.getShoulderOffset(), 0);
  assert.ok(Math.abs(cam.position.x - 10) < 0.02, `Expected centered X ~10, got ${cam.position.x}`);
  assert.ok(Math.abs(cam.fov - 50) < 0.25);

  // Over-the-Shoulder preset (shoulderOffsetX = 0.6, FOV = 55)
  ctrl.applyPreset('over_shoulder');
  stepFrames(ctrl, 90);
  assert.equal(ctrl.getShoulderOffset(), CAMERA_STYLE_PRESETS.over_shoulder.shoulderOffsetX);
  assert.ok(
    Math.abs(cam.position.x - 10.6) < 0.05,
    `Expected right-shoulder X ~10.6, got ${cam.position.x}`
  );
  assert.ok(Math.abs(cam.fov - 55) < 0.25);
});

test('CameraController ignores THREE.Sprite, THREE.Points, and translucent FX inside collider groups without throwing', () => {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 300);
  const player = new THREE.Group();
  player.position.set(0, 0, 0);
  scene.add(player);

  // Decor group containing Sprites, Points, and translucent glow halo right between player and camera
  const decorGroup = new THREE.Group();
  const lampSprite = new THREE.Sprite(new THREE.SpriteMaterial({ opacity: 0.9 }));
  lampSprite.position.set(0, 1.4, 2.5);
  lampSprite.scale.set(5, 5, 1);

  const snowPoints = new THREE.Points(
    new THREE.BufferGeometry().setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, 1.4, 2.0], 3)
    ),
    new THREE.PointsMaterial({ size: 0.5 })
  );

  const haloMesh = new THREE.Mesh(
    new THREE.BoxGeometry(6, 6, 0.2),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.35 })
  );
  haloMesh.position.set(0, 1.4, 3.0);

  decorGroup.add(lampSprite, snowPoints, haloMesh);
  scene.add(decorGroup);
  scene.updateMatrixWorld(true);

  const ctrl = new CameraController(cam, null, {
    initialMode: 'follow',
    shoulderOffsetX: 0,
    initialYawRad: 0,
    initialPitchDeg: 0,
    initialDistance: 7.5,
    colliders: [decorGroup],
  });
  ctrl.setTarget(player, { immediate: true });

  // Must NOT throw on THREE.Sprite and must NOT pull camera inward against FX sprites/halos!
  assert.doesNotThrow(() => stepFrames(ctrl, 60));
  assert.ok(
    cam.position.z > 7.2,
    `Camera must ignore Sprites/Points/translucent FX and stay at ~7.5, got z=${cam.position.z}`
  );

  // Move player as if walking with WASD and verify camera follows smoothly every frame
  player.position.set(12, 0.2, -8);
  stepFrames(ctrl, 90);
  assert.ok(Math.abs(cam.position.x - 12) < 0.1, `Expected camera X ~12, got ${cam.position.x}`);
  assert.ok(Math.abs(cam.position.z - (-8 + 7.5)) < 0.2, `Expected camera Z ~-0.5, got ${cam.position.z}`);
});

test('CameraController Raycaster collision pulls camera in front of obstacles and recovers smoothly', () => {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 300);
  const player = new THREE.Group();
  player.position.set(0, 0, 0);
  scene.add(player);

  // Wall placed at z = +4.0 between player (z = 0) and camera (desired z ~ +8.0 at yaw = 0, pitch = 0)
  const wall = new THREE.Mesh(
    new THREE.BoxGeometry(12, 12, 0.4),
    new THREE.MeshBasicMaterial()
  );
  wall.position.set(0, 2, 4.0);
  scene.add(wall);
  scene.updateMatrixWorld(true);

  const ctrl = new CameraController(cam, null, {
    initialMode: 'follow',
    shoulderOffsetX: 0,
    initialYawRad: 0,
    initialPitchDeg: 0,
    initialDistance: 8.5,
    colliders: [wall],
  });
  ctrl.setTarget(player, { immediate: true });

  stepFrames(ctrl, 60);
  assert.ok(
    cam.position.z < 3.85,
    `Camera should pull in before wall at z=4.0, got z=${cam.position.z}`
  );

  // Hide wall -> camera smoothly eases back out toward 8.5
  wall.visible = false;
  stepFrames(ctrl, 90);
  assert.ok(
    cam.position.z > 8.0,
    `Camera should recover behind character after obstacle clears, got z=${cam.position.z}`
  );
});

test('CameraController transitions smoothly across closeup (FOV 35°), overview, and triggerActionZoom', () => {
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 300);
  const player = new THREE.Group();
  player.position.set(0, 0, 0);
  // Character faces +X when rotation.y === 0
  player.rotation.y = 0;
  player.updateMatrixWorld(true);

  const ctrl = new CameraController(cam, null, {
    initialMode: 'follow',
    overviewPosition: new THREE.Vector3(0, 60, 65),
    overviewLookAt: new THREE.Vector3(0, 1.2, 0),
    overviewFov: 38,
  });
  ctrl.setTarget(player, { immediate: true });
  stepFrames(ctrl, 45);

  // Switch to Close-up -> FOV 35° & positioned in front (+X) of character
  ctrl.setMode('closeup', player);
  stepFrames(ctrl, 90);
  assert.equal(ctrl.getMode(), 'closeup');
  assert.ok(Math.abs(cam.fov - 35) < 0.3, `Expected closeup FOV ~35, got ${cam.fov}`);
  assert.ok(cam.position.x > 2.0, `Expected camera in front (+X) of character, got x=${cam.position.x}`);

  // Trigger Action Zoom + Shake
  ctrl.setMode('follow', player);
  stepFrames(ctrl, 60);
  const baseFov = cam.fov;
  ctrl.triggerActionZoom(1.5, 400);
  stepFrames(ctrl, 8); // ~133ms into 400ms impulse
  assert.ok(cam.fov > baseFov + 1.5, `Expected FOV boost during action zoom, got ${cam.fov} vs ${baseFov}`);

  // Settle back after duration expires
  stepFrames(ctrl, 90);
  assert.ok(Math.abs(cam.fov - baseFov) < 0.35);

  // Switch to Overview
  ctrl.setMode('overview');
  stepFrames(ctrl, 120);
  assert.equal(ctrl.getMode(), 'overview');
  assert.ok(Math.abs(cam.position.y - 60) < 0.5);
  assert.ok(Math.abs(cam.fov - 38) < 0.3);
});

test('CameraController blocks contextmenu and ignores touches inside Virtual Joystick safe zone', () => {
  const listeners = new Map();
  const mockCanvas = {
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    removeEventListener(type) {
      listeners.delete(type);
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 1000, height: 600 };
    },
  };

  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 300);
  const player = new THREE.Group();
  player.updateMatrixWorld(true);

  const ctrl = new CameraController(cam, mockCanvas, {
    initialMode: 'follow',
    initialYawRad: 0,
  });
  ctrl.setTarget(player, { immediate: true });

  // 1) contextmenu preventDefault
  let prevented = false;
  listeners.get('contextmenu')({
    preventDefault() {
      prevented = true;
    },
  });
  assert.equal(prevented, true);

  // 2) Touch inside bottom-left Joystick zone (x = 120 / 1000 = 0.12, y = 500 / 600 = 0.83) is ignored
  const yawBefore = ctrl.getAngles().yaw;
  const joyTouch = { identifier: 1, clientX: 120, clientY: 500, target: null };
  listeners.get('touchstart')({ changedTouches: [joyTouch], touches: [joyTouch] });
  const joyTouchMoved = { identifier: 1, clientX: 220, clientY: 480, target: null };
  listeners.get('touchmove')({
    touches: [joyTouchMoved],
    preventDefault() {},
  });
  stepFrames(ctrl, 20);
  assert.equal(ctrl.getAngles().yaw, yawBefore);

  // 3) Simultaneously dragging with right thumb on open right side (x = 750, y = 300) DOES rotate camera!
  const camTouchStart = { identifier: 2, clientX: 750, clientY: 300, target: null };
  listeners.get('touchstart')({
    changedTouches: [camTouchStart],
    touches: [joyTouchMoved, camTouchStart],
  });
  const camTouchMoved = { identifier: 2, clientX: 830, clientY: 310, target: null };
  listeners.get('touchmove')({
    touches: [joyTouchMoved, camTouchMoved],
    preventDefault() {},
  });
  stepFrames(ctrl, 30);
  assert.notEqual(ctrl.getAngles().yaw, yawBefore);

  ctrl.dispose();
  assert.equal(listeners.size, 0);
});

test('CameraController Town Walk Mode preset & options: Distance 14.5 (13..16), Pitch 34° (32°..36°), FOV 39° (38°..40°), maxDistance 22.0', () => {
  const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 300);
  const player = new THREE.Group();
  player.position.set(0, 0, 0);
  player.updateMatrixWorld(true);

  const ctrl = new CameraController(cam, null, {
    initialMode: 'follow',
    initialPreset: 'standard',
    minDistance: 4.0,
    maxDistance: 22.0,
    initialDistance: 14.5,
    initialPitchDeg: 34,
    followFov: 39,
    targetOffsetY: 1.65,
    shoulderOffsetX: 0,
    overviewPosition: new THREE.Vector3(0, 46, 68),
    overviewLookAt: new THREE.Vector3(0, 1.5, 0),
    overviewFov: 38,
  });
  ctrl.setTarget(player, { immediate: true });
  stepFrames(ctrl, 120);

  assert.equal(CAMERA_STYLE_PRESETS.standard.defaultDistance, 14.5);
  assert.equal(CAMERA_STYLE_PRESETS.standard.defaultPitchDeg, 34);
  assert.equal(CAMERA_STYLE_PRESETS.standard.followFov, 39);
  assert.equal(CAMERA_STYLE_PRESETS.standard.shoulderOffsetX, 0);
  assert.ok(Math.abs(ctrl.getDistance() - 14.5) < 0.05, `Expected Town Walk distance ~14.5, got ${ctrl.getDistance()}`);
  assert.ok(
    Math.abs(ctrl.getAngles().pitch - THREE.MathUtils.degToRad(34)) < 1e-4,
    `Expected Town Walk pitch 34°, got ${THREE.MathUtils.radToDeg(ctrl.getAngles().pitch)}`
  );
  assert.ok(Math.abs(cam.fov - 39) < 0.25, `Expected Town Walk FOV ~39°, got ${cam.fov}`);
  assert.ok(Math.abs(cam.position.x) < 0.05, `Expected centered X ~0 in Town Walk mode, got ${cam.position.x}`);

  // Zoom clamp honors Hero Town maxDistance = 22.0
  ctrl.setDistance(30, true);
  assert.equal(ctrl.getDistance(), 22.0);

  // Overview mode stays dead-straight along X = 0 (azimuth = 0) at (0, 46, 68)
  ctrl.setMode('overview');
  stepFrames(ctrl, 120);
  assert.ok(Math.abs(cam.position.x) < 0.05, `Overview camera X must stay centered at 0, got ${cam.position.x}`);
  assert.ok(Math.abs(cam.position.y - 46) < 0.5, `Overview camera Y should ease to 46, got ${cam.position.y}`);
  assert.ok(Math.abs(cam.position.z - 68) < 0.5, `Overview camera Z should ease to 68, got ${cam.position.z}`);

  ctrl.dispose();
});

test('CameraController Street Walk preset (FOV 48°, dist 11.5, pitch 24°, offset +0.4), Smart Auto-Align Yaw, and ignoreCameraCollision', () => {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 300);
  const player = new THREE.Group();
  player.position.set(0, 0, 0);
  scene.add(player);

  // Decorative pole marked with ignoreCameraCollision = true right between player and camera
  const poleGroup = new THREE.Group();
  poleGroup.userData.ignoreCameraCollision = true;
  const poleMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2, 6, 0.4),
    new THREE.MeshBasicMaterial()
  );
  poleMesh.position.set(0, 3.0, 5.0);
  poleGroup.add(poleMesh);
  scene.add(poleGroup);
  scene.updateMatrixWorld(true);

  const listeners = new Map();
  const mockCanvas = {
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    removeEventListener(type) {
      listeners.delete(type);
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 1280, height: 720 };
    },
  };

  const ctrl = new CameraController(cam, mockCanvas, {
    initialMode: 'follow',
    initialPreset: 'street_walk',
    initialYawRad: 0,
    minDistance: 2.8,
    maxDistance: 22.0,
    autoAlignYaw: true,
    autoAlignSpeed: 2.2,
    autoAlignPauseSec: 2.0,
    colliders: [poleGroup],
  });
  ctrl.setTarget(player, { immediate: true });
  stepFrames(ctrl, 90);

  assert.equal(CAMERA_STYLE_PRESETS.street_walk.followFov, 48);
  assert.equal(CAMERA_STYLE_PRESETS.street_walk.defaultDistance, 11.5);
  assert.equal(CAMERA_STYLE_PRESETS.street_walk.defaultPitchDeg, 24);
  assert.equal(CAMERA_STYLE_PRESETS.street_walk.shoulderOffsetX, 0.4);
  assert.equal(CAMERA_STYLE_PRESETS.street_walk.targetOffsetY, 1.55);
  assert.ok(Math.abs(cam.fov - 48) < 0.25, `Expected Street Walk FOV ~48, got ${cam.fov}`);
  assert.ok(Math.abs(ctrl.getDistance() - 11.5) < 0.05, `Expected Street Walk distance ~11.5, got ${ctrl.getDistance()}`);
  assert.ok(
    Math.abs(ctrl.getAngles().pitch - THREE.MathUtils.degToRad(24)) < 1e-4,
    `Expected Street Walk pitch 24°, got ${THREE.MathUtils.radToDeg(ctrl.getAngles().pitch)}`
  );
  assert.equal(ctrl.isStreetLevelView(), true);
  // Ignored pole must NOT pull camera inward
  assert.ok(cam.position.z > 9.8, `Ignored collider must not pull camera in, got z=${cam.position.z}`);

  // 1) Walking toward the camera (+Z when camera sits at +Z looking -Z) must NOT auto-flip 180° (fashion inspection!)
  const yawStart = ctrl.getAngles().yaw;
  for (let i = 0; i < 45; i++) {
    ctrl.notifyTargetMoving(0, 1, 1 / 60);
    ctrl.update(1 / 60);
  }
  assert.ok(
    Math.abs(ctrl.getAngles().yaw - yawStart) < 1e-3,
    `Walking toward camera should not auto-align yaw, moved from ${yawStart} to ${ctrl.getAngles().yaw}`
  );

  // 2) Walking sideways (+X) gently aligns camera yaw behind movement (-PI/2)
  for (let i = 0; i < 60; i++) {
    ctrl.notifyTargetMoving(1, 0, 1 / 60);
    ctrl.update(1 / 60);
  }
  assert.ok(
    ctrl.getAngles().yaw < -0.5,
    `Walking +X should gently steer yaw toward -PI/2, got ${ctrl.getAngles().yaw}`
  );

  // 3) Manual touch orbit pauses auto-align during cooldown
  const touchStart = { identifier: 7, clientX: 800, clientY: 360, target: null };
  listeners.get('touchstart')({ changedTouches: [touchStart], touches: [touchStart] });
  const touchMove = { identifier: 7, clientX: 720, clientY: 360, target: null };
  listeners.get('touchmove')({ touches: [touchMove], preventDefault() {} });
  listeners.get('touchend')({ changedTouches: [touchMove], touches: [] });
  stepFrames(ctrl, 30);
  const yawAfterManual = ctrl.getAngles().yaw;
  // Notify movement immediately during 2.0s cooldown -> yaw stays held at manual angle
  for (let i = 0; i < 20; i++) {
    ctrl.notifyTargetMoving(0, -1, 1 / 60);
    ctrl.update(1 / 60);
  }
  assert.ok(
    Math.abs(ctrl.getAngles().yaw - yawAfterManual) < 0.05,
    `Manual orbit cooldown must pause auto-align, drifted from ${yawAfterManual} to ${ctrl.getAngles().yaw}`
  );

  // Tilting up above 26° disables street-level tag flag
  ctrl.setAngles(0, THREE.MathUtils.degToRad(34), true);
  assert.equal(ctrl.isStreetLevelView(), false);

  ctrl.dispose();
});
