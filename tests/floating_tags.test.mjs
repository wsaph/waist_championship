import './_ts_alias_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import {
  HEADER_CAMERA_CLEARANCE_PX,
  OVERVIEW_PLAYER_DETAIL_DISTANCE,
  TRACK_TOKEN_HIDE_DISTANCE,
  computeHeaderSafeTopY,
  hideFloatingTag,
  projectAndPositionFloatingTag,
  shouldShowFullPlayerTag,
  shouldShowTrackTokenTag,
} from '../src/engine/scene/floating_tag_utils.ts';
import { createIslandTagLayoutManager } from '../src/engine/scene/tag_layout_manager.ts';

function makeMockElement(tag = 'div') {
  const props = new Map();
  const children = [];
  const el = {
    tagName: tag.toUpperCase(),
    className: '',
    innerHTML: '',
    onclick: null,
    width: 128,
    height: 64,
    children,
    style: {
      opacity: '1',
      pointerEvents: '',
      zIndex: '',
      setProperty(k, v) {
        props.set(k, v);
      },
      getPropertyValue(k) {
        return props.get(k) || '';
      },
    },
    appendChild(child) {
      child.parentElement = el;
      children.push(child);
      return child;
    },
    remove() {
      if (el.parentElement) {
        const idx = el.parentElement.children.indexOf(el);
        if (idx !== -1) el.parentElement.children.splice(idx, 1);
        el.parentElement = null;
      }
    },
    getContext() {
      return {
        clearRect() {},
        fillRect() {},
        beginPath() {},
        moveTo() {},
        lineTo() {},
        stroke() {},
        arc() {},
        fill() {},
        fillText() {},
      };
    },
  };
  return el;
}

test('Floating tag thresholds: Overview player compact rule (< 34 units or clicked) and track token distance (> 42 units)', () => {
  assert.equal(OVERVIEW_PLAYER_DETAIL_DISTANCE, 34);
  assert.equal(TRACK_TOKEN_HIDE_DISTANCE, 42);
  assert.equal(HEADER_CAMERA_CLEARANCE_PX, 56);

  // Overview mode: hide full details when >= 34 units and not clicked (for all players including current user)
  assert.equal(
    shouldShowFullPlayerTag({
      isOverviewMode: true,
      cameraDistance: 68,
      isClicked: false,
      isCurrentUser: true,
    }),
    false
  );
  assert.equal(
    shouldShowFullPlayerTag({
      isOverviewMode: true,
      cameraDistance: 34,
      isClicked: false,
      isCurrentUser: false,
    }),
    false
  );

  // Overview mode: show full details when zoomed < 34 units OR clicked
  assert.equal(
    shouldShowFullPlayerTag({
      isOverviewMode: true,
      cameraDistance: 33.9,
      isClicked: false,
    }),
    true
  );
  assert.equal(
    shouldShowFullPlayerTag({
      isOverviewMode: true,
      cameraDistance: 72,
      isClicked: true,
    }),
    true
  );

  // Follow mode: current user always full, nearby < 34 full, far away compact
  assert.equal(
    shouldShowFullPlayerTag({
      isOverviewMode: false,
      cameraDistance: 10,
      isClicked: false,
      isCurrentUser: true,
    }),
    true
  );
  assert.equal(
    shouldShowFullPlayerTag({
      isOverviewMode: false,
      cameraDistance: 45,
      isClicked: false,
      isCurrentUser: false,
    }),
    false
  );

  // Track Top 7 / reservation markers hide strictly beyond 42 units
  assert.equal(shouldShowTrackTokenTag(42), true);
  assert.equal(shouldShowTrackTokenTag(18), true);
  assert.equal(shouldShowTrackTokenTag(42.1), false);
  assert.equal(shouldShowTrackTokenTag(68), false);
});

