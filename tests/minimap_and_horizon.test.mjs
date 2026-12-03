import './_ts_alias_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const {
  computeMinimapTransform,
  minimapPointToWorld,
  renderIslandMinimap,
  worldToMinimapPoint,
} = await import('../src/engine/scene/minimap_renderer.ts');
const { buildDistantMountainRing } = await import(
  '../src/engine/entities/horizon_mountains_entity.ts'
);
const {
  IslandLightingController,
  disposeObject3D,
  resolveIslandLightingTarget,
} = await import('../src/engine/scene/scene_manager.ts');

function createMockCanvas2dContext() {
  let drawOps = 0;
  const drawnTexts = [];
  const grad = { addColorStop() {} };
  return {
    get drawOps() {
      return drawOps;
    },
    drawnTexts,
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    clearRect() { drawOps++; },
    fillRect() { drawOps++; },
    strokeRect() { drawOps++; },
    beginPath() { drawOps++; },
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() { drawOps++; },
    fill() { drawOps++; },
    stroke() { drawOps++; },
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    fillText(txt) {
      drawOps++;
      drawnTexts.push(String(txt ?? ''));
    },
    measureText(txt) { return { width: String(txt || '').length * 6 }; },
    createLinearGradient() { return grad; },
  };
}

test('Minimap projection: worldToMinimapPoint and minimapPointToWorld round-trip accurately & clamp out-of-bounds clicks', () => {
  const bounds = { minX: -82, maxX: 82, minZ: -56, maxZ: 56, cornerRadius: 24 };
  const tf = computeMinimapTransform(bounds, 192, 136, 10);
  assert.ok(tf.scale > 0);
  assert.ok(tf.mapW <= 172 + 1e-6 && tf.mapH <= 116 + 1e-6);

  // Center (0, 0) maps to exact canvas center (96, 68)
  const centerPx = worldToMinimapPoint(0, 0, bounds, 192, 136, 10);
  assert.ok(Math.abs(centerPx.x - 96) < 1e-6);
  assert.ok(Math.abs(centerPx.y - 68) < 1e-6);

  // Round-trip interior point (-33, -37.5) Onsen
  const onsenPx = worldToMinimapPoint(-33, -37.5, bounds, 192, 136, 10);
  const backWorld = minimapPointToWorld(onsenPx.x, onsenPx.y, bounds, 192, 136, 10, 2.6);
  assert.ok(Math.abs(backWorld.x - -33) < 1e-5, `Expected x=-33, got ${backWorld.x}`);
  assert.ok(Math.abs(backWorld.z - -37.5) < 1e-5, `Expected z=-37.5, got ${backWorld.z}`);

  // Clicking ocean border outside island clamps strictly inside walkable inset
  const clamped = minimapPointToWorld(-50, 999, bounds, 192, 136, 10, 2.6);
  assert.equal(clamped.x, -82 + 2.6);
  assert.equal(clamped.z, 56 - 2.6);
});

test('renderIslandMinimap renders compact and expanded labeled map cleanly in headless Node', () => {
  const sampleData = {
    bounds: { minX: -82, maxX: 82, minZ: -56, maxZ: 56, cornerRadius: 24 },
    trackRect: { minX: -24, maxX: 24, minZ: -8.5, maxZ: 8.5 },
    cameraYawRad: 0.4,
    players: [
      { id: 1, x: 0, z: 12, rotY: 0.5, colorHex: '#facc15', isMe: true, isOnline: true, isWalking: true, name: 'Me', emoji: '🐰' },
      { id: 2, x: -20, z: -25, rotY: 1.2, colorHex: '#38bdf8', isMe: false, isOnline: true, isWalking: true, name: 'มีนา', emoji: '🦊' },
      { id: 3, x: 24, z: 18, rotY: 0, colorHex: '#a855f7', isMe: false, isOnline: true, isWalking: false, name: 'ไคโตะ', emoji: '🐻' },
      { id: 4, x: -45, z: 22, rotY: 0, colorHex: '#94a3b8', isMe: false, isOnline: false, isWalking: false, name: 'ออฟไลน์', emoji: '🐼' },
    ],
    houses: [
      { userId: 1, plotIndex: 0, x: -2, z: -38, isOwned: true, isMine: true, tier: 2, ownerName: 'Me' },
      { userId: 2, plotIndex: 1, x: 12, z: -38, isOwned: true, isMine: false, tier: 1, ownerName: 'Peace' },
      { userId: 0, plotIndex: 2, x: 26, z: -38, isOwned: false, isMine: false, tier: 1 },
    ],
    landmarks: [
      { id: 'onsen', x: -33, z: -37.5, color: '#38bdf8', icon: '♨️', label: 'ออนเซ็น', kind: 'landmark' },
      { id: 'volleyball', x: 50, z: -15.5, color: '#22c55e', icon: '🏐', label: 'วอลเลย์บอล', kind: 'sport', isLive: true },
    ],
    walkTarget: { x: 12, z: -30 },
    elapsedSec: 2.35,
  };

  const compactCtx = createMockCanvas2dContext();
  assert.doesNotThrow(() =>
    renderIslandMinimap(compactCtx, 192, 136, sampleData, { showLabels: false })
  );
  assert.ok(compactCtx.drawOps > 25);
  assert.ok(
    compactCtx.drawnTexts.some((t) => t.includes('มีนา')),
    'Compact minimap should show name pill for actively walking friend'
  );
  assert.ok(
    !compactCtx.drawnTexts.some((t) => t.includes('ออฟไลน์')),
    'Compact minimap should keep offline friends clean without name clutter'
  );

  const expandedCtx = createMockCanvas2dContext();
  assert.doesNotThrow(() =>
    renderIslandMinimap(expandedCtx, 520, 368, sampleData, { showLabels: true })
  );
  assert.ok(expandedCtx.drawOps > compactCtx.drawOps);
  assert.ok(expandedCtx.drawnTexts.some((t) => t.includes('🦊')));
  assert.ok(expandedCtx.drawnTexts.some((t) => t.includes('🚶 มีนา')));
  assert.ok(expandedCtx.drawnTexts.some((t) => t.includes('ไคโตะ')));
  assert.ok(expandedCtx.drawnTexts.some((t) => t.includes('ออฟไลน์')));
});