test('Header + Camera HUD safe zone clipping hides tags above headerHeight + 56px with opacity:0 & pointer-events:none', () => {
  const minVisibleY = computeHeaderSafeTopY(56);
  assert.equal(minVisibleY, 112);

  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 200);
  camera.position.set(0, 10, 20);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();

  const tagCenter = makeMockElement();
  const visibleCenter = projectAndPositionFloatingTag({
    tagEl: tagCenter,
    worldX: 0,
    worldY: 0,
    worldZ: 0,
    camera,
    viewportWidth: 1280,
    viewportHeight: 720,
    minVisibleY,
  });
  assert.equal(visibleCenter, true);
  assert.equal(tagCenter.style.opacity, '1');
  assert.equal(tagCenter.style.pointerEvents, '');
  assert.ok(parseFloat(tagCenter.style.getPropertyValue('--tag-y')) >= minVisibleY);

  // Point high near top edge of viewport (screen y < 112px) MUST be hidden
  const tagTop = makeMockElement();
  const visibleTop = projectAndPositionFloatingTag({
    tagEl: tagTop,
    worldX: 0,
    worldY: 8.5,
    worldZ: 0,
    camera,
    viewportWidth: 1280,
    viewportHeight: 720,
    minVisibleY,
  });
  assert.equal(visibleTop, false);
  assert.equal(tagTop.style.opacity, '0');
  assert.equal(tagTop.style.pointerEvents, 'none');

  // Track token farther than 42 units MUST be hidden even if centered on screen
  const tagFar = makeMockElement();
  const visibleFar = projectAndPositionFloatingTag({
    tagEl: tagFar,
    worldX: 0,
    worldY: 0,
    worldZ: -30, // distance from (0,10,20) is > 50 > 42
    camera,
    viewportWidth: 1280,
    viewportHeight: 720,
    minVisibleY,
    maxDistance: TRACK_TOKEN_HIDE_DISTANCE,
  });
  assert.equal(visibleFar, false);
  assert.equal(tagFar.style.opacity, '0');
  assert.equal(tagFar.style.pointerEvents, 'none');

  hideFloatingTag(tagCenter);
  assert.equal(tagCenter.style.opacity, '0');
  assert.equal(tagCenter.style.pointerEvents, 'none');
});

test('Landmark, sports zone, and vacant house tags use short concise labels without parenthetical bloat or FOR SALE banners', async () => {
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: (tag) => {
      if (tag === 'canvas') {
        return { width: 128, height: 64, getContext: () => null };
      }
      return makeMockElement(tag);
    },
  };

  try {
    const { createFortuneBoothController } = await import(
      '../src/engine/entities/fortune_booth_entity.ts'
    );
    const { createIslandVillageController } = await import(
      '../src/engine/entities/housing_entity.ts'
    );
    const { createIslandGameZonesController } = await import('../games/registry.ts');

    const scene = new THREE.Scene();
    const labelsContainer = makeMockElement('div');

    const fortune = createFortuneBoothController({
      scene,
      labelsContainer,
      position: new THREE.Vector3(-13.5, 0.2, 24.5),
      onSelectBooth: () => {},
    });
    assert.equal(labelsContainer.children.length, 1);
    assert.match(labelsContainer.children[0].innerHTML, /🔮 แม่หมอ/);
    assert.ok(!labelsContainer.children[0].innerHTML.includes('('));
    assert.match(labelsContainer.children[0].innerHTML, /player-tag-pill/);

    const village = createIslandVillageController({
      scene,
      labelsContainer,
      houses: [],
      onsenCenter: { x: -18.5, z: -23.5 },
      sportsPlazaX: 40.5,
      trackStartX: -22,
      onSelectHouse: () => {},
    });
    const villageTags = labelsContainer.children.slice(1);
    assert.equal(villageTags.length, 4);
    villageTags.forEach((tag, idx) => {
      assert.match(tag.innerHTML, new RegExp(`🏡 แปลง #${idx + 1}`));
      assert.ok(!tag.innerHTML.includes('FOR SALE'));
      assert.match(tag.innerHTML, /player-tag-pill--mini/);
    });

    const zones = createIslandGameZonesController({
      scene,
      labelsContainer,
      qualityTier: 'high',
      islandCenterX: 11.5,
      islandW: 102,
      islandD: 60,
      sportsPlazaX: 35,
      sportsPlazaBackX: 51.8,
      getPlayers: () => [],
      getLiveLobby: () => null,
      getWalkingSpectatorId: () => null,
      isNearZone: () => false,
      focusCamera: () => {},
      walkSpectatorTo: () => {},
      openGame: () => {},
    });

    const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 300);
    camera.position.set(10, 32, 48);
    camera.lookAt(10, 0, 0);
    camera.updateMatrixWorld();

    zones.updateAll(
      { elapsed: 1, delta: 0.016, camera, viewportWidth: 1280, viewportHeight: 720, minVisibleY: 112 },
      null,
      () => {}
    );

    const sportTags = labelsContainer.children.slice(5);
    assert.equal(sportTags.length, 6);
    const sportHtmls = sportTags.map((t) => t.innerHTML);
    assert.ok(sportHtmls.some((h) => h.includes('🏐 วอลเลย์บอล')));
    assert.ok(sportHtmls.some((h) => h.includes('⚽ ฟุตบอล 3v3')));
    assert.ok(sportHtmls.some((h) => h.includes('🏯 ซูโม่')));
    assert.ok(sportHtmls.some((h) => h.includes('🥋 เทควันโด')));
    assert.ok(sportHtmls.some((h) => h.includes('🎲 บอร์ดปาร์ตี้')));
    assert.ok(sportHtmls.some((h) => h.includes('❄️ ศึกปาหิมะ RPG')));
    for (const h of sportHtmls) {
      assert.ok(!h.includes('('), `Sport idle tag should not contain parenthetical text: ${h}`);
      assert.ok(h.includes('player-tag-pill'), `Sport tag should use player-tag-pill: ${h}`);
    }

    zones.disposeAll();
    village.dispose();
    fortune.dispose();
    assert.equal(labelsContainer.children.length, 0);
  } finally {
    if (prevDoc === undefined) {
      delete globalThis.document;
    } else {
      globalThis.document = prevDoc;
    }
  }
});

test('TagLayoutManager Street-Level horizon culling hides far tags behind distant buildings while preserving near, me, and sports_live tags', () => {
  const layout = createIslandTagLayoutManager();
  const camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.1, 300);
  camera.position.set(0.4, 6.2, 10.5);
  camera.lookAt(0.4, 1.55, 0);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();

  const walkerPos = new THREE.Vector3(0, 0, 0);

  const makeTag = () => {
    const el = makeMockElement('div');
    el.classList = { toggle() {} };
    return el;
  };

  const meTag = makeTag();
  const nearPlayerTag = makeTag();
  const farPlayerTag = makeTag();
  const farVacantTag = makeTag();
  const farLiveSportTag = makeTag();

  layout.beginFrame({
    camera,
    viewportWidth: 1280,
    viewportHeight: 720,
    headerBottom: 56,
    cameraMode: 'follow',
    walkerPos,
    isStreetLevel: true,
  });

  // Self tag right at walker -> visible
  layout.submit({ el: meTag, worldX: 0, worldY: 2.4, worldZ: 0, category: 'me' });
  // Nearby friend (16u from camera) -> visible
  layout.submit({ el: nearPlayerTag, worldX: -2, worldY: 2.2, worldZ: -5, category: 'player' });
  // Distant player across the island (~60u from camera > 44u cutoff) -> hidden
  layout.submit({ el: farPlayerTag, worldX: 2, worldY: 2.2, worldZ: -50, category: 'player' });
  // Distant vacant plot (~42u from camera > 32u cutoff) -> hidden
  layout.submit({ el: farVacantTag, worldX: -3, worldY: 3.0, worldZ: -32, category: 'vacant_house' });
  // Distant live sports match (~68u away) -> never culled
  layout.submit({ el: farLiveSportTag, worldX: 4, worldY: 4.0, worldZ: -58, category: 'sports_live' });

  layout.resolveAndApply();

  assert.equal(meTag.style.opacity, '1.00');
  assert.ok(parseFloat(nearPlayerTag.style.opacity) > 0.8, 'Nearby player tag must stay visible');
  assert.equal(farPlayerTag.style.opacity, '0', 'Distant player tag > 44u must be hidden in street-level view');
  assert.equal(farVacantTag.style.opacity, '0', 'Distant vacant house > 32u must be hidden in street-level view');
  assert.ok(parseFloat(farLiveSportTag.style.opacity) > 0, 'Live sports tag must never be distance-culled');
});