test('Distant Hokkaido Mountain Ring uses exactly 2 draw-call meshes, disables outlines/collisions, stays inside ocean span, and disposes cleanly', () => {
  const ring = buildDistantMountainRing({
    islandCenterX: 0,
    islandCenterZ: 0,
    islandW: 164,
    islandD: 112,
  });

  // Strictly 2 draw-call meshes inside the group
  const meshes = [];
  ring.group.traverse((obj) => {
    if (obj.isMesh) meshes.push(obj);
  });
  assert.equal(meshes.length, 2);
  assert.equal(ring.group.userData.ignoreCameraCollision, true);

  for (const m of meshes) {
    assert.equal(m.castShadow, false);
    assert.equal(m.receiveShadow, false);
    assert.equal(m.userData.ignoreCameraCollision, true);
    assert.equal(m.material.userData?.outlineParameters?.visible, false);
    assert.equal(m.material.fog, true);
    assert.equal(m.material.vertexColors, true);
  }

  // Geometry sits outside island (> 165u) and comfortably inside 680x680 ocean (±340u)
  assert.ok(ring.innerRadiusX >= 205 && ring.innerRadiusX <= 260);
  assert.ok(ring.outerRadiusX + 28 < 340, 'Outer mountain ring must stay inside 680x680 ocean plane');

  // Verify NW Mt. Yotei peak is dramatically taller than South coastal channels
  const posAttr = ring.innerMesh.geometry.getAttribute('position');
  let maxNorthWestY = 0;
  let maxDueSouthY = 0;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    if (x < -40 && z < -40 && y > maxNorthWestY) maxNorthWestY = y;
    if (Math.abs(x) < 60 && z > 120 && y > maxDueSouthY) maxDueSouthY = y;
  }
  assert.ok(maxNorthWestY >= 45, `Expected iconic NW Mt. Yotei peak >= 45u, got ${maxNorthWestY}`);
  assert.ok(maxNorthWestY > maxDueSouthY * 1.8, 'NW alpine peak should tower above airy South sea horizon');

  disposeObject3D(ring.group);
});

test('IslandLightingController syncs distant mountain tints across day/golden/cozy_night and smoothly applies street-level fogDensityMultiplier', () => {
  const scene = new THREE.Scene();
  const fog = new THREE.FogExp2('#dff1ff', 0.003);
  scene.fog = fog;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x8dbbe8, 1);
  const dir = new THREE.DirectionalLight(0xfff3db, 1.4);
  const rim = new THREE.DirectionalLight(0x9ec5f0, 0.4);
  const ring = buildDistantMountainRing();
  const mountainMaterials = { inner: ring.innerMaterial, outer: ring.outerMaterial };

  const ctrl = new IslandLightingController({
    scene,
    hemiLight: hemi,
    dirLight: dir,
    rimLight: rim,
    initialTarget: resolveIslandLightingTarget({ overrideMode: 'day' }),
  });

  // Street-level fog multiplier (1.22x) smoothly ramps fog density above base 0.003
  for (let i = 0; i < 60; i++) {
    ctrl.update(1 / 30, i / 30, { mountainMaterials, fogDensityMultiplier: 1.22 });
  }
  assert.ok(
    Math.abs(fog.density - 0.003 * 1.22) < 0.0001,
    `Expected street-level fog ~0.00366, got ${fog.density}`
  );
  const dayMountainHex = ring.innerMaterial.color.getHexString();

  // Transition to golden hour -> alpenglow warm mountain tint
  ctrl.setTarget(resolveIslandLightingTarget({ overrideMode: 'golden' }), { immediate: true });
  ctrl.update(0.1, 2.0, { mountainMaterials, fogDensityMultiplier: 1.0 });
  const goldenMountainHex = ring.innerMaterial.color.getHexString();
  assert.notEqual(goldenMountainHex, dayMountainHex);
  assert.ok(ring.innerMaterial.color.r > ring.innerMaterial.color.b, 'Golden alpenglow should be warmer (r > b)');

  // Transition to cozy night -> cool deep indigo mountain tint
  ctrl.setTarget(resolveIslandLightingTarget({ overrideMode: 'cozy_night' }), { immediate: true });
  ctrl.update(0.1, 3.0, { mountainMaterials, fogDensityMultiplier: 1.0 });
  assert.ok(ring.innerMaterial.color.b > ring.innerMaterial.color.r, 'Night mountains should be cool indigo (b > r)');

  disposeObject3D(ring.group);
});
