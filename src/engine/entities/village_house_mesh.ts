/**
 * Ni no Kuni / Studio Ghibli Procedural 3D Builders for:
 *  - Lv.1 Otaru Timber Cottage, Lv.2 Resort Chalet, Lv.3 Onsen Manor
 *  - Real Estate Booth (-11.0, -23.0)
 *  - Winter Fountain Plaza (+18.5, +23.5)
 *  - Visual Hokkaido Stone & Otaru Timber Pathways connecting every island zone
 *
 * Pure TypeScript — ZERO React imports (`src/engine/**`).
 */
import * as THREE from 'three';
import {
  createGableRoofGeometry,
  createHokkaidoSnowMaterial,
  createLatheGeometry,
  createProceduralMaterial,
  createRoundedBoxGeometry,
  getProceduralTexturePair,
} from '@/engine/scene/procedural_art';
import {
  CONTACT_SHADOW_DEFAULT_Y,
  convertGroupToStylizedToon,
  createGlowingWindowTexture,
  createHandPaintedCobblestoneTexture,
  createHandPaintedPlazaTileTexture,
  createHandPaintedRadialPlazaTexture,
  createIslandMapCanvasTexture,
  createOrganicRock,
  createPaintedWoodTexture,
  createScallopedSnowPine,
  createSnowRoofOverhang,
  createSoftContactShadowMesh,
  createStylizedToonMaterial,
  getCachedSharedGeometry,
  getCachedToonMaterial,
  ISLAND_CLIFF_ROCK_HEX,
  ISLAND_SEA_LEVEL_Y,
  ROOF_SNOW_WHITE_HEX,
  setMaterialOutline,
} from '@/engine/scene/toon_art_system';
import type { IslandObstacle } from '@/engine/physics/island_collision';
import { SOUTH_LUXURY_HOUSES, type HouseTierLevel } from '@/lib/housing_catalog';

function parseHexSafe(hex: string, fallback: string): string {
  return /^#[0-9A-Fa-f]{6}$/.test(hex) ? hex : fallback;
}

/**
 * Handcrafted LatheGeometry Otaru brass-and-glass porch lantern with warm #ff9d3b glow.
 * Reuses cached geometries and Toon materials for mobile/iPad efficiency.
 */
export function buildPorchLanternMesh(scale = 1): THREE.Group {
  const g = new THREE.Group();
  const ironMat = getCachedToonMaterial('lantern_iron_dark', {
    color: '#2c373d',
    outline: true,
    outlineThickness: 0.0032,
  });
  const glowMat = getCachedToonMaterial('lantern_warm_glow', {
    color: '#ffe08a',
    emissive: '#ff9d3b',
    emissiveIntensity: 1.1,
    outline: true,
    outlineThickness: 0.0028,
    warmEmissiveRole: 'lantern',
  });

  const hoodGeo = getCachedSharedGeometry('lantern_hood_lathe', () =>
    createLatheGeometry(
      [
        [0.0, 0.36],
        [0.14, 0.3],
        [0.24, 0.18],
        [0.21, 0.14],
      ],
      12
    )
  );
  const glassGeo = getCachedSharedGeometry('lantern_glass_lathe', () =>
    createLatheGeometry(
      [
        [0.12, -0.14],
        [0.18, 0.0],
        [0.16, 0.15],
        [0.11, 0.17],
      ],
      12
    )
  );
  const baseGeo = getCachedSharedGeometry('lantern_base_lathe', () =>
    createLatheGeometry(
      [
        [0.0, -0.22],
        [0.14, -0.18],
        [0.16, -0.12],
      ],
      12
    )
  );

  const hood = new THREE.Mesh(hoodGeo, ironMat);
  const glass = new THREE.Mesh(glassGeo, glowMat);
  const base = new THREE.Mesh(baseGeo, ironMat);
  g.add(hood, glass, base);
  g.scale.setScalar(scale);
  return g;
}

/**
 * Miniature scalloped snow-pine tree in a LatheGeometry terracotta pot (cached geometry & materials).
 */
function buildPottedMiniPine(scale = 1, seed = 1): THREE.Group {
  const g = new THREE.Group();
  const brickPair = getProceduralTexturePair('brick_hokkaido');
  const potMat = getCachedToonMaterial('potted_pine_terracotta', {
    color: brickPair.map ? '#ffffff' : '#b8533c',
    map: brickPair.map,
    outline: true,
    outlineThickness: 0.0032,
  });
  const potGeo = getCachedSharedGeometry('potted_pine_pot_lathe', () =>
    createLatheGeometry(
      [
        [0.0, 0.0],
        [0.22, 0.0],
        [0.29, 0.36],
        [0.33, 0.42],
        [0.26, 0.44],
      ],
      12
    )
  );
  const pot = new THREE.Mesh(potGeo, potMat);
  pot.castShadow = true;
  g.add(pot);

  const miniPine = createScallopedSnowPine(1.35, seed + 19);
  miniPine.position.y = 0.24;
  g.add(miniPine);

  g.scale.setScalar(scale);
  return g;
}

/**
 * Cute Ghibli / Ni no Kuni wooden L-post hanging house-shaped signpost (for FOR SALE cottages & lots).
 */
export function buildGhibliForSaleSignMesh(): THREE.Group {
  const signGroup = new THREE.Group();
  const woodTex = createPaintedWoodTexture();
  const woodDark = getCachedToonMaterial('sign_wood_dark_oak', {
    color: '#56351e',
    outline: true,
    outlineThickness: 0.0032,
  });
  const woodWarm = getCachedToonMaterial('sign_wood_honey', {
    color: woodTex ? '#ffffff' : '#b97c4c',
    map: woodTex,
    outline: true,
    outlineThickness: 0.0032,
  });
  const plaqueMat = getCachedToonMaterial('sign_house_plaque_cream', {
    color: '#fef0c7',
    emissive: '#f59e0b',
    emissiveIntensity: 0.22,
    outline: true,
    outlineThickness: 0.003,
  });
  const plaqueRoofMat = getCachedToonMaterial('sign_house_plaque_roof', {
    color: '#c2410c',
    outline: true,
    outlineThickness: 0.003,
  });
  const plaqueWinMat = getCachedToonMaterial('sign_house_plaque_win', {
    color: '#ffe08a',
    emissive: '#ff9d3b',
    emissiveIntensity: 0.85,
    outline: false,
  });
  const snowMat = getCachedToonMaterial('sign_snow_cap', {
    color: '#f3f8fd',
    outline: true,
    outlineThickness: 0.0028,
  });
  const linkMat = getCachedToonMaterial('sign_iron_link', {
    color: '#3b2516',
    outline: false,
  });

  const post = new THREE.Mesh(createRoundedBoxGeometry(0.14, 1.56, 0.14, 2, 0.035), woodDark);
  post.position.set(0, 0.78, 0);
  post.castShadow = true;

  const arm = new THREE.Mesh(createRoundedBoxGeometry(0.98, 0.12, 0.12, 2, 0.03), woodWarm);
  arm.position.set(-0.42, 1.42, 0);

  const armSnow = new THREE.Mesh(createRoundedBoxGeometry(0.94, 0.09, 0.16, 2, 0.04), snowMat);
  armSnow.position.set(-0.42, 1.5, 0);

  // Two tiny suspension rings (outline: false)
  [-0.62, -0.3].forEach((lx) => {
    const link = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.16, 6), linkMat);
    link.position.set(lx, 1.3, 0);
    signGroup.add(link);
  });

  // Hanging carved wooden house-shaped emblem plaque
  const housePlaque = new THREE.Group();
  housePlaque.position.set(-0.46, 0.96, 0);
  const hBody = new THREE.Mesh(createRoundedBoxGeometry(0.56, 0.42, 0.09, 2, 0.025), plaqueMat);
  hBody.castShadow = true;
  const hRoof = new THREE.Mesh(createGableRoofGeometry(0.72, 0.34, 0.12, 0.02, 0.02), plaqueRoofMat);
  hRoof.position.y = 0.18;
  const hWinFront = new THREE.Mesh(createRoundedBoxGeometry(0.2, 0.18, 0.03, 2, 0.01), plaqueWinMat);
  hWinFront.position.set(0, -0.02, 0.05);
  const hWinBack = hWinFront.clone();
  hWinBack.position.z = -0.05;
  housePlaque.add(hBody, hRoof, hWinFront, hWinBack);

  signGroup.add(post, arm, armSnow, housePlaque);
  return signGroup;
}

/**
 * Adds Tudor / Hokkaido Half-Timbered vertical, horizontal & diagonal dark-oak bracing beams
 * framing a wall face so cottages look richly handcrafted instead of flat walls.
 */
function addHalfTimberFrame(
  parent: THREE.Group,
  opts: {
    cx: number;
    cy: number;
    cz: number;
    w: number;
    h: number;
    d: number;
    beamMat: THREE.Material;
    includeDiagonals?: boolean;
  }
): void {
  const { cx, cy, cz, w, h, d, beamMat, includeDiagonals = true } = opts;
  const halfW = w * 0.5;
  const halfH = h * 0.5;
  const halfD = d * 0.5;

  // 4 corner vertical oak posts
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(createRoundedBoxGeometry(0.2, h + 0.06, 0.2, 2, 0.04), beamMat);
      post.position.set(cx + sx * halfW, cy, cz + sz * halfD);
      post.castShadow = true;
      parent.add(post);
    }
  }

  // Horizontal upper & lower fascia timber beams on front & back
  for (const sz of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const hBeam = new THREE.Mesh(createRoundedBoxGeometry(w + 0.12, 0.16, 0.16, 2, 0.03), beamMat);
      hBeam.position.set(cx, cy + sy * (halfH - 0.08), cz + sz * (halfD + 0.01));
      parent.add(hBeam);
    }
  }

  // Side horizontal timber beams + diagonal cross-braces on left & right facades
  for (const sx of [-1, 1]) {
    const sideTop = new THREE.Mesh(createRoundedBoxGeometry(0.16, 0.16, d + 0.1, 2, 0.03), beamMat);
    sideTop.position.set(cx + sx * (halfW + 0.01), cy + halfH - 0.08, cz);
    const sideMid = new THREE.Mesh(createRoundedBoxGeometry(0.14, 0.13, d, 2, 0.025), beamMat);
    sideMid.position.set(cx + sx * (halfW + 0.01), cy, cz);
    parent.add(sideTop, sideMid);

    if (includeDiagonals) {
      const braceLen = Math.min(1.45, Math.hypot(d * 0.42, h * 0.45));
      for (const sz of [-1, 1]) {
        const brace = new THREE.Mesh(createRoundedBoxGeometry(0.13, braceLen, 0.13, 2, 0.025), beamMat);
        brace.position.set(cx + sx * (halfW + 0.02), cy + halfH * 0.34, cz + sz * (d * 0.25));
        brace.rotation.x = sz * 0.62;
        parent.add(brace);
      }
    }
  }

  // Front top-corner diagonal braces (classic alpine timber eaves accent)
  if (includeDiagonals) {
    for (const sx of [-1, 1]) {
      const fBrace = new THREE.Mesh(createRoundedBoxGeometry(0.12, 0.85, 0.12, 2, 0.025), beamMat);
      fBrace.position.set(cx + sx * (halfW - 0.32), cy + halfH - 0.34, cz + halfD + 0.03);
      fBrace.rotation.z = sx * 0.68;
      parent.add(fBrace);
    }
  }
}

/**
 * Adds a festive pastel triangular bunting garland under a gable porch (`outline: false` on tiny flags!).
 */
function addPastelBuntingGarland(
  parent: THREE.Group,
  xLeft: number,
  xRight: number,
  yEnds: number,
  zPos: number,
  sag = 0.24,
  flagCount = 7
): void {
  const stringMat = getCachedToonMaterial('bunting_string_dark', {
    color: '#4e342e',
    outline: false,
  });
  const pastelPalette = ['#fca5a5', '#fde68a', '#93c5fd', '#a7f3d0', '#f9a8d4', '#c4b5fd', '#fed7aa'];
  const flagGeo = getCachedSharedGeometry('bunting_triangle_flag', () => {
    const g = new THREE.BufferGeometry();
    const verts = new Float32Array([
      -0.11, 0.0, 0.0,
      0.11, 0.0, 0.0,
      0.0, -0.24, 0.02,
    ]);
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.computeVertexNormals();
    return g;
  });

  const curvePts: THREE.Vector3[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const x = xLeft + (xRight - xLeft) * t;
    const y = yEnds - Math.sin(t * Math.PI) * sag;
    curvePts.push(new THREE.Vector3(x, y, zPos));
  }
  const curve = new THREE.CatmullRomCurve3(curvePts);
  const cord = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.014, 5, false), stringMat);
  parent.add(cord);

  for (let i = 0; i < flagCount; i++) {
    const t = (i + 0.5) / flagCount;
    const pt = curve.getPointAt(t);
    const hex = pastelPalette[i % pastelPalette.length];
    const flagMat = getCachedToonMaterial(`bunting_flag_${hex}`, {
      color: hex,
      outline: false,
      side: THREE.DoubleSide,
    });
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.copy(pt);
    flag.rotation.z = (t - 0.5) * 0.22;
    parent.add(flag);
  }
}

/**
 * Cute handcrafted Snowman greeting guests in front of Lv.3 Onsen Manors
 * (organic snow spheres, red scarf, beanie hat, carrot nose & coal eyes with outline:false on tiny accents).
 */
function buildManorSnowmanMesh(): THREE.Group {
  const g = new THREE.Group();
  const snowMat = getCachedToonMaterial('manor_snowman_snow', {
    color: '#f3f8fd',
    emissive: '#dff1ff',
    emissiveIntensity: 0.08,
    outline: true,
    outlineThickness: 0.0032,
  });
  const scarfMat = getCachedToonMaterial('manor_snowman_scarf', {
    color: '#d9534f',
    outline: true,
    outlineThickness: 0.0028,
  });
  const hatMat = getCachedToonMaterial('manor_snowman_hat', {
    color: '#2d5a7b',
    outline: true,
    outlineThickness: 0.003,
  });
  const carrotMat = getCachedToonMaterial('manor_snowman_carrot', {
    color: '#f97316',
    outline: false,
  });
  const coalMat = getCachedToonMaterial('manor_snowman_coal', {
    color: '#261a14',
    outline: false,
  });
  const twigMat = getCachedToonMaterial('manor_snowman_twig', {
    color: '#6b4226',
    outline: false,
  });

  const lower = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), snowMat);
  lower.scale.set(1.06, 0.92, 1.06);
  lower.position.y = 0.34;
  lower.castShadow = true;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), snowMat);
  head.scale.set(1.02, 0.96, 1.02);
  head.position.y = 0.84;
  head.castShadow = true;

  // Cozy red knit scarf + dangling tail
  const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.055, 7, 14), scarfMat);
  scarfRing.rotation.x = Math.PI / 2;
  scarfRing.position.y = 0.64;
  const scarfTail = new THREE.Mesh(createRoundedBoxGeometry(0.11, 0.28, 0.05, 2, 0.02), scarfMat);
  scarfTail.position.set(0.16, 0.49, 0.18);
  scarfTail.rotation.z = 0.25;

  // Cute winter bucket/beanie hat tilted slightly
  const hatGroup = new THREE.Group();
  const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.25, 0.05, 12), hatMat);
  const hatCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.24, 12), hatMat);
  hatCrown.position.y = 0.13;
  const hatPom = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), snowMat);
  hatPom.position.y = 0.27;
  hatGroup.add(hatBrim, hatCrown, hatPom);
  hatGroup.position.set(0.02, 1.06, 0);
  hatGroup.rotation.z = -0.14;

  // Carrot nose, coal eyes & buttons (outline: false!)
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.17, 6), carrotMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0.84, 0.3);
  [-0.08, 0.08].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 5), coalMat);
    eye.position.set(ex, 0.91, 0.23);
    g.add(eye);
  });
  [0.48, 0.34].forEach((by) => {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 5), coalMat);
    btn.position.set(0, by, 0.36);
    g.add(btn);
  });

  // Cute raised twig arms
  [-1, 1].forEach((side) => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.42, 6), twigMat);
    arm.position.set(side * 0.42, 0.56, 0.04);
    arm.rotation.z = -side * 0.95;
    g.add(arm);
  });

  g.add(lower, head, scarfRing, scarfTail, hatGroup, nose);
  return g;
}

/**
 * Builds Organic Stylized Hand-Painted Toon 3D House Exteriors for Tiers 1, 2, and 3:
 *  - Lv.1 กระท่อมไม้: Organic rock foundation, painted wood planks, half-timbered beams, overhanging snow roof + icicles, brick chimney w/ smoke, warm glowing windows
 *  - Lv.2 บ้านพักตากอากาศ: Expanded chalet w/ protruding Gable Porch, pastel triangular bunting garland, bay window, twin lanterns & potted scalloped mini pines
 *  - Lv.3 คฤหาสน์ออนเซ็น: 2-story alpine manor w/ double overhanging snow roofs + icicles, upper balcony w/ carved balusters, big glowing windows, side organic-rock Onsen & front Snowman
 */
export function buildGhibliHouseExteriorMesh(
  tier: HouseTierLevel,
  roofColorHex: string,
  wallColorHex: string,
  opts?: { forSale?: boolean; seed?: number }
): {
  group: THREE.Group;
  smokePuffs: THREE.Mesh[];
  glowAccent: THREE.Mesh | null;
} {
  const isForSale = Boolean(opts?.forSale);
  const seed = opts?.seed ?? tier * 17;
  const group = new THREE.Group();
  const smokePuffs: THREE.Mesh[] = [];
  let glowAccent: THREE.Mesh | null = null;

  const cleanRoofHex = parseHexSafe(roofColorHex, tier === 3 ? '#6d28d9' : tier === 2 ? '#1d4ed8' : '#9a3412');
  const cleanWallHex = parseHexSafe(wallColorHex, '#fef3c7');

  const woodTex = createPaintedWoodTexture();
  const winTex = createGlowingWindowTexture();
  const stonePair = getProceduralTexturePair('cobble_snow');
  const brickPair = getProceduralTexturePair('brick_hokkaido');

  const stoneMat = getCachedToonMaterial('house_stone_plinth', {
    color: stonePair.map ? '#ffffff' : '#9aa4b2',
    map: stonePair.map,
    outline: true,
    outlineThickness: 0.0034,
  });
  const wallWoodMat = getCachedToonMaterial(`house_wall_${cleanWallHex}`, {
    color: cleanWallHex,
    map: woodTex,
    outline: true,
    outlineThickness: 0.0038,
  });
  const warmTimberMat = getCachedToonMaterial('house_timber_honey', {
    color: woodTex ? '#e0b384' : '#b97c4c',
    map: woodTex,
    outline: false,
  });
  const darkBeamMat = getCachedToonMaterial('house_beam_dark_oak', {
    color: '#5c3820',
    outline: false,
  });
  const brickMat = getCachedToonMaterial('house_chimney_brick', {
    color: brickPair.map ? '#ffffff' : '#b8533c',
    map: brickPair.map,
    outline: false,
  });
  const roofAccentMat = getCachedToonMaterial(`house_roof_accent_${cleanRoofHex}`, {
    color: cleanRoofHex,
    outline: false,
  });
  const snowMat = getCachedToonMaterial('house_snow_trim', {
    color: ROOF_SNOW_WHITE_HEX,
    emissive: '#f4faff',
    emissiveIntensity: 0.11,
    outline: false,
  });
  const windowMat = isForSale
    ? getCachedToonMaterial('house_window_for_sale', {
        color: '#b8d4e8',
        map: winTex,
        emissive: '#7dd3fc',
        emissiveIntensity: 0.22,
        outline: false,
      })
    : getCachedToonMaterial('house_window_warm_glow', {
        color: '#fff6d8',
        map: winTex,
        emissive: '#ffbe55',
        emissiveMap: winTex,
        emissiveIntensity: 0.9,
        outline: false,
        warmEmissiveRole: 'window',
      });
  const knobGoldMat = getCachedToonMaterial('house_knob_gold', {
    color: '#facc15',
    emissive: '#d97706',
    emissiveIntensity: 0.35,
    outline: false,
  });
  const smokeMat = new THREE.MeshBasicMaterial({
    color: 0xf4f9ff,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });
  setMaterialOutline(smokeMat, false);

  const smokeGeo = getCachedSharedGeometry('house_smoke_puff_sphere', () =>
    new THREE.SphereGeometry(1, 8, 7)
  );
  const addSmokeColumn = (bx: number, by: number, bz: number, count = 3) => {
    if (isForSale) return;
    for (let i = 0; i < count; i++) {
      const puff = new THREE.Mesh(smokeGeo, smokeMat);
      puff.scale.setScalar(0.17 + i * 0.05);
      puff.position.set(bx, by + i * 0.42, bz);
      puff.userData.baseX = bx;
      puff.userData.baseY = by;
      puff.userData.baseZ = bz;
      puff.userData.phase = i * 2.1 + seed * 0.3;
      smokePuffs.push(puff);
      group.add(puff);
    }
  };

  if (tier === 1) {
    // ── LV.1 กระท่อมไม้ (Hero Scale 9.5×8.0, H ~8.5, 0.55u raised stone plinth + 2-step wooden front stairs) ──
    group.add(
      createSoftContactShadowMesh(3.2, 2.75, {
        y: CONTACT_SHADOW_DEFAULT_Y / 1.92,
        opacity: 0.34,
      })
    );
    const plinth = new THREE.Mesh(createRoundedBoxGeometry(4.55, 0.29, 3.85, 3, 0.1), stoneMat);
    plinth.position.y = 0.145;
    plinth.receiveShadow = true;
    group.add(plinth);

    // Organic foundation corner boulders hugging the cottage plinth
    [
      [-2.18, -1.78, 0.38],
      [2.18, -1.75, 0.4],
      [-2.15, 1.72, 0.36],
      [2.12, 1.65, 0.34],
      [0.35, 1.85, 0.28],
    ].forEach(([rx, rz, rad], ri) => {
      const rock = createOrganicRock(rad, seed + ri * 5, { snowCap: true });
      rock.position.set(rx, -0.02, rz);
      group.add(rock);
    });

    const body = new THREE.Mesh(createRoundedBoxGeometry(3.86, 2.58, 3.04, 3, 0.08), wallWoodMat);
    body.position.set(0, 1.61, -0.14);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Half-timbered dark oak vertical, horizontal & diagonal beams
    addHalfTimberFrame(group, {
      cx: 0,
      cy: 1.61,
      cz: -0.14,
      w: 3.82,
      h: 2.58,
      d: 3.02,
      beamMat: darkBeamMat,
      includeDiagonals: true,
    });

    // Overhanging thick snow gable roof with snow eave blobs & icicles
    const roofGroup = createSnowRoofOverhang(4.78, 3.84, 0.72, {
      roofColorHex: cleanRoofHex,
      includeIcicles: true,
      seed: seed + 1,
    });
    roofGroup.position.set(0, 2.84, -0.14);
    group.add(roofGroup);

    // Hero wooden door (>= 4.0h after 1.92x scale) + 2-step wooden front stairs + porch lantern
    const doorFrame = new THREE.Mesh(createRoundedBoxGeometry(1.62, 2.34, 0.16, 2, 0.045), darkBeamMat);
    doorFrame.position.set(-0.68, 1.46, 1.38);
    const doorLeaf = new THREE.Mesh(createRoundedBoxGeometry(1.42, 2.2, 0.12, 2, 0.035), warmTimberMat);
    doorLeaf.position.set(-0.68, 1.42, 1.42);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), knobGoldMat);
    knob.position.set(-0.18, 1.36, 1.5);
    const stairUpper = new THREE.Mesh(createRoundedBoxGeometry(1.86, 0.16, 0.38, 2, 0.04), warmTimberMat);
    stairUpper.position.set(-0.68, 0.2, 1.96);
    stairUpper.castShadow = true;
    stairUpper.receiveShadow = true;
    const stairLower = new THREE.Mesh(createRoundedBoxGeometry(1.98, 0.12, 0.42, 2, 0.035), darkBeamMat);
    stairLower.position.set(-0.68, 0.06, 2.26);
    stairLower.castShadow = true;
    stairLower.receiveShadow = true;
    group.add(doorFrame, doorLeaf, knob, stairUpper, stairLower);

    const porchLantern = buildPorchLanternMesh(0.88);
    porchLantern.position.set(0.24, 2.22, 1.6);
    group.add(porchLantern);

    // Warm glowing 4-pane window with wooden sill & snow puff
    const winMesh = new THREE.Mesh(createRoundedBoxGeometry(1.06, 1.04, 0.12, 2, 0.03), windowMat);
    winMesh.position.set(1.04, 1.68, 1.39);
    const sill = new THREE.Mesh(createRoundedBoxGeometry(1.22, 0.12, 0.26, 2, 0.03), darkBeamMat);
    sill.position.set(1.04, 1.12, 1.46);
    const sillSnow = new THREE.Mesh(createRoundedBoxGeometry(1.16, 0.09, 0.22, 2, 0.04), snowMat);
    sillSnow.position.set(1.04, 1.2, 1.48);
    group.add(winMesh, sill, sillSnow);

    // Side glowing window for cozy 360° charm
    const sideWin = new THREE.Mesh(createRoundedBoxGeometry(0.1, 0.92, 0.96, 2, 0.03), windowMat);
    sideWin.position.set(1.94, 1.68, -0.14);
    group.add(sideWin);

    // Red brick chimney + snow cap + rising smoke
    const chimney = new THREE.Mesh(createRoundedBoxGeometry(0.66, 1.55, 0.66, 2, 0.06), brickMat);
    chimney.position.set(1.18, 3.85, -0.72);
    chimney.castShadow = true;
    const chimneyCap = new THREE.Mesh(createRoundedBoxGeometry(0.8, 0.18, 0.8, 2, 0.06), snowMat);
    chimneyCap.position.set(1.18, 4.65, -0.72);
    group.add(chimney, chimneyCap);
    addSmokeColumn(1.18, 4.8, -0.72, 3);

    // Hanging house FOR SALE sign or cozy mailbox
    if (isForSale) {
      const sign = buildGhibliForSaleSignMesh();
      sign.position.set(1.92, 0.28, 1.62);
      group.add(sign);
    } else {
      const mbPost = new THREE.Mesh(createRoundedBoxGeometry(0.1, 0.85, 0.1, 2, 0.03), darkBeamMat);
      mbPost.position.set(1.88, 0.52, 1.62);
      const mbBox = new THREE.Mesh(createRoundedBoxGeometry(0.36, 0.26, 0.44, 2, 0.06), roofAccentMat);
      mbBox.position.set(1.88, 0.98, 1.62);
      group.add(mbPost, mbBox);
    }
    // Hero Lv.1 scale -> ~9.5 x 8.0 footprint, height ~8.5, doorway ~3.37 x 4.49
    group.scale.set(2.08, 1.92, 2.08);
  } else if (tier === 2) {
    // ── LV.2 บ้านพักตากอากาศ (Hero Scale 11.2×9.2, H ~10.5, 0.55u raised stone plinth + 2-step wooden stairs) ──
    group.add(
      createSoftContactShadowMesh(3.8, 3.25, {
        y: CONTACT_SHADOW_DEFAULT_Y / 1.92,
        opacity: 0.34,
      })
    );
    const plinth = new THREE.Mesh(createRoundedBoxGeometry(5.55, 0.29, 4.55, 3, 0.1), stoneMat);
    plinth.position.y = 0.145;
    plinth.receiveShadow = true;
    group.add(plinth);
    const lv2StepUpper = new THREE.Mesh(createRoundedBoxGeometry(2.05, 0.16, 0.36, 2, 0.04), warmTimberMat);
    lv2StepUpper.position.set(-1.15, 0.2, 2.34);
    lv2StepUpper.castShadow = true;
    const lv2StepLower = new THREE.Mesh(createRoundedBoxGeometry(2.18, 0.12, 0.4, 2, 0.035), darkBeamMat);
    lv2StepLower.position.set(-1.15, 0.06, 2.62);
    lv2StepLower.castShadow = true;
    group.add(lv2StepUpper, lv2StepLower);

    // Organic foundation rocks framing corners
    [
      [-2.68, -2.18, 0.44],
      [2.68, -2.15, 0.42],
      [-2.65, 2.1, 0.38],
      [2.65, 2.08, 0.4],
    ].forEach(([rx, rz, rad], ri) => {
      const rock = createOrganicRock(rad, seed + 20 + ri * 7, { snowCap: true });
      rock.position.set(rx, -0.02, rz);
      group.add(rock);
    });

    const verandaDeck = new THREE.Mesh(createRoundedBoxGeometry(5.35, 0.2, 1.38, 2, 0.05), warmTimberMat);
    verandaDeck.position.set(0, 0.42, 1.56);
    verandaDeck.receiveShadow = true;
    group.add(verandaDeck);

    // Main chalet timber body + half-timbered beams
    const mainBody = new THREE.Mesh(createRoundedBoxGeometry(4.95, 2.75, 3.2, 3, 0.09), wallWoodMat);
    mainBody.position.set(0, 1.72, -0.5);
    mainBody.castShadow = true;
    mainBody.receiveShadow = true;
    group.add(mainBody);

    addHalfTimberFrame(group, {
      cx: 0,
      cy: 1.72,
      cz: -0.5,
      w: 4.92,
      h: 2.75,
      d: 3.18,
      beamMat: darkBeamMat,
      includeDiagonals: true,
    });

    // Main overhanging snow gable roof
    const mainRoof = createSnowRoofOverhang(5.95, 4.75, 0.72, {
      roofColorHex: cleanRoofHex,
      includeIcicles: true,
      seed: seed + 11,
    });
    mainRoof.position.set(0, 3.04, -0.1);
    group.add(mainRoof);

    // Protruding Front Gable Porch (จั่วมุขหน้าบ้านยื่นออกมา) centered over entrance (-1.15)
    const porchColumnsX = [-2.22, -0.08];
    porchColumnsX.forEach((px) => {
      const col = new THREE.Mesh(createRoundedBoxGeometry(0.2, 2.38, 0.2, 2, 0.045), darkBeamMat);
      col.position.set(px, 1.62, 2.26);
      col.castShadow = true;
      group.add(col);
    });
    const porchRoof = createSnowRoofOverhang(2.68, 1.65, 0.76, {
      roofColorHex: cleanRoofHex,
      includeIcicles: true,
      seed: seed + 29,
    });
    porchRoof.position.set(-1.15, 2.74, 1.68);
    group.add(porchRoof);

    // Festive Pastel Triangular Bunting Flags strung under the protruding porch gable (outline: false!)
    addPastelBuntingGarland(group, -2.22, -0.08, 2.72, 2.48, 0.25, 7);

    // Protruding Bay Window on right facade + mini snow overhang roof
    const bayBox = new THREE.Mesh(createRoundedBoxGeometry(1.75, 1.48, 0.74, 3, 0.06), wallWoodMat);
    bayBox.position.set(1.36, 1.52, 1.36);
    bayBox.castShadow = true;
    const bayFrontWin = new THREE.Mesh(createRoundedBoxGeometry(1.38, 1.04, 0.1, 2, 0.03), windowMat);
    bayFrontWin.position.set(1.36, 1.58, 1.74);
    const bayRoof = createSnowRoofOverhang(2.08, 1.06, 0.56, {
      roofColorHex: cleanRoofHex,
      includeIcicles: false,
      seed: seed + 37,
    });
    bayRoof.position.set(1.36, 2.24, 1.38);
    group.add(bayBox, bayFrontWin, bayRoof);

    // Attic gable glowing window
    const atticWin = new THREE.Mesh(createRoundedBoxGeometry(1.16, 0.94, 0.12, 2, 0.03), windowMat);
    atticWin.position.set(0.32, 3.86, 2.26);
    group.add(atticWin);

    // Front doorway (>= 2.2w x 3.2h after 1.37x/1.36x scale) + rounded doorstep
    const doorFrame = new THREE.Mesh(createRoundedBoxGeometry(1.7, 2.4, 0.16, 2, 0.045), darkBeamMat);
    doorFrame.position.set(-1.15, 1.62, 1.1);
    const doorLeaf = new THREE.Mesh(createRoundedBoxGeometry(1.48, 2.26, 0.12, 2, 0.035), warmTimberMat);
    doorLeaf.position.set(-1.15, 1.58, 1.15);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), knobGoldMat);
    knob.position.set(-0.62, 1.52, 1.23);
    const frontStep = new THREE.Mesh(createRoundedBoxGeometry(1.95, 0.22, 0.68, 2, 0.06), stoneMat);
    frontStep.position.set(-1.15, 0.11, 2.45);
    group.add(doorFrame, doorLeaf, knob, frontStep);

    // Right veranda railing & corner column
    const rightCol = new THREE.Mesh(createRoundedBoxGeometry(0.18, 2.55, 0.18, 2, 0.04), darkBeamMat);
    rightCol.position.set(2.5, 1.72, 2.08);
    rightCol.castShadow = true;
    const railRight = new THREE.Mesh(createRoundedBoxGeometry(2.55, 0.11, 0.11, 2, 0.03), darkBeamMat);
    railRight.position.set(1.22, 1.02, 2.08);
    const railRightLow = new THREE.Mesh(createRoundedBoxGeometry(2.55, 0.08, 0.09, 2, 0.025), warmTimberMat);
    railRightLow.position.set(1.22, 0.72, 2.08);
    group.add(rightCol, railRight, railRightLow);

    // Twin glowing lanterns flanking the porch doorway + potted scalloped mini-pines
    [-2.08, -0.22].forEach((lx) => {
      const lamp = buildPorchLanternMesh(0.92);
      lamp.position.set(lx, 2.24, 2.38);
      group.add(lamp);
    });
    [-2.42, 2.32].forEach((px, pi) => {
      const potted = buildPottedMiniPine(0.84, seed + pi * 7);
      potted.position.set(px, 0.5, 1.85);
      group.add(potted);
    });

    // Tall red brick chimney + snow cap + rising smoke
    const chimney = new THREE.Mesh(createRoundedBoxGeometry(0.76, 2.05, 0.76, 2, 0.06), brickMat);
    chimney.position.set(1.75, 4.45, -1.0);
    chimney.castShadow = true;
    const chSnow = new THREE.Mesh(createRoundedBoxGeometry(0.9, 0.19, 0.9, 2, 0.06), snowMat);
    chSnow.position.set(1.75, 5.52, -1.0);
    group.add(chimney, chSnow);
    addSmokeColumn(1.75, 5.7, -1.0, 4);
    // Hero Lv.2 scale -> ~11.2 x 9.2 footprint, height ~10.5, doorway >= 4.0h
    group.scale.set(2.02, 1.92, 2.02);
  } else {
    // ── LV.3 คฤหาสน์ออนเซ็น (Hero Scale 13.0×10.5, H ~13.5, 0.55u stone plinth + 2-step grand wooden stairs) ──
    group.add(
      createSoftContactShadowMesh(4.45, 3.65, {
        y: CONTACT_SHADOW_DEFAULT_Y / 1.98,
        opacity: 0.35,
      })
    );
    const plinth = new THREE.Mesh(createRoundedBoxGeometry(6.3, 0.28, 5.1, 3, 0.11), stoneMat);
    plinth.position.y = 0.14;
    plinth.receiveShadow = true;
    group.add(plinth);
    const lv3StepUpper = new THREE.Mesh(createRoundedBoxGeometry(2.35, 0.16, 0.38, 2, 0.04), warmTimberMat);
    lv3StepUpper.position.set(-0.35, 0.19, 2.58);
    lv3StepUpper.castShadow = true;
    const lv3StepLower = new THREE.Mesh(createRoundedBoxGeometry(2.52, 0.12, 0.42, 2, 0.035), darkBeamMat);
    lv3StepLower.position.set(-0.35, 0.06, 2.88);
    lv3StepLower.castShadow = true;
    group.add(lv3StepUpper, lv3StepLower);

    // Organic foundation rocks framing manor corners
    [
      [-3.05, -2.42, 0.48],
      [3.02, -2.4, 0.45],
      [-3.02, 2.42, 0.44],
      [2.1, 2.42, 0.38],
    ].forEach(([rx, rz, rad], ri) => {
      const rock = createOrganicRock(rad, seed + 40 + ri * 9, { snowCap: true });
      rock.position.set(rx, -0.02, rz);
      group.add(rock);
    });

    // Ground floor wide half-timbered hall (raised slightly for generous character-scale grand doorway)
    const floor1 = new THREE.Mesh(createRoundedBoxGeometry(5.1, 2.48, 3.85, 3, 0.09), wallWoodMat);
    floor1.position.set(-0.35, 1.63, -0.22);
    floor1.castShadow = true;
    floor1.receiveShadow = true;
    group.add(floor1);

    addHalfTimberFrame(group, {
      cx: -0.35,
      cy: 1.63,
      cz: -0.22,
      w: 5.06,
      h: 2.48,
      d: 3.82,
      beamMat: darkBeamMat,
      includeDiagonals: true,
    });

    // First-tier wide overhanging snow roof with crystal icicles
    const lowerRoof = createSnowRoofOverhang(6.15, 4.78, 0.39, {
      roofColorHex: cleanRoofHex,
      includeIcicles: true,
      seed: seed + 51,
    });
    lowerRoof.position.set(-0.35, 2.82, -0.22);
    group.add(lowerRoof);

    // Second-story half-timbered hall + upper steep overhanging snow roof with icicles
    const floor2 = new THREE.Mesh(createRoundedBoxGeometry(4.2, 1.9, 3.12, 3, 0.08), wallWoodMat);
    floor2.position.set(-0.35, 3.9, -0.35);
    floor2.castShadow = true;
    group.add(floor2);

    addHalfTimberFrame(group, {
      cx: -0.35,
      cy: 3.9,
      cz: -0.35,
      w: 4.16,
      h: 1.9,
      d: 3.1,
      beamMat: darkBeamMat,
      includeDiagonals: true,
    });

    const upperRoof = createSnowRoofOverhang(5.28, 4.05, 0.72, {
      roofColorHex: cleanRoofHex,
      includeIcicles: true,
      seed: seed + 63,
    });
    upperRoof.position.set(-0.35, 4.8, -0.35);
    group.add(upperRoof);

    // Upper floor wooden balcony with carved LatheGeometry balustrade & snow-dusted rail
    const balcFloor = new THREE.Mesh(createRoundedBoxGeometry(3.6, 0.18, 1.02, 2, 0.05), darkBeamMat);
    balcFloor.position.set(-0.35, 3.06, 1.56);
    const balcRail = new THREE.Mesh(createRoundedBoxGeometry(3.6, 0.11, 0.12, 2, 0.035), warmTimberMat);
    balcRail.position.set(-0.35, 3.7, 2.02);
    const balcRailSnow = new THREE.Mesh(createRoundedBoxGeometry(3.52, 0.07, 0.14, 2, 0.03), snowMat);
    balcRailSnow.position.set(-0.35, 3.78, 2.02);
    group.add(balcFloor, balcRail, balcRailSnow);

    const balusterGeo = getCachedSharedGeometry('manor_carved_baluster', () =>
      createLatheGeometry(
        [
          [0.045, 0.0],
          [0.055, 0.08],
          [0.032, 0.22],
          [0.062, 0.34],
          [0.032, 0.48],
          [0.05, 0.62],
        ],
        10
      )
    );
    for (let bi = 0; bi < 9; bi++) {
      const bx = -2.02 + (bi / 8) * 3.34;
      const baluster = new THREE.Mesh(balusterGeo, darkBeamMat);
      baluster.position.set(bx, 3.12, 2.02);
      group.add(baluster);
    }

    // Grand double wooden doorway (>= 2.5w x 3.34h after 1.43x/1.38x scale) + wide stone steps
    const grandDoor = new THREE.Mesh(createRoundedBoxGeometry(1.76, 2.42, 0.16, 2, 0.045), darkBeamMat);
    grandDoor.position.set(-0.35, 1.62, 1.72);
    const grandDoorLeaf = new THREE.Mesh(createRoundedBoxGeometry(1.54, 2.26, 0.12, 2, 0.035), warmTimberMat);
    grandDoorLeaf.position.set(-0.35, 1.58, 1.76);
    const porticoStep = new THREE.Mesh(createRoundedBoxGeometry(2.15, 0.22, 0.82, 2, 0.06), stoneMat);
    porticoStep.position.set(-0.35, 0.12, 2.55);
    group.add(grandDoor, grandDoorLeaf, porticoStep);

    // Large warm glowing multi-pane windows across both stories
    [
      { x: -1.9, y: 1.68, z: 1.72, w: 1.04, h: 1.08 },
      { x: 1.2, y: 1.68, z: 1.72, w: 1.04, h: 1.08 },
      { x: -1.42, y: 3.98, z: 1.23, w: 0.96, h: 1.02 },
      { x: -0.35, y: 3.98, z: 1.23, w: 1.04, h: 1.12 },
      { x: 0.72, y: 3.98, z: 1.23, w: 0.96, h: 1.02 },
    ].forEach(({ x, y, z, w, h }) => {
      const win = new THREE.Mesh(createRoundedBoxGeometry(w, h, 0.11, 2, 0.03), windowMat);
      win.position.set(x, y, z);
      group.add(win);
    });

    // Illuminated owner crest plaque & roof-peak crystal lantern orb + twin porch lanterns
    const crestPlate = new THREE.Mesh(
      createRoundedBoxGeometry(1.68, 0.36, 0.12, 2, 0.05),
      getCachedToonMaterial('manor_crest_gold', {
        color: '#fde047',
        emissive: '#f59e0b',
        emissiveIntensity: 0.85,
        outline: true,
        outlineThickness: 0.0028,
      })
    );
    crestPlate.position.set(-0.35, 2.74, 1.88);
    group.add(crestPlate);

    const crestOrb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 0),
      getCachedToonMaterial('manor_crest_orb', {
        color: '#ffe08a',
        emissive: '#ff9d3b',
        emissiveIntensity: 1.05,
        outline: true,
        outlineThickness: 0.0028,
      })
    );
    crestOrb.position.set(-0.35, 7.02, -0.35);
    glowAccent = crestOrb;
    group.add(crestOrb);

    [-1.4, 0.7].forEach((lx) => {
      const lamp = buildPorchLanternMesh(0.96);
      lamp.position.set(lx, 2.45, 1.98);
      group.add(lamp);
    });

    // Cute Snowman greeting guests in front of the manor
    const manorSnowman = buildManorSnowmanMesh();
    manorSnowman.position.set(-2.15, 0.4, 2.02);
    manorSnowman.rotation.y = 0.35;
    group.add(manorSnowman);

    // Private Side Mini-Onsen Stone Bath ringed with organic rocks + aqua #8be0e8 water + rising steam!
    const miniOnsenWater = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.72, 0.18, 16),
      getCachedToonMaterial('onsen_water_8be0e8', {
        color: '#8be0e8',
        emissive: '#4ec5d6',
        emissiveIntensity: 0.28,
        outline: false,
        transparent: true,
        opacity: 0.9,
      })
    );
    miniOnsenWater.position.set(2.58, 0.56, 0.45);
    group.add(miniOnsenWater);

    for (let r = 0; r < 8; r++) {
      const ang = (r / 8) * Math.PI * 2;
      const miniRock = createOrganicRock(0.24 + (r % 2) * 0.05, seed + 90 + r, { snowCap: true });
      miniRock.position.set(2.58 + Math.cos(ang) * 0.82, 0.36, 0.45 + Math.sin(ang) * 0.78);
      group.add(miniRock);
    }

    const onsenFence = new THREE.Mesh(createRoundedBoxGeometry(0.14, 1.35, 2.1, 2, 0.03), warmTimberMat);
    onsenFence.position.set(3.08, 1.05, -0.4);
    group.add(onsenFence);

    // Rising Onsen steam + brick chimney smoke
    addSmokeColumn(2.58, 1.02, 0.45, 3);
    const chimney = new THREE.Mesh(createRoundedBoxGeometry(0.76, 1.8, 0.76, 2, 0.06), brickMat);
    chimney.position.set(-1.95, 5.75, -0.85);
    chimney.castShadow = true;
    const chSnow = new THREE.Mesh(createRoundedBoxGeometry(0.9, 0.18, 0.9, 2, 0.06), snowMat);
    chSnow.position.set(-1.95, 6.68, -0.85);
    group.add(chimney, chSnow);
    addSmokeColumn(-1.95, 6.85, -0.85, 3);
    // Hero Lv.3 scale -> ~13.0 x 10.5 footprint, height ~13.5, doorway >= 4.2h
    group.scale.set(2.06, 1.98, 2.06);
  }

  return { group, smokePuffs, glowAccent };
}

/**
 * Builds the Hokkaido Real Estate Booth at (-11.0, -23.0), rotY: +0.12.
 * Features dark oak posts, painted honey-wood walls, thick overhanging snow gable roof w/ icicles,
 * hanging wooden house-emblem sign, hand-painted CanvasTexture island map tabletop, and 2 glowing lanterns!
 */
export function buildRealEstateBoothMesh(): {
  group: THREE.Group;
  lanternGlow: THREE.Group;
} {
  const group = new THREE.Group();
  const woodTex = createPaintedWoodTexture();
  const mapTex = createIslandMapCanvasTexture();
  const stonePair = getProceduralTexturePair('cobble_snow');

  const stoneMat = getCachedToonMaterial('booth_stone_base', {
    color: stonePair.map ? '#ffffff' : '#9aa4b2',
    map: stonePair.map,
    outline: true,
    outlineThickness: 0.0034,
  });
  const warmWood = getCachedToonMaterial('booth_wood_honey', {
    color: woodTex ? '#ffffff' : '#b97c4c',
    map: woodTex,
    outline: true,
    outlineThickness: 0.0036,
  });
  const darkOak = getCachedToonMaterial('booth_wood_dark_oak', {
    color: '#56351e',
    outline: true,
    outlineThickness: 0.0036,
  });
  const plaqueCreamMat = getCachedToonMaterial('booth_emblem_cream', {
    color: '#fef0c7',
    emissive: '#f59e0b',
    emissiveIntensity: 0.25,
    outline: true,
    outlineThickness: 0.003,
  });
  const roofTerracottaMat = getCachedToonMaterial('booth_emblem_roof', {
    color: '#b8533c',
    outline: true,
    outlineThickness: 0.003,
  });
  const mapMat = getCachedToonMaterial('booth_island_map_tex', {
    color: mapTex ? '#ffffff' : '#f6e7c8',
    map: mapTex,
    outline: false,
  });

  // Soft radial contact shadow + rounded cobblestone platform + organic corner rocks
  group.add(
    createSoftContactShadowMesh(2.65, 2.25, {
      y: CONTACT_SHADOW_DEFAULT_Y / 1.82,
      opacity: 0.34,
    })
  );
  const base = new THREE.Mesh(createRoundedBoxGeometry(3.48, 0.28, 2.86, 3, 0.1), stoneMat);
  base.position.y = 0.13;
  base.receiveShadow = true;
  group.add(base);

  [
    [-1.72, -1.35, 0.32],
    [1.72, -1.32, 0.34],
    [-1.7, 1.35, 0.28],
    [1.7, 1.34, 0.3],
  ].forEach(([rx, rz, rad], ri) => {
    const rock = createOrganicRock(rad, 41 + ri * 7, { snowCap: true });
    rock.position.set(rx, -0.02, rz);
    group.add(rock);
  });

  // Honey-wood reception counter, dark-oak counter top & back wall
  const counter = new THREE.Mesh(createRoundedBoxGeometry(2.75, 0.96, 0.96, 3, 0.06), warmWood);
  counter.position.set(0, 0.72, 0.42);
  counter.castShadow = true;
  counter.receiveShadow = true;
  const counterTop = new THREE.Mesh(createRoundedBoxGeometry(3.0, 0.14, 1.22, 2, 0.04), darkOak);
  counterTop.position.set(0, 1.22, 0.42);
  const backPanel = new THREE.Mesh(createRoundedBoxGeometry(2.85, 2.18, 0.22, 2, 0.05), warmWood);
  backPanel.position.set(0, 1.3, -0.95);
  backPanel.castShadow = true;
  group.add(counter, counterTop, backPanel);

  // 4 dark-oak corner timber posts + upper eaves crossbeam
  [-1.35, 1.35].forEach((px) => {
    [-0.95, 0.95].forEach((pz) => {
      const post = new THREE.Mesh(createRoundedBoxGeometry(0.19, 2.48, 0.19, 2, 0.045), darkOak);
      post.position.set(px, 1.44, pz);
      post.castShadow = true;
      group.add(post);
    });
  });
  const frontBeam = new THREE.Mesh(createRoundedBoxGeometry(2.96, 0.16, 0.16, 2, 0.03), darkOak);
  frontBeam.position.set(0, 2.54, 0.95);
  group.add(frontBeam);

  // Thick overhanging snow gable roof w/ snow blobs & crystal icicles
  const boothRoof = createSnowRoofOverhang(3.92, 3.22, 0.68, {
    roofColorHex: '#9a3412',
    includeIcicles: true,
    seed: 41,
  });
  boothRoof.position.set(0, 2.56, 0);
  group.add(boothRoof);

  // Hanging carved wooden house-shaped signboard under front gable
  const emblemGroup = new THREE.Group();
  const emblemBase = new THREE.Mesh(createRoundedBoxGeometry(0.76, 0.52, 0.12, 2, 0.03), plaqueCreamMat);
  const emblemRoof = new THREE.Mesh(createGableRoofGeometry(0.94, 0.44, 0.15, 0.02, 0.02), roofTerracottaMat);
  emblemRoof.position.y = 0.22;
  const emblemWin = new THREE.Mesh(
    createRoundedBoxGeometry(0.24, 0.22, 0.03, 2, 0.01),
    getCachedToonMaterial('sign_house_plaque_win', {
      color: '#ffe08a',
      emissive: '#ff9d3b',
      emissiveIntensity: 0.85,
      outline: false,
      warmEmissiveRole: 'window',
    })
  );
  emblemWin.position.set(0, -0.02, 0.065);
  emblemGroup.add(emblemBase, emblemRoof, emblemWin);
  emblemGroup.position.set(0, 2.66, 1.56);
  group.add(emblemGroup);

  // Hand-painted CanvasTexture Island Map spread across the reception tabletop + tiny pins (outline: false)
  const mapBoard = new THREE.Mesh(createRoundedBoxGeometry(1.72, 0.045, 0.88, 2, 0.012), mapMat);
  mapBoard.position.set(0, 1.31, 0.44);
  mapBoard.rotation.y = -0.05;
  group.add(mapBoard);

  [
    [-0.42, 0.34, '#ef4444'],
    [-0.08, 0.32, '#10b981'],
    [0.26, 0.35, '#f59e0b'],
  ].forEach(([mx, mz, hex]) => {
    const pinMat = getCachedToonMaterial(`map_pin_${hex}`, {
      color: hex as string,
      outline: false,
    });
    const pin = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.17, 6), pinMat);
    pin.position.set(mx as number, 1.41, mz as number);
    group.add(pin);
  });

  // 2 warm glowing golden-orange hanging lanterns flanking both front posts!
  const leftLantern = buildPorchLanternMesh(1.0);
  leftLantern.position.set(-1.35, 2.22, 1.24);
  const lanternGlow = buildPorchLanternMesh(1.0);
  lanternGlow.position.set(1.35, 2.22, 1.24);
  group.add(leftLantern, lanternGlow);

  // Hero Real Estate Booth scale -> ~6.4 x 5.26 footprint, H ~6.8 (halfW: 3.2, halfD: 2.6)
  group.scale.set(1.84, 1.82, 1.84);

  return { group, lanternGlow };
}

export interface WinterFountainPlazaRig {
  group: THREE.Group;
  animate: (elapsed: number) => void;
}

/**
 * Builds the Winter Fountain Plaza at (+18.5, +23.5), rotY: -0.30.
 * Features a 2-tier octagonal stone plinth + LatheGeometry snow-rimmed basin,
 * clear animated azure water with concentric ripple rings & spray droplets,
 * 2 curved timber benches, and 2 Otaru glowing gas streetlamps.
 */
export function buildWinterFountainPlazaMesh(): WinterFountainPlazaRig {
  const group = new THREE.Group();
  const stoneMat = createProceduralMaterial('cobble_snow', { variationSeed: 81 });
  const warmWood = createProceduralMaterial('wood_warm', { variationSeed: 82 });
  const darkWood = createProceduralMaterial('wood_dark', { variationSeed: 83 });
  const snowMat = createHokkaidoSnowMaterial(84);
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x1b332d,
    metalness: 0.58,
    roughness: 0.38,
  });

  // Soft radial contact shadow + 2-tier octagonal stone plinth
  group.add(
    createSoftContactShadowMesh(4.25, 4.25, {
      y: CONTACT_SHADOW_DEFAULT_Y / 1.7,
      opacity: 0.34,
    })
  );
  const plinthLower = new THREE.Mesh(new THREE.CylinderGeometry(3.35, 3.65, 0.24, 8), stoneMat);
  plinthLower.position.y = 0.12;
  plinthLower.receiveShadow = true;
  const plinthUpper = new THREE.Mesh(new THREE.CylinderGeometry(2.45, 2.7, 0.26, 8), stoneMat);
  plinthUpper.position.y = 0.36;
  plinthUpper.receiveShadow = true;
  group.add(plinthLower, plinthUpper);

  // Carved LatheGeometry stone basin + snow rim + tiered central pedestal
  const basinGeo = createLatheGeometry(
    [
      [0.0, 0.0],
      [1.65, 0.0],
      [2.05, 0.22],
      [2.18, 0.72],
      [2.02, 0.82],
      [1.82, 0.72],
      [1.76, 0.28],
      [0.0, 0.24],
    ],
    16
  );
  const basin = new THREE.Mesh(basinGeo, stoneMat);
  basin.position.y = 0.46;
  basin.castShadow = true;
  basin.receiveShadow = true;

  const rimSnow = new THREE.Mesh(new THREE.TorusGeometry(2.04, 0.14, 8, 24), snowMat);
  rimSnow.rotation.x = Math.PI / 2;
  rimSnow.position.y = 1.24;

  const spireGeo = createLatheGeometry(
    [
      [0.0, 0.0],
      [0.62, 0.0],
      [0.42, 0.45],
      [0.32, 0.95],
      [0.92, 1.25],
      [0.98, 1.42],
      [0.72, 1.4],
      [0.24, 1.3],
      [0.18, 1.95],
      [0.44, 2.15],
      [0.48, 2.26],
      [0.12, 2.24],
      [0.0, 2.45],
    ],
    16
  );
  const spire = new THREE.Mesh(spireGeo, stoneMat);
  spire.position.y = 0.68;
  spire.castShadow = true;
  group.add(basin, rimSnow, spire);

  // Translucent azure water pool (no outline on liquid water)
  const waterMat = createStylizedToonMaterial({
    color: 0x4cb7e8,
    emissive: 0x1b8bc2,
    emissiveIntensity: 0.35,
    outline: false,
    transparent: true,
    opacity: 0.88,
  });
  const waterDisk = new THREE.Mesh(new THREE.CylinderGeometry(1.86, 1.82, 0.16, 24), waterMat);
  waterDisk.position.y = 1.02;
  group.add(waterDisk);

  // Animated concentric water ripple rings (no outline)
  const rippleRings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number }> = [];
  for (let r = 0; r < 3; r++) {
    const rMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    setMaterialOutline(rMat, false);
    const rMesh = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 24), rMat);
    rMesh.rotation.x = -Math.PI / 2;
    rMesh.position.y = 1.12;
    group.add(rMesh);
    rippleRings.push({ mesh: rMesh, mat: rMat, phase: r * 0.33 });
  }

  // Animated fountain water spray droplets arcing down from the top spout (no outline)
  const dropMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
  });
  setMaterialOutline(dropMat, false);
  const sprayDrops: Array<{ mesh: THREE.Mesh; angle: number; phase: number }> = [];
  for (let d = 0; d < 12; d++) {
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.065, 6, 6), dropMat);
    group.add(drop);
    sprayDrops.push({
      mesh: drop,
      angle: (d / 12) * Math.PI * 2,
      phase: (d % 4) * 0.25,
    });
  }

  // 2 curved-feel timber benches flanking the fountain (rounded cushions + backrest)
  [-1, 1].forEach((side) => {
    const bench = new THREE.Group();
    const seat = new THREE.Mesh(createRoundedBoxGeometry(1.95, 0.16, 0.56, 2, 0.05), warmWood);
    seat.position.y = 0.5;
    seat.castShadow = true;
    const back = new THREE.Mesh(createRoundedBoxGeometry(1.95, 0.44, 0.12, 2, 0.04), warmWood);
    back.position.set(0, 0.84, -0.24);
    back.rotation.x = -0.14;
    [-0.75, 0.75].forEach((lx) => {
      const leg = new THREE.Mesh(createRoundedBoxGeometry(0.14, 0.48, 0.46, 2, 0.03), darkWood);
      leg.position.set(lx, 0.24, 0);
      bench.add(leg);
    });
    const benchSnow = new THREE.Mesh(createRoundedBoxGeometry(0.65, 0.07, 0.2, 2, 0.03), snowMat);
    benchSnow.position.set(0.55 * side, 0.6, 0.08);
    bench.add(seat, back, benchSnow);

    const bAngle = side * 0.65;
    bench.position.set(Math.sin(bAngle) * 3.95, 0.02, Math.cos(bAngle) * 3.95);
    bench.rotation.y = bAngle + Math.PI;
    group.add(bench);
  });

  // 2 Otaru glowing gas streetlamps flanking the plaza
  [-1, 1].forEach((side) => {
    const lampPost = new THREE.Group();
    const basePlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 0.34, 8), ironMat);
    basePlinth.position.y = 0.17;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.095, 3.15, 8), ironMat);
    pole.position.y = 1.75;
    pole.castShadow = true;
    const lanternHead = buildPorchLanternMesh(1.35);
    lanternHead.position.y = 3.55;
    const snowHat = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.16, 8), snowMat);
    snowHat.position.y = 4.02;
    lampPost.add(basePlinth, pole, lanternHead, snowHat);
    lampPost.position.set(side * 3.65, 0, -1.55);
    group.add(lampPost);
  });

  convertGroupToStylizedToon(group, { outline: false });
  // Hero Grand Winter Fountain Plaza scale -> octagonal plinth outer radius r = 6.2 (Circle Collider r: 6.0)
  group.scale.setScalar(1.7);

  return {
    group,
    animate: (elapsed: number) => {
      for (const r of rippleRings) {
        const cyc = (elapsed * 0.55 + r.phase) % 1;
        const sc = 0.65 + cyc * 2.75;
        r.mesh.scale.set(sc, sc, 1);
        r.mat.opacity = (1 - cyc) * 0.68;
      }
      for (const d of sprayDrops) {
        const cyc = (elapsed * 1.15 + d.phase) % 1;
        const rad = 0.14 + cyc * 1.38;
        const y = 3.1 + Math.sin(cyc * Math.PI) * 0.72 - cyc * cyc * 2.02;
        d.mesh.position.set(
          Math.cos(d.angle + elapsed * 0.35) * rad,
          Math.max(1.08, y),
          Math.sin(d.angle + elapsed * 0.35) * rad
        );
      }
    },
  };
}

export interface IslandPierWalkSpec {
  id: 'west_pier' | 'ne_pier' | 'south_fountain_terrace';
  label: string;
  /** Walkable bounds rect extending out over the ocean/bay */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Outward ocean fishing cast unit vector when standing near the pier end */
  castDirX: number;
  castDirZ: number;
  /** Visual structure span */
  visualMinX: number;
  visualMaxX: number;
  visualMinZ: number;
  visualMaxZ: number;
}

/**
 * Shared walkable extensions for the 2 Wooden Fishing Piers (West & NE) and the
 * protruding South Fountain Ocean Overlook Terrace so visual meshes, walk physics,
 * fishing triggers, and automated spatial tests share one single source of truth.
 */
export const ISLAND_PIER_WALK_SPECS: readonly IslandPierWalkSpec[] = [
  {
    id: 'west_pier',
    label: 'ท่าเรือตกปลาตะวันตก',
    minX: -91.2,
    maxX: -77.6,
    minZ: 4.1,
    maxZ: 6.9,
    castDirX: -1,
    castDirZ: 0,
    visualMinX: -92.0,
    visualMaxX: -77.0,
    visualMinZ: 3.3,
    visualMaxZ: 7.7,
  },
  {
    id: 'ne_pier',
    label: 'ท่าเรือตกปลาตะวันออกเฉียงเหนือ',
    minX: 77.6,
    maxX: 91.2,
    minZ: -25.4,
    maxZ: -22.6,
    castDirX: 1,
    castDirZ: 0,
    visualMinX: 77.0,
    visualMaxX: 92.0,
    visualMinZ: -26.2,
    visualMaxZ: -21.8,
  },
  {
    id: 'south_fountain_terrace',
    label: 'ระเบียงชมทะเลลานน้ำพุ',
    minX: -4.4,
    maxX: 4.4,
    minZ: 44.5,
    maxZ: 56.0,
    castDirX: 0,
    castDirZ: 1,
    visualMinX: -5.4,
    visualMaxX: 5.4,
    visualMinZ: 44.5,
    visualMaxZ: 56.8,
  },
];

/**
 * Builds the 2 walkable wooden coastal fishing piers (West Pier near Sapporo Food Market &
 * NE Pier pointing toward the NE Snow Pine Islet) anchored on timber pilings down into
 * `ISLAND_SEA_LEVEL_Y`, with low snow-capped railings (`ignoreCameraCollision = true`),
 * mooring bollards, and warm glowing harbor lanterns.
 */
export function buildIslandFishingPiersMesh(
  seaLevelY = ISLAND_SEA_LEVEL_Y
): { group: THREE.Group; lamps: TownStreetLampRig[] } {
  const group = new THREE.Group();
  group.name = 'island_fishing_piers';
  const lamps: TownStreetLampRig[] = [];

  const woodTex = createPaintedWoodTexture();
  const deckMat = getCachedToonMaterial('pier_wood_deck', {
    color: woodTex ? '#e5bc8f' : '#c68b59',
    map: woodTex,
    outline: false,
  });
  const darkWoodMat = getCachedToonMaterial('pier_wood_piling', {
    color: '#5c3820',
    outline: false,
  });
  const railWoodMat = getCachedToonMaterial('pier_wood_rail', {
    color: '#8f5932',
    outline: false,
  });
  const snowMat = getCachedToonMaterial('pier_snow_cap', {
    color: ROOF_SNOW_WHITE_HEX,
    emissive: '#f4faff',
    emissiveIntensity: 0.1,
    outline: false,
  });
  const lampGlassMat = getCachedToonMaterial('street_dress_lamp_glass', {
    color: '#ffe8a3',
    emissive: '#ffbe55',
    emissiveIntensity: 0.92,
    outline: false,
    warmEmissiveRole: 'lantern',
  });
  const haloTex = getStreetLampHaloTexture();

  const woodenPiers = ISLAND_PIER_WALK_SPECS.filter(
    (p) => p.id === 'west_pier' || p.id === 'ne_pier'
  );
  const pilingHeight = Math.abs(seaLevelY) + 1.4;
  const pilingCenterY = -pilingHeight * 0.5 + 0.08;

  for (const spec of woodenPiers) {
    const pierGroup = new THREE.Group();
    pierGroup.name = spec.id;
    const len = spec.visualMaxX - spec.visualMinX;
    const wid = spec.visualMaxZ - spec.visualMinZ;
    const cx = (spec.visualMinX + spec.visualMaxX) * 0.5;
    const cz = (spec.visualMinZ + spec.visualMaxZ) * 0.5;
    const isWest = spec.castDirX < 0;

    // Main wooden plank deck flush at Y = 0.06
    const deck = new THREE.Mesh(
      createRoundedBoxGeometry(len, 0.24, wid, 2, 0.05),
      deckMat
    );
    deck.position.set(cx, -0.04, cz);
    deck.receiveShadow = true;
    deck.castShadow = true;
    pierGroup.add(deck);

    // Individual raised cross-plank strips for handcrafted Hokkaido pier look
    const plankCount = Math.floor(len / 0.85);
    const plankGeo = getCachedSharedGeometry('pier_plank_strip', () =>
      createRoundedBoxGeometry(0.68, 0.05, 4.18, 1, 0.015)
    );
    for (let i = 0; i < plankCount; i++) {
      const px = spec.visualMinX + 0.5 + i * (len / plankCount);
      const plank = new THREE.Mesh(plankGeo, i % 2 === 0 ? deckMat : railWoodMat);
      plank.position.set(px, 0.085, cz);
      plank.receiveShadow = true;
      pierGroup.add(plank);
    }

    // Timber pilings descending deep below seaLevelY + low rustic side railings (ignoreCameraCollision!)
    const railGroup = new THREE.Group();
    railGroup.userData.ignoreCameraCollision = true;
    const pilingCols = 5;
    const pilingGeo = getCachedSharedGeometry('pier_piling_cyl', () =>
      new THREE.CylinderGeometry(0.22, 0.26, 1, 8)
    );
    const postGeo = getCachedSharedGeometry('pier_rail_post', () =>
      createRoundedBoxGeometry(0.2, 0.96, 0.2, 2, 0.04)
    );
    const postSnowGeo = getCachedSharedGeometry('pier_rail_snow', () => {
      const g = new THREE.SphereGeometry(0.14, 7, 6);
      g.scale(1.05, 0.55, 1.05);
      return g;
    });

    for (let ci = 0; ci < pilingCols; ci++) {
      const t = ci / (pilingCols - 1);
      const px = spec.visualMinX + 0.65 + t * (len - 1.3);
      for (const side of [-1, 1]) {
        const pz = cz + side * (wid * 0.5 - 0.22);
        const piling = new THREE.Mesh(pilingGeo, darkWoodMat);
        piling.scale.set(1, pilingHeight, 1);
        piling.position.set(px, pilingCenterY, pz);
        piling.castShadow = true;
        railGroup.add(piling);

        const post = new THREE.Mesh(postGeo, darkWoodMat);
        post.position.set(px, 0.52, pz);
        post.castShadow = true;
        const snow = new THREE.Mesh(postSnowGeo, snowMat);
        snow.position.set(px, 1.02, pz);
        railGroup.add(post, snow);
      }
    }

    // Horizontal top & mid guard rails along North/South pier sides (ocean end left open for fishing!)
    const sideRailGeo = getCachedSharedGeometry('pier_side_rail_unit', () =>
      createRoundedBoxGeometry(1, 0.12, 0.12, 2, 0.03)
    );
    for (const side of [-1, 1]) {
      const pz = cz + side * (wid * 0.5 - 0.22);
      for (const ry of [0.46, 0.84]) {
        const rail = new THREE.Mesh(sideRailGeo, railWoodMat);
        rail.scale.set(len - 1.2, 1, 1);
        rail.position.set(cx, ry, pz);
        railGroup.add(rail);
      }
    }

    // Glowing Harbor Lantern Post at the outer ocean tip!
    const tipX = isWest ? spec.visualMinX + 0.75 : spec.visualMaxX - 0.75;
    const tipZ = cz + (isWest ? -1 : 1) * (wid * 0.5 - 0.25);
    const lanternPole = new THREE.Mesh(
      createRoundedBoxGeometry(0.18, 3.2, 0.18, 2, 0.04),
      darkWoodMat
    );
    lanternPole.position.set(tipX, 1.64, tipZ);
    lanternPole.castShadow = true;
    const lanternHead = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.44, 6), lampGlassMat);
    lanternHead.position.set(tipX, 3.32, tipZ);
    const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.24, 6), darkWoodMat);
    lanternCap.position.set(tipX, 3.62, tipZ);
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: haloTex,
        color: 0xffd580,
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    sprite.position.set(tipX, 3.32, tipZ);
    sprite.scale.set(3.8, 3.8, 1);
    railGroup.add(lanternPole, lanternHead, lanternCap, sprite);
    lamps.push({ glowSprite: sprite, bulbMat: lampGlassMat });

    // Rope mooring bollard on opposite outer corner
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.62, 10), darkWoodMat);
    bollard.position.set(tipX, 0.36, cz - (isWest ? -1 : 1) * (wid * 0.5 - 0.35));
    railGroup.add(bollard);

    pierGroup.add(railGroup);
    group.add(pierGroup);
  }

  return { group, lamps };
}

export interface IslandPathwaysSpec {
  trackStartX: number;
  trackEndX: number;
  trackWidth: number;
  foodZoneCenter: { x: number; z: number };
  onsenCenter: { x: number; z: number };
  realEstatePos?: { x: number; z: number };
  villageStartX: number;
  villageEndX: number;
  villageRowZ: number;
  cafePos: { x: number; z: number };
  fortunePos: { x: number; z: number };
  questBoardPos: { x: number; z: number };
  fountainPos: { x: number; z: number };
  sportsPlazaX: number;
  sportsCourtyardX?: number;
  lighthousePos?: { x: number; z: number };
}

/**
 * Builds the Hokkaido Winter Ring-Road Island network:
 *  - Rounded-Rectangle Scenic Ring Road encircling the central 7-lane track
 *    at X: -36.5..+36.5, Z: -19.5..+19.5 (cornerRadius = 12.0, width = 4.2, Y = 0.025)
 *  - Smooth curved cobblestone branch roads (width = 3.4, Y = 0.025) connecting
 *    every zone entrance (Food Market, Lighthouse Stairs, Onsen, Real Estate & North Village,
 *    South Lifestyle Semi-Circle, and East 2x2 Sports Park)
 *  - Smooth wooden deck transition aprons only at the Lighthouse stair landing & Sports Park entry
 *  - Strictly `outlineParameters.visible = false` on every road & apron (zero railroad planks!)
 */
export function buildIslandPathwaysMesh(spec: IslandPathwaysSpec): THREE.Group {
  const group = new THREE.Group();
  const cobbleTex = createHandPaintedCobblestoneTexture();
  const woodTex = createPaintedWoodTexture();

  // Opaque alpha-cutout warm limestone boulevard material (depthWrite: true eliminates translucent overlap ghosting!)
  const ribbonMat = getCachedToonMaterial('ring_road_cobble_ribbon', {
    color: cobbleTex ? 0xffffff : 0xcfc6b8,
    map: cobbleTex,
    outline: false,
    transparent: false,
    alphaTest: 0.1,
    depthWrite: true,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const woodBridgeMat = getCachedToonMaterial('ring_road_wood_apron', {
    color: woodTex ? 0xffffff : 0xb97c4c,
    map: woodTex,
    outline: false,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  let ribbonIdx = 0;

  const buildRibbonFromSampledPoints = (
    sampledPts: THREE.Vector3[],
    ribbonWidth: number,
    tileLength: number,
    closed: boolean,
    yOverride?: number
  ) => {
    const count = sampledPts.length;
    if (count < 2) return;
    const halfW = ribbonWidth * 0.5;
    const yHeight = yOverride ?? 0.025 + ribbonIdx * 0.00025;
    ribbonIdx += 1;

    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    let accLen = 0;
    const totalPts = closed ? count + 1 : count;
    for (let i = 0; i < totalPts; i++) {
      const p = sampledPts[i % count];
      if (i > 0) {
        accLen += p.distanceTo(sampledPts[(i - 1) % count]);
      }
      const prev = sampledPts[(i - 1 + count) % count];
      const next = sampledPts[(i + 1) % count];
      const tx = closed
        ? next.x - prev.x
        : i === 0
          ? next.x - p.x
          : i === count - 1
            ? p.x - prev.x
            : next.x - prev.x;
      const tz = closed
        ? next.z - prev.z
        : i === 0
          ? next.z - p.z
          : i === count - 1
            ? p.z - prev.z
            : next.z - prev.z;
      const tLen = Math.hypot(tx, tz) || 1;
      const nx = -tz / tLen;
      const nz = tx / tLen;

      positions.push(
        p.x - nx * halfW,
        yHeight,
        p.z - nz * halfW,
        p.x + nx * halfW,
        yHeight,
        p.z + nz * halfW
      );
      normals.push(0, 1, 0, 0, 1, 0);
      const vCoord = accLen / tileLength;
      uvs.push(0, vCoord, 1, vCoord);

      if (i < totalPts - 1) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);

    const mesh = new THREE.Mesh(geo, ribbonMat);
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    group.add(mesh);
  };

  const addCobblestoneRibbon = (
    controlPoints: ReadonlyArray<[number, number]>,
    ribbonWidth = 3.4,
    tileLength = 3.2,
    yOverride?: number
  ) => {
    if (controlPoints.length < 2) return;
    const pts = controlPoints.map(([x, z]) => new THREE.Vector3(x, 0, z));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.45);
    const totalLen = curve.getLength();
    if (totalLen < 0.6) return;
    const segments = Math.max(10, Math.min(84, Math.ceil(totalLen * 1.4)));
    const sampled: THREE.Vector3[] = [];
    for (let i = 0; i <= segments; i++) {
      sampled.push(curve.getPointAt(i / segments));
    }
    buildRibbonFromSampledPoints(sampled, ribbonWidth, tileLength, false, yOverride);
  };

  // Helper: Rounded Paved Town Square Plaza (matching warm limestone flagstones at Y = 0.022, outline: false)
  const plazaTileTex = createHandPaintedPlazaTileTexture();
  const radialPlazaTex = createHandPaintedRadialPlazaTexture();
  const plazaMat = getCachedToonMaterial('town_paved_plaza_stone', {
    color: plazaTileTex ? 0xffffff : 0xcfc6b8,
    map: plazaTileTex,
    outline: false,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const radialPlazaMat = getCachedToonMaterial('town_radial_fountain_plaza', {
    color: radialPlazaTex ? 0xffffff : 0xd5cdbf,
    map: radialPlazaTex,
    outline: false,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const addRoundedPavedPlaza = (
    cx: number,
    cz: number,
    width: number,
    depth: number,
    cornerR: number,
    yLevel = 0.022
  ) => {
    const hw = width * 0.5;
    const hd = depth * 0.5;
    const r = Math.max(0.5, Math.min(cornerR, hw - 0.5, hd - 0.5));
    const shape = new THREE.Shape();
    shape.moveTo(-hw + r, -hd);
    shape.lineTo(hw - r, -hd);
    shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
    shape.lineTo(hw, hd - r);
    shape.quadraticCurveTo(hw, hd, hw - r, hd);
    shape.lineTo(-hw + r, hd);
    shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
    shape.lineTo(-hw, -hd + r);
    shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
    shape.closePath();

    const geo = new THREE.ShapeGeometry(shape, 10);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
    if (pos && uv) {
      const uvScale = 1 / 4.8;
      for (let i = 0; i < pos.count; i++) {
        uv.setXY(i, (pos.getX(i) + cx) * uvScale, (pos.getZ(i) + cz) * uvScale);
      }
      uv.needsUpdate = true;
    }
    const mesh = new THREE.Mesh(geo, plazaMat);
    mesh.position.set(cx, yLevel, cz);
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    mesh.userData.isPavedPlaza = true;
    group.add(mesh);
  };

  // ── 5 DISTINCT NON-OVERLAPPING PAVED TOWN PLAZAS (ZERO stacked rectangles!) ──
  const villageAvenueZ = -26.5;
  const northWestHubX =
    spec.realEstatePos?.x ?? Math.max(spec.onsenCenter.x + 14.0, spec.villageStartX - 12.5);

  // Plaza 1: Onsen Welcome Courtyard (clean rounded stone court in front of 2-Tier Onsen)
  addRoundedPavedPlaza(spec.onsenCenter.x + 2.0, -25.8, 15.5, 9.5, 4.2, 0.0222);

  // Plaza 2: NE Cliff Villa Forecourt (clean stone terrace linking Nordic Tower, Alpine Conservatory & NE Pier)
  addRoundedPavedPlaza(62.5, -27.5, 13.5, 12.0, 4.6, 0.0222);

  // Plaza 3: South Semi-Circular Stepped Radial Fountain Plaza on X = 0 + Protruding Stone Ocean Overlook Terrace!
  const fountainCx = spec.fountainPos.x;
  const fountainCz = spec.fountainPos.z;
  const semiPlazaShape = new THREE.Shape();
  // Semi-circle curving South (in ShapeGeometry rotated -PI/2, shape -Y maps to world +Z South!)
  const semiRadius = 16.0;
  semiPlazaShape.moveTo(-semiRadius, 0);
  semiPlazaShape.absarc(0, 0, semiRadius, Math.PI, Math.PI * 2, false);
  semiPlazaShape.lineTo(-semiRadius, 0);
  semiPlazaShape.closePath();
  const semiGeo = new THREE.ShapeGeometry(semiPlazaShape, 36);
  semiGeo.rotateX(-Math.PI / 2);
  const sPos = semiGeo.getAttribute('position') as THREE.BufferAttribute;
  const sUv = semiGeo.getAttribute('uv') as THREE.BufferAttribute;
  if (sPos && sUv) {
    for (let i = 0; i < sPos.count; i++) {
      sUv.setXY(
        i,
        0.5 + sPos.getX(i) / (semiRadius * 2),
        0.5 + sPos.getZ(i) / (semiRadius * 2)
      );
    }
    sUv.needsUpdate = true;
  }
  const semiPlazaMesh = new THREE.Mesh(semiGeo, radialPlazaMat);
  semiPlazaMesh.position.set(fountainCx, 0.0226, fountainCz - 7.5);
  semiPlazaMesh.receiveShadow = true;
  semiPlazaMesh.renderOrder = 1;
  semiPlazaMesh.userData.isPavedPlaza = true;
  group.add(semiPlazaMesh);

  // Protruding Stone Ocean Overlook Terrace jutting cleanly over the curved South Bay cliff (X: -5.4..+5.4, Z: +45..+56.8)
  const stoneParapetMat = getCachedToonMaterial('south_terrace_stone_wall', {
    color: '#c4bbb0',
    outline: false,
  });
  const stoneCliffFoundationMat = getCachedToonMaterial('island_coastal_cliff_rock', {
    color: ISLAND_CLIFF_ROCK_HEX,
    emissive: '#223149',
    emissiveIntensity: 0.14,
    outline: false,
  });
  const snowTrimMat = getCachedToonMaterial('street_dress_snow', {
    color: ROOF_SNOW_WHITE_HEX,
    emissive: '#f4faff',
    emissiveIntensity: 0.1,
    outline: false,
  });
  const terraceGroup = new THREE.Group();
  terraceGroup.name = 'south_fountain_ocean_terrace';
  const terraceDeck = new THREE.Mesh(
    createRoundedBoxGeometry(10.8, 0.24, 12.2, 2, 0.06),
    plazaMat
  );
  terraceDeck.position.set(fountainCx, -0.05, 50.8);
  terraceDeck.receiveShadow = true;
  const terraceFoundationH = Math.abs(ISLAND_SEA_LEVEL_Y) + 1.0;
  const terraceFoundation = new THREE.Mesh(
    createRoundedBoxGeometry(11.4, terraceFoundationH, 12.6, 2, 0.12),
    stoneCliffFoundationMat
  );
  terraceFoundation.position.set(fountainCx, -terraceFoundationH * 0.5 - 0.12, 50.9);
  terraceFoundation.receiveShadow = true;
  terraceGroup.add(terraceDeck, terraceFoundation);

  // Sculpted warm-limestone parapet railings along East & West flanks of terrace (front Z=+56.8 open for ocean fishing!)
  const terraceRailGroup = new THREE.Group();
  terraceRailGroup.userData.ignoreCameraCollision = true;
  [-5.1, 5.1].forEach((rx) => {
    const wall = new THREE.Mesh(
      createRoundedBoxGeometry(0.55, 0.72, 11.4, 2, 0.08),
      stoneParapetMat
    );
    wall.position.set(fountainCx + rx, 0.42, 50.8);
    wall.castShadow = true;
    const capSnow = new THREE.Mesh(
      createRoundedBoxGeometry(0.62, 0.14, 11.5, 2, 0.05),
      snowTrimMat
    );
    capSnow.position.set(fountainCx + rx, 0.82, 50.8);
    const pillar = new THREE.Mesh(
      createRoundedBoxGeometry(0.82, 1.15, 0.82, 2, 0.08),
      stoneParapetMat
    );
    pillar.position.set(fountainCx + rx, 0.62, 56.3);
    pillar.castShadow = true;
    const tipLamp = buildPorchLanternMesh(0.95);
    tipLamp.position.set(fountainCx + rx, 1.48, 56.3);
    terraceRailGroup.add(wall, capSnow, pillar, tipLamp);
  });
  // Curved warm-limestone terrace rim curb framing the semi-circular Fountain Plaza edge
  for (let ai = 0; ai < 12; ai++) {
    const a = 0.16 + (ai / 11) * (Math.PI - 0.32);
    const sx = fountainCx + Math.cos(a) * (semiRadius - 0.35);
    const sz = fountainCz - 7.5 + Math.sin(a) * (semiRadius - 0.35);
    if (Math.abs(sx - fountainCx) < 5.3 && sz > 43.0) continue;
    const curbBlock = new THREE.Mesh(
      createRoundedBoxGeometry(2.3, 0.55, 0.52, 2, 0.08),
      stoneParapetMat
    );
    curbBlock.position.set(sx, 0.3, sz);
    curbBlock.rotation.y = Math.PI / 2 - a;
    curbBlock.castShadow = true;
    terraceRailGroup.add(curbBlock);
  }
  terraceGroup.add(terraceRailGroup);
  group.add(terraceGroup);

  // Plaza 4: West Sapporo Food Market Forecourt neatly bridging West Ring Road into the 24x19 Market Deck
  addRoundedPavedPlaza(-43.8, -1.0, 11.0, 14.5, 3.8, 0.0222);

  // Plaza 5: East Grand Sports Park Courtyard framing the Ice Monument & all 4 sports courts (zero redundant overlay ribbons!)
  const courtyardX = spec.sportsCourtyardX ?? 58.5;
  addRoundedPavedPlaza(courtyardX - 0.8, 0, 34.5, 36.5, 10.5, 0.0222);

  // ── CLEAN ROAD HIERARCHY (Main Boulevards at Y = 0.030–0.032 cleanly occlude branch junctions at Y = 0.025–0.028!) ──
  // 1. Primary Capsule Scenic Ring Road around the Rounded 7-Lane Track (top priority Y = 0.032)
  const ringHalfX = 36.5;
  const ringHalfZ = 19.5;
  const ringR = 16.5;
  const innerX = ringHalfX - ringR; // 20.0
  const innerZ = ringHalfZ - ringR; // 3.0
  const ringPts: THREE.Vector3[] = [];
  const pushEdge = (x0: number, z0: number, x1: number, z1: number, steps: number) => {
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      ringPts.push(new THREE.Vector3(x0 + (x1 - x0) * t, 0, z0 + (z1 - z0) * t));
    }
  };
  const pushArc = (cx: number, cz: number, a0: number, a1: number, steps: number) => {
    for (let i = 0; i < steps; i++) {
      const a = a0 + (a1 - a0) * (i / steps);
      ringPts.push(new THREE.Vector3(cx + Math.cos(a) * ringR, 0, cz + Math.sin(a) * ringR));
    }
  };
  pushEdge(-innerX, -ringHalfZ, innerX, -ringHalfZ, 16);
  pushArc(innerX, -innerZ, -Math.PI / 2, 0, 12);
  pushEdge(ringHalfX, -innerZ, ringHalfX, innerZ, 6);
  pushArc(innerX, innerZ, 0, Math.PI / 2, 12);
  pushEdge(innerX, ringHalfZ, -innerX, ringHalfZ, 16);
  pushArc(-innerX, innerZ, Math.PI / 2, Math.PI, 12);
  pushEdge(-ringHalfX, innerZ, -ringHalfX, -innerZ, 6);
  pushArc(-innerX, -innerZ, Math.PI, Math.PI * 1.5, 12);
  buildRibbonFromSampledPoints(ringPts, 5.8, 3.8, true, 0.032);

  // 2. West Boulevard (Ring Road -> Food Market Forecourt edge) & West Fishing Pier Connector
  addCobblestoneRibbon(
    [
      [-ringHalfX + 0.4, -0.8],
      [-38.2, -0.9],
      [-39.8, -1.0],
    ],
    4.6,
    3.2,
    0.028
  );
  addCobblestoneRibbon(
    [
      [-69.0, 5.0],
      [-73.5, 5.4],
      [-78.0, 5.5],
    ],
    3.4,
    2.8,
    0.028
  );

  // 3. NW Lighthouse Boulevard -> Wooden stair landing (-65.5, -39.5)
  const lhPos = spec.lighthousePos ?? { x: -65.5, z: -39.5 };
  const stairFootX = lhPos.x + 12.6;
  const stairFootZ = lhPos.z + 10.4;
  addCobblestoneRibbon(
    [
      [-31.5, -16.8],
      [-43.2, -23.4],
      [stairFootX, stairFootZ],
    ],
    3.8,
    3.2,
    0.028
  );
  const stairLanding = new THREE.Mesh(createRoundedBoxGeometry(4.4, 0.06, 2.5, 2, 0.025), woodBridgeMat);
  stairLanding.position.set(stairFootX - 0.5, 0.032, stairFootZ - 0.4);
  stairLanding.rotation.y = Math.atan2(lhPos.x - stairFootX, lhPos.z - stairFootZ);
  stairLanding.receiveShadow = true;
  group.add(stairLanding);

  // 4. Winding North Village Street (secondary boulevard Y = 0.030, NO underlying grey rectangle!)
  addCobblestoneRibbon(
    [
      [spec.onsenCenter.x + 8.5, villageAvenueZ + 0.2],
      [northWestHubX, villageAvenueZ - 0.4],
      [spec.villageStartX + 10.0, villageAvenueZ + 0.3],
      [spec.villageStartX + 34.0, villageAvenueZ - 0.4],
      [Math.max(spec.villageEndX + 2.0, 53.5), villageAvenueZ + 0.1],
      [57.5, -27.0],
    ],
    5.2,
    3.4,
    0.030
  );
  // NE Pier Connector (NE Villa Forecourt East edge -> NE Fishing Pier)
  addCobblestoneRibbon(
    [
      [68.2, -24.4],
      [73.2, -24.1],
      [78.0, -24.0],
    ],
    3.4,
    2.8,
    0.028
  );
  // 3 Clean North Ring-Road Connector Spokes (trimmed cleanly between Ring Road & North Street/Onsen)
  addCobblestoneRibbon(
    [
      [spec.onsenCenter.x + 4.0, -ringHalfZ + 0.4],
      [spec.onsenCenter.x + 3.0, -20.8],
      [spec.onsenCenter.x + 2.2, -22.2],
    ],
    3.8,
    3.0,
    0.027
  );
  addCobblestoneRibbon(
    [
      [northWestHubX, -ringHalfZ + 0.4],
      [northWestHubX, (-ringHalfZ + villageAvenueZ) * 0.5],
      [northWestHubX, villageAvenueZ + 0.5],
    ],
    3.8,
    3.0,
    0.027
  );
  addCobblestoneRibbon(
    [
      [spec.villageStartX + 24.5, -ringHalfZ + 0.4],
      [spec.villageStartX + 25.0, (-ringHalfZ + villageAvenueZ) * 0.5],
      [spec.villageStartX + 25.5, villageAvenueZ + 0.5],
    ],
    3.8,
    3.0,
    0.027
  );
  // NE Village Street link curving down into East Sports Park Courtyard North edge
  addCobblestoneRibbon(
    [
      [54.5, villageAvenueZ + 0.5],
      [55.8, -22.2],
      [56.0, -17.5],
    ],
    3.8,
    3.0,
    0.027
  );
  // 5 Crisp Stone Entry Walkways starting at North Village Street edge (-28.4) into each staggered house doorway
  const northVillageStagger = [1.8, -2.2, 1.6, -2.2, 1.0];
  const northColSpan = Math.max(8, (spec.villageEndX - spec.villageStartX) / 4);
  for (let ci = 0; ci < northVillageStagger.length; ci++) {
    const plotX = spec.villageStartX + ci * northColSpan;
    const doorEntryZ = spec.villageRowZ + northVillageStagger[ci] + 4.4;
    if (doorEntryZ < villageAvenueZ - 1.4) {
      addCobblestoneRibbon(
        [
          [plotX, villageAvenueZ - 1.8],
          [plotX, (villageAvenueZ - 1.8 + doorEntryZ) * 0.5],
          [plotX, doorEntryZ],
        ],
        2.6,
        2.4,
        0.026
      );
    }
  }

  // 5. South Semi-Circular Fountain Grand Entry Avenue (X = 0) + Clean Sweeping SW & SE Wing Promenades
  addCobblestoneRibbon(
    [
      [fountainCx, ringHalfZ - 0.5],
      [fountainCx, 25.0],
      [fountainCx, fountainCz - 6.8],
    ],
    6.2,
    3.4,
    0.030
  );
  // Sweeping SW Wing Promenade (Ring Road SW -> Pet Café -> Fortune Booth -> Quest Board -> Fountain Plaza West edge)
  addCobblestoneRibbon(
    [
      [-30.0, ringHalfZ - 0.8],
      [-39.5, 24.4],
      [spec.fortunePos.x + 1.5, spec.fortunePos.z - 5.2],
      [spec.questBoardPos.x, spec.questBoardPos.z - 2.6],
      [-14.5, 31.2],
    ],
    4.2,
    3.2,
    0.028
  );
  // Sweeping SE Wing Promenade (Fountain Plaza East edge -> Windmill Bakery -> Japanese Ryokan -> Sports Park South edge)
  addCobblestoneRibbon(
    [
      [14.5, 31.2],
      [19.0, 38.2],
      [35.2, 40.0],
      [46.8, 33.8],
      [49.5, 17.6],
    ],
    4.2,
    3.2,
    0.028
  );
  // Direct SE Ring Road -> Fountain Plaza East-North Link (cleanly clearing Windmill Bakery!)
  addCobblestoneRibbon(
    [
      [27.5, ringHalfZ - 0.8],
      [20.5, 24.8],
      [13.8, 30.6],
    ],
    3.8,
    3.0,
    0.027
  );

  // 6. East Grand Boulevard -> Sports Park Courtyard West edge (+42.0, 0) & smooth wooden bridge deck
  addCobblestoneRibbon(
    [
      [ringHalfX - 0.4, 0],
      [39.5, 0],
      [courtyardX - 16.0, 0],
    ],
    5.0,
    3.2,
    0.029
  );
  const sportsBridgeDeck = new THREE.Mesh(
    createRoundedBoxGeometry(3.8, 0.055, 5.2, 2, 0.02),
    woodBridgeMat
  );
  sportsBridgeDeck.position.set(39.4, 0.033, 0);
  sportsBridgeDeck.receiveShadow = true;
  group.add(sportsBridgeDeck);

  return group;
}

export interface TownStreetLampRig {
  glowSprite: THREE.Sprite;
  bulbMat: THREE.MeshToonMaterial;
}

export interface TownStreetDressingResult {
  group: THREE.Group;
  lamps: TownStreetLampRig[];
  obstacles: IslandObstacle[];
}

let cachedStreetHaloTex: THREE.CanvasTexture | null = null;
function getStreetLampHaloTexture(): THREE.CanvasTexture | null {
  if (cachedStreetHaloTex) return cachedStreetHaloTex;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  if (!c || typeof c.getContext !== 'function') return null;
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx || typeof ctx.createRadialGradient !== 'function') return null;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0.0, 'rgba(255, 224, 138, 0.95)');
  g.addColorStop(0.4, 'rgba(255, 186, 82, 0.45)');
  g.addColorStop(1.0, 'rgba(255, 186, 82, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData = { ...(tex.userData || {}), isCachedSharedTexture: true };
  cachedStreetHaloTex = tex;
  return tex;
}

/**
 * Builds Living Town Street Dressing props for the 164×112 Hokkaido Ring-Road Island
 * using 100% shared/cached geometries & materials for silky 60 FPS on iPad/mobile:
 *  - Warm glowing timber streetlamps (every ~14 units along Ring Road, Village Street & South Plaza)
 *  - Low rustic honey-wood street fences with snow caps
 *  - Wooden town benches facing the Grand Winter Fountain, Central Track, and Ice Monument
 *  - Carved wooden directional signposts at the 4 major Ring Road intersections
 *  - Cute bundled snowmen tucked along street corners with grounded contact shadows
 */
export function buildTownStreetDressingMesh(): TownStreetDressingResult {
  const group = new THREE.Group();
  const lamps: TownStreetLampRig[] = [];
  const obstacles: IslandObstacle[] = [];

  const woodTex = createPaintedWoodTexture();
  const darkWoodMat = getCachedToonMaterial('street_dress_dark_wood', { color: '#5c3820', outline: false });
  const warmWoodMat = getCachedToonMaterial('street_dress_warm_wood', {
    color: woodTex ? '#d8aa7c' : '#b97c4c',
    map: woodTex,
    outline: false,
  });
  const snowMat = getCachedToonMaterial('street_dress_snow', {
    color: ROOF_SNOW_WHITE_HEX,
    emissive: '#f4faff',
    emissiveIntensity: 0.1,
    outline: false,
  });
  const lampGlassMat = getCachedToonMaterial('street_dress_lamp_glass', {
    color: '#ffe8a3',
    emissive: '#ffbe55',
    emissiveIntensity: 0.92,
    outline: false,
    warmEmissiveRole: 'lantern',
  });
  const ironMat = getCachedToonMaterial('street_dress_iron', { color: '#2b3a44', outline: false });
  const scarfRedMat = getCachedToonMaterial('street_dress_scarf_red', { color: '#d9483b', outline: false });
  const scarfBlueMat = getCachedToonMaterial('street_dress_scarf_blue', { color: '#2e86c1', outline: false });
  const carrotMat = getCachedToonMaterial('street_dress_carrot', { color: '#f38c2c', outline: false });
  const coalMat = getCachedToonMaterial('street_dress_coal', { color: '#262b33', outline: false });

  // Cached shared geometries for streetlamps, fences, benches, signposts & snowmen
  const lampBaseGeo = getCachedSharedGeometry('street_lamp_base', () =>
    createRoundedBoxGeometry(0.46, 0.34, 0.46, 2, 0.06)
  );
  const lampPostGeo = getCachedSharedGeometry('street_lamp_post', () =>
    createRoundedBoxGeometry(0.2, 4.1, 0.2, 2, 0.04)
  );
  const lampArmGeo = getCachedSharedGeometry('street_lamp_arm', () =>
    createRoundedBoxGeometry(0.85, 0.16, 0.16, 2, 0.03)
  );
  const lampGlassGeo = getCachedSharedGeometry('street_lamp_glass', () =>
    new THREE.CylinderGeometry(0.24, 0.18, 0.46, 6)
  );
  const lampCapGeo = getCachedSharedGeometry('street_lamp_cap', () =>
    new THREE.ConeGeometry(0.36, 0.26, 6)
  );
  const fencePostGeo = getCachedSharedGeometry('street_fence_post', () =>
    createRoundedBoxGeometry(0.22, 1.05, 0.22, 2, 0.045)
  );
  const fencePostSnowGeo = getCachedSharedGeometry('street_fence_post_snow', () => {
    const g = new THREE.SphereGeometry(0.15, 7, 6);
    g.scale(1.05, 0.52, 1.05);
    return g;
  });
  const fenceRailGeo = getCachedSharedGeometry('street_fence_rail_unit', () =>
    createRoundedBoxGeometry(1.0, 0.14, 0.11, 2, 0.03)
  );
  const benchSeatGeo = getCachedSharedGeometry('street_bench_seat', () =>
    createRoundedBoxGeometry(2.6, 0.18, 0.72, 2, 0.05)
  );
  const benchBackGeo = getCachedSharedGeometry('street_bench_back', () =>
    createRoundedBoxGeometry(2.6, 0.56, 0.15, 2, 0.04)
  );
  const benchLegGeo = getCachedSharedGeometry('street_bench_leg', () =>
    createRoundedBoxGeometry(0.18, 0.6, 0.62, 2, 0.035)
  );
  const signPostGeo = getCachedSharedGeometry('street_sign_post', () =>
    new THREE.CylinderGeometry(0.11, 0.14, 3.1, 8)
  );
  const signArrowGeo = getCachedSharedGeometry('street_sign_arrow', () =>
    createRoundedBoxGeometry(1.55, 0.36, 0.1, 2, 0.03)
  );
  const snowmanBotGeo = getCachedSharedGeometry('street_snowman_bot', () =>
    new THREE.SphereGeometry(0.72, 12, 10)
  );
  const snowmanTopGeo = getCachedSharedGeometry('street_snowman_top', () =>
    new THREE.SphereGeometry(0.5, 12, 10)
  );
  const snowmanScarfGeo = getCachedSharedGeometry('street_snowman_scarf', () =>
    new THREE.TorusGeometry(0.42, 0.1, 7, 14)
  );
  const snowmanNoseGeo = getCachedSharedGeometry('street_snowman_nose', () =>
    new THREE.ConeGeometry(0.08, 0.38, 7)
  );
  const haloTex = getStreetLampHaloTexture();

  // 1. Warm Glowing Timber Streetlamps spaced cleanly along Ring Road, Village Street, NE Villas & South Fountain Plaza
  const lampSpecs: ReadonlyArray<[number, number, number]> = [
    // North Ring Road & Winding Village Street
    [-26.0, -22.8, Math.PI],
    [-12.0, -22.8, Math.PI],
    [2.0, -22.8, Math.PI],
    [16.0, -22.8, Math.PI],
    [30.0, -22.8, Math.PI],
    [44.0, -22.8, Math.PI],
    // South Ring Road & Fountain Plaza Entrance Gateways (X = ±5.8)
    [-28.0, 22.8, 0],
    [-14.0, 22.8, 0],
    [-5.8, 22.8, 0],
    [5.8, 22.8, 0],
    [16.0, 22.8, 0],
    [30.0, 22.8, 0],
    // West & East Ring Road approaches
    [-39.8, -8.0, Math.PI / 2],
    [-39.8, 7.5, Math.PI / 2],
    [39.8, -8.5, -Math.PI / 2],
    [39.8, 8.5, -Math.PI / 2],
    // South Semi-Circular Fountain Rim & NE Cliff Villa Forecourt accents
    [-14.5, 42.5, Math.PI],
    [14.5, 42.5, Math.PI],
    [58.5, -24.5, -Math.PI / 2],
  ];

  lampSpecs.forEach(([lx, lz, rotY], li) => {
    const lamp = new THREE.Group();
    lamp.userData.ignoreCameraCollision = true;
    const base = new THREE.Mesh(lampBaseGeo, darkWoodMat);
    base.position.y = 0.17;
    const post = new THREE.Mesh(lampPostGeo, darkWoodMat);
    post.position.y = 2.15;
    post.castShadow = true;
    const arm = new THREE.Mesh(lampArmGeo, darkWoodMat);
    arm.position.set(0.32, 3.92, 0);
    const glass = new THREE.Mesh(lampGlassGeo, lampGlassMat);
    glass.position.set(0.62, 3.55, 0);
    const cap = new THREE.Mesh(lampCapGeo, ironMat);
    cap.position.set(0.62, 3.86, 0);
    const snowCap = new THREE.Mesh(fencePostSnowGeo, snowMat);
    snowCap.position.set(0.62, 4.0, 0);
    lamp.add(base, post, arm, glass, cap, snowCap);

    lamp.add(createSoftContactShadowMesh(0.75, 0.75, { y: CONTACT_SHADOW_DEFAULT_Y, opacity: 0.28 }));

    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: haloTex,
        color: 0xffd580,
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    sprite.position.set(0.62, 3.55, 0);
    sprite.scale.set(3.8, 3.8, 1);
    lamp.add(sprite);
    lamps.push({ glowSprite: sprite, bulbMat: lampGlassMat });

    lamp.position.set(lx, 0, lz);
    lamp.rotation.y = rotY;
    group.add(lamp);
    obstacles.push({
      id: `town_lamp_${li}`,
      kind: 'circle',
      cx: lx,
      cz: lz,
      radius: 0.34,
      label: 'โคมไฟถนน',
    });
  });

  // 2. Low Rustic Honey-Wood Street Fences framing scenic road shoulders (leaving all plazas & crosswalks open!)
  const fenceRuns: ReadonlyArray<[number, number, number, number]> = [
    // Inner Ring Road north/south shoulders flanking the track (clear of crosswalk |x| < 5)
    [-22.0, -16.2, -7.5, -16.2],
    [7.5, -16.2, 22.0, -16.2],
    [-22.0, 16.2, -7.5, 16.2],
    [7.5, 16.2, 22.0, 16.2],
    // Village Street north scenic divider between Onsen & Booth
    [-22.8, -29.8, -19.2, -29.8],
    // SW & SE rear scenic garden railings (clear of curved wings & coastal gazebos)
    [-40.5, 40.5, -35.5, 40.5],
    [31.5, 43.2, 36.5, 43.2],
  ];

  fenceRuns.forEach(([x0, z0, x1, z1], fi) => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 1.2) return;
    const angle = Math.atan2(-dz, dx);
    const runGroup = new THREE.Group();
    runGroup.userData.ignoreCameraCollision = true;
    runGroup.position.set((x0 + x1) * 0.5, 0, (z0 + z1) * 0.5);
    runGroup.rotation.y = angle;

    const postCount = Math.max(2, Math.round(len / 2.6) + 1);
    for (let pi = 0; pi < postCount; pi++) {
      const px = -len * 0.5 + (pi / (postCount - 1)) * len;
      const post = new THREE.Mesh(fencePostGeo, darkWoodMat);
      post.position.set(px, 0.52, 0);
      post.castShadow = true;
      const cap = new THREE.Mesh(fencePostSnowGeo, snowMat);
      cap.position.set(px, 1.07, 0);
      runGroup.add(post, cap);
    }
    [0.36, 0.74].forEach((ry) => {
      const rail = new THREE.Mesh(fenceRailGeo, warmWoodMat);
      rail.scale.set(len, 1, 1);
      rail.position.set(0, ry, 0);
      rail.castShadow = true;
      runGroup.add(rail);
    });
    group.add(runGroup);
    obstacles.push({
      id: `town_fence_${fi}`,
      kind: 'box',
      cx: (x0 + x1) * 0.5,
      cz: (z0 + z1) * 0.5,
      halfW: len * 0.5 + 0.1,
      halfD: 0.22,
      rotY: angle,
      label: 'รั้วไม้ริมถนน',
    });
  });

  // 3. Wooden Town Benches facing the Track, Centered Grand Winter Fountain (0, +37.5) & East Ice Monument
  const benchSpecs: ReadonlyArray<[number, number, number]> = [
    [-14.5, -15.0, 0],
    [14.5, -15.0, 0],
    [-14.5, 15.0, Math.PI],
    [14.5, 15.0, Math.PI],
    [-9.2, 31.8, 0.62],
    [9.2, 31.8, -0.62],
    [51.5, -3.5, 0.72],
    [51.5, 3.5, 2.42],
  ];
  benchSpecs.forEach(([bx, bz, rotY], bi) => {
    const bench = new THREE.Group();
    bench.userData.ignoreCameraCollision = true;
    const seat = new THREE.Mesh(benchSeatGeo, warmWoodMat);
    seat.position.y = 0.6;
    seat.castShadow = true;
    const back = new THREE.Mesh(benchBackGeo, warmWoodMat);
    back.position.set(0, 0.98, -0.3);
    back.rotation.x = -0.14;
    back.castShadow = true;
    [-1.05, 1.05].forEach((lx) => {
      const leg = new THREE.Mesh(benchLegGeo, darkWoodMat);
      leg.position.set(lx, 0.3, 0);
      bench.add(leg);
    });
    bench.add(seat, back);
    bench.add(createSoftContactShadowMesh(1.5, 0.65, { y: CONTACT_SHADOW_DEFAULT_Y, opacity: 0.28 }));
    bench.position.set(bx, 0, bz);
    bench.rotation.y = rotY;
    group.add(bench);
    obstacles.push({
      id: `town_bench_${bi}`,
      kind: 'box',
      cx: bx,
      cz: bz,
      halfW: 1.32,
      halfD: 0.45,
      rotY,
      label: 'ม้านั่งไม้',
    });
  });

  // 4. Carved Wooden Directional Signposts at the 4 major Ring Road intersections
  const signpostSpecs: ReadonlyArray<[number, number, number]> = [
    [-33.8, -22.2, 0.4],
    [33.8, -22.2, -0.4],
    [-33.8, 22.2, -0.35],
    [34.2, 22.2, 0.35],
  ];
  signpostSpecs.forEach(([sx, sz, rotY], si) => {
    const sign = new THREE.Group();
    sign.userData.ignoreCameraCollision = true;
    const post = new THREE.Mesh(signPostGeo, darkWoodMat);
    post.position.y = 1.55;
    post.castShadow = true;
    const topSnow = new THREE.Mesh(fencePostSnowGeo, snowMat);
    topSnow.position.y = 3.12;
    const arrowA = new THREE.Mesh(signArrowGeo, warmWoodMat);
    arrowA.position.set(0.32, 2.68, 0);
    arrowA.rotation.y = 0.22;
    const arrowB = new THREE.Mesh(signArrowGeo, warmWoodMat);
    arrowB.position.set(-0.28, 2.22, 0);
    arrowB.rotation.y = -0.45;
    sign.add(post, topSnow, arrowA, arrowB);
    sign.add(createSoftContactShadowMesh(0.65, 0.65, { y: CONTACT_SHADOW_DEFAULT_Y, opacity: 0.28 }));
    sign.position.set(sx, 0, sz);
    sign.rotation.y = rotY;
    group.add(sign);
    obstacles.push({
      id: `town_signpost_${si}`,
      kind: 'circle',
      cx: sx,
      cz: sz,
      radius: 0.35,
      label: 'ป้ายบอกทาง',
    });
  });

  // 5. Playful Town Snowmen tucked beside village lawns, South Semi-Circular Plaza & Food Market
  const snowmanSpecs: ReadonlyArray<[number, number, number, number]> = [
    [-10.2, -31.0, 0.25, 1.05],
    [4.5, -28.0, -0.2, 0.95],
    [31.2, -28.2, 0.18, 1.0],
    [-25.2, 27.5, 0.45, 1.05],
    [13.2, 28.5, -0.3, 1.0],
    [-45.2, 6.2, 0.6, 1.1],
  ];
  snowmanSpecs.forEach(([mx, mz, rotY, sc], mi) => {
    const sm = new THREE.Group();
    const bot = new THREE.Mesh(snowmanBotGeo, snowMat);
    bot.scale.set(1.06, 0.92, 1.06);
    bot.position.y = 0.62;
    bot.castShadow = true;
    const top = new THREE.Mesh(snowmanTopGeo, snowMat);
    top.position.y = 1.54;
    top.castShadow = true;
    const scarf = new THREE.Mesh(snowmanScarfGeo, mi % 2 === 0 ? scarfRedMat : scarfBlueMat);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 1.18;
    const nose = new THREE.Mesh(snowmanNoseGeo, carrotMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 1.52, 0.55);
    [-0.16, 0.16].forEach((ex) => {
      const eye = new THREE.Mesh(fencePostSnowGeo, coalMat);
      eye.scale.setScalar(0.35);
      eye.position.set(ex, 1.64, 0.44);
      sm.add(eye);
    });
    sm.add(bot, top, scarf, nose);
    sm.add(createSoftContactShadowMesh(0.95, 0.95, { y: CONTACT_SHADOW_DEFAULT_Y / sc, opacity: 0.30 }));
    sm.position.set(mx, 0, mz);
    sm.rotation.y = rotY;
    sm.scale.setScalar(sc);
    group.add(sm);
    obstacles.push({
      id: `town_snowman_${mi}`,
      kind: 'circle',
      cx: mx,
      cz: mz,
      radius: 0.78 * sc,
      label: 'ตุ๊กตาหิมะ',
    });
  });

  return { group, lamps, obstacles };
}

export type ScenicTownHouseStyle =
  | 'windmill_bakery'
  | 'japanese_ryokan'
  | 'nordic_tower'
  | 'alpine_conservatory';

export interface ScenicTownHouseSpec {
  plotIndex: number;
  id: string;
  style: ScenicTownHouseStyle;
  label: string;
  price: number;
  x: number;
  z: number;
  rotY: number;
  halfW: number;
  halfD: number;
  doorPos: { x: number; z: number };
}

/**
 * 4 Premium Luxury Buyable Village Houses balanced across the island skyline
 * (sourced directly from `SOUTH_LUXURY_HOUSES` in `lib/housing_catalog.ts`):
 *  - SE Curved Fountain Wing: Windmill Bakery & Japanese Ryokan angled 3/4 SW toward the X=0 Fountain Plaza & South Overview Camera
 *  - NE Cliff Villa Quarter: Nordic Stargazer Tower (cobalt spire) & Alpine Conservatory Glass Chalet balancing the NW Lighthouse!
 */
export const SCENIC_TOWN_HOUSES: readonly ScenicTownHouseSpec[] = SOUTH_LUXURY_HOUSES.map((h) => ({
  plotIndex: h.plotIndex,
  id: h.id,
  style: h.style,
  label: h.label,
  price: h.price,
  x: h.x,
  z: h.z,
  rotY: h.rotY,
  halfW: h.halfW,
  halfD: h.halfD,
  doorPos: { x: h.doorPos.x, z: h.doorPos.z },
}));

export interface ScenicTownHousesRig {
  group: THREE.Group;
  obstacles: IslandObstacle[];
  smokePuffs: Array<{ mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number; phase: number }>;
  windmillSails: THREE.Object3D[];
  swayingLanterns: THREE.Object3D[];
}

export interface ScenicLuxuryHouseRig {
  group: THREE.Group;
  obstacle: IslandObstacle;
  smokePuffs: Array<{ mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number; phase: number }>;
  windmillSails: THREE.Object3D[];
  swayingLanterns: THREE.Object3D[];
}

/**
 * Builds a single Hero-Scale Scenic Luxury Villa at local origin (rotated by `spec.rotY`)
 * with an optional Sims-style FOR SALE sign out front when vacant.
 */
export function buildScenicLuxuryHouseMesh(
  spec: ScenicTownHouseSpec,
  opts?: { forSale?: boolean }
): ScenicLuxuryHouseRig {
  const wrapper = new THREE.Group();
  wrapper.name = spec.id;
  const smokePuffs: ScenicTownHousesRig['smokePuffs'] = [];
  const windmillSails: THREE.Object3D[] = [];
  const swayingLanterns: THREE.Object3D[] = [];

  const woodTex = createPaintedWoodTexture();
  const winTex = createGlowingWindowTexture();
  const stonePair = getProceduralTexturePair('cobble_snow');
  const brickPair = getProceduralTexturePair('brick_hokkaido');

  const stoneMat = getCachedToonMaterial('house_stone_plinth', {
    color: stonePair.map ? '#ffffff' : '#9aa4b2',
    map: stonePair.map,
    outline: false,
  });
  const brickMat = getCachedToonMaterial('house_chimney_brick', {
    color: brickPair.map ? '#ffffff' : '#b8533c',
    map: brickPair.map,
    outline: false,
  });
  const warmTimberMat = getCachedToonMaterial('house_timber_honey', {
    color: woodTex ? '#e0b384' : '#b97c4c',
    map: woodTex,
    outline: false,
  });
  const darkOakMat = getCachedToonMaterial('house_beam_dark_oak', {
    color: '#5c3820',
    outline: false,
  });
  const cedarDarkMat = getCachedToonMaterial('scenic_cedar_dark', {
    color: '#462a1a',
    outline: false,
  });
  const snowMat = getCachedToonMaterial('house_snow_trim', {
    color: ROOF_SNOW_WHITE_HEX,
    emissive: '#f4faff',
    emissiveIntensity: 0.11,
    outline: false,
  });
  const windowMat = getCachedToonMaterial('house_window_warm_glow', {
    color: '#fff6d8',
    map: winTex,
    emissive: '#ffbe55',
    emissiveMap: winTex,
    emissiveIntensity: 0.9,
    outline: false,
    warmEmissiveRole: 'window',
  });
  const shojiMat = getCachedToonMaterial('scenic_shoji_warm', {
    color: '#fff6dc',
    emissive: '#ffbe55',
    emissiveIntensity: 0.9,
    outline: false,
    warmEmissiveRole: 'window',
  });
  const conservatoryGlassMat = getCachedToonMaterial('scenic_conservatory_glass', {
    color: '#d9f4ff',
    emissive: '#ffbe55',
    emissiveIntensity: 0.85,
    transparent: true,
    opacity: 0.88,
    outline: false,
    warmEmissiveRole: 'window',
  });
  const chochinRedMat = getCachedToonMaterial('scenic_chochin_red', {
    color: '#f45b5b',
    emissive: '#ff7b3b',
    emissiveIntensity: 0.95,
    outline: false,
    warmEmissiveRole: 'lantern',
  });
  const brassMat = getCachedToonMaterial('house_knob_gold', {
    color: '#facc15',
    emissive: '#d97706',
    emissiveIntensity: 0.35,
    outline: false,
  });
  const smokeGeo = getCachedSharedGeometry('house_smoke_puff_sphere', () =>
    new THREE.SphereGeometry(1, 8, 7)
  );
  const smokeMat = getCachedToonMaterial('scenic_smoke_mat', {
    color: '#f4f9ff',
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    outline: false,
  });

  const addChimneySmoke = (parent: THREE.Group, cx: number, cy: number, cz: number, seed: number) => {
    for (let si = 0; si < 3; si++) {
      const puff = new THREE.Mesh(smokeGeo, smokeMat);
      puff.scale.setScalar(0.18 + si * 0.08);
      puff.position.set(cx, cy + 0.25 + si * 0.42, cz);
      parent.add(puff);
      smokePuffs.push({ mesh: puff, baseX: cx, baseY: cy + 0.22, baseZ: cz, phase: seed + si * 0.33 });
    }
  };

  {
    const houseGroup = new THREE.Group();
    houseGroup.name = `${spec.id}_body`;

    if (spec.style === 'windmill_bakery') {
      // ── 1. SW: Dutch-Alpine Windmill Bakery Cottage (Rose-Burgundy #c04868 + Vanilla Cream #fff5ea) ──
      const wallCreamMat = getCachedToonMaterial('scenic_bakery_cream', {
        color: '#fff5ea',
        map: woodTex,
        outline: false,
      });
      const roseRoofMat = getCachedToonMaterial('scenic_bakery_rose_roof', {
        color: '#c04868',
        outline: false,
      });
      const stripeRoseMat = getCachedToonMaterial('scenic_bakery_stripe_rose', {
        color: '#df5c7e',
        outline: false,
      });
      const stripeCreamMat = getCachedToonMaterial('scenic_bakery_stripe_cream', {
        color: '#fffbf2',
        outline: false,
      });
      const sailClothMat = getCachedToonMaterial('scenic_bakery_sail_cloth', {
        color: '#fef3dc',
        outline: false,
      });

      houseGroup.add(
        createSoftContactShadowMesh(3.45, 2.95, {
          y: CONTACT_SHADOW_DEFAULT_Y / 1.9,
          opacity: 0.34,
        })
      );

      // Raised stone plinth + 2-step wooden front stairs
      const plinth = new THREE.Mesh(createRoundedBoxGeometry(5.1, 0.29, 4.1, 3, 0.09), stoneMat);
      plinth.position.y = 0.145;
      plinth.receiveShadow = true;
      const stepUpper = new THREE.Mesh(createRoundedBoxGeometry(1.75, 0.15, 0.34, 2, 0.04), warmTimberMat);
      stepUpper.position.set(-0.45, 0.19, 2.15);
      const stepLower = new THREE.Mesh(createRoundedBoxGeometry(1.88, 0.11, 0.38, 2, 0.035), darkOakMat);
      stepLower.position.set(-0.45, 0.055, 2.42);
      houseGroup.add(plinth, stepUpper, stepLower);

      // Main cozy cream-plaster bakery cottage body + half-timber frame
      const body = new THREE.Mesh(createRoundedBoxGeometry(3.65, 2.55, 3.2, 3, 0.1), wallCreamMat);
      body.position.set(-0.62, 1.56, -0.05);
      body.castShadow = true;
      body.receiveShadow = true;
      houseGroup.add(body);
      addHalfTimberFrame(houseGroup, {
        cx: -0.62,
        cy: 1.56,
        cz: -0.05,
        w: 3.63,
        h: 2.55,
        d: 3.18,
        beamMat: darkOakMat,
        includeDiagonals: true,
      });

      // Steep Burgundy snow-covered gable roof
      const mainRoof = createSnowRoofOverhang(4.35, 3.88, 0.78, {
        roofColorHex: '#c04868',
        includeIcicles: true,
        seed: 71,
      });
      mainRoof.position.set(-0.62, 2.82, -0.05);
      houseGroup.add(mainRoof);

      // Front Bakery Door + Display Window + Striped Rose-Cream Awning
      const doorFrame = new THREE.Mesh(createRoundedBoxGeometry(1.18, 2.02, 0.15, 2, 0.04), darkOakMat);
      doorFrame.position.set(-1.35, 1.32, 1.56);
      const doorLeaf = new THREE.Mesh(createRoundedBoxGeometry(0.98, 1.88, 0.11, 2, 0.03), roseRoofMat);
      doorLeaf.position.set(-1.35, 1.29, 1.61);
      const doorKnob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), brassMat);
      doorKnob.position.set(-0.98, 1.24, 1.68);
      const displayWin = new THREE.Mesh(createRoundedBoxGeometry(1.42, 1.1, 0.14, 2, 0.03), windowMat);
      displayWin.position.set(0.18, 1.52, 1.58);
      const winSill = new THREE.Mesh(createRoundedBoxGeometry(1.56, 0.14, 0.28, 2, 0.03), warmTimberMat);
      winSill.position.set(0.18, 0.94, 1.66);
      houseGroup.add(doorFrame, doorLeaf, doorKnob, displayWin, winSill);

      // Striped Bakery Awning
      for (let ai = 0; ai < 6; ai++) {
        const stripe = new THREE.Mesh(
          createRoundedBoxGeometry(0.28, 0.08, 0.76, 2, 0.02),
          ai % 2 === 0 ? stripeRoseMat : stripeCreamMat
        );
        stripe.position.set(-0.52 + ai * 0.28, 2.28, 1.88);
        stripe.rotation.x = 0.34;
        stripe.castShadow = true;
        houseGroup.add(stripe);
      }

      // Octagonal Windmill Turret on the right wing + Spinning 4-Blade Sails!
      const turretBase = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 1.12, 1.35, 8), stoneMat);
      turretBase.position.set(1.58, 0.96, -0.15);
      turretBase.castShadow = true;
      const turretMid = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.98, 2.35, 8), wallCreamMat);
      turretMid.position.set(1.58, 2.75, -0.15);
      turretMid.castShadow = true;
      const turretCap = new THREE.Mesh(new THREE.ConeGeometry(1.16, 1.38, 8), roseRoofMat);
      turretCap.position.set(1.58, 4.58, -0.15);
      turretCap.castShadow = true;
      const turretSnow = new THREE.Mesh(new THREE.ConeGeometry(1.12, 0.78, 8), snowMat);
      turretSnow.position.set(1.58, 4.92, -0.15);
      const turretWin = new THREE.Mesh(createRoundedBoxGeometry(0.55, 0.65, 0.12, 2, 0.02), windowMat);
      turretWin.position.set(1.58, 2.45, 0.76);
      houseGroup.add(turretBase, turretMid, turretCap, turretSnow, turretWin);

      // Spinning Windmill Hub & 4 Lattice Sails facing front (+Z)
      const sailHub = new THREE.Group();
      sailHub.position.set(1.58, 3.62, 0.88);
      const hubBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.32, 10), darkOakMat);
      hubBoss.rotation.x = Math.PI / 2;
      sailHub.add(hubBoss);
      for (let bi = 0; bi < 4; bi++) {
        const armGroup = new THREE.Group();
        armGroup.rotation.z = (bi * Math.PI) / 2 + 0.38;
        const spar = new THREE.Mesh(createRoundedBoxGeometry(0.1, 1.75, 0.08, 2, 0.02), darkOakMat);
        spar.position.y = 0.88;
        const sail = new THREE.Mesh(createRoundedBoxGeometry(0.42, 1.25, 0.04, 2, 0.015), sailClothMat);
        sail.position.set(0.24, 1.02, 0.02);
        armGroup.add(spar, sail);
        sailHub.add(armGroup);
      }
      houseGroup.add(sailHub);
      windmillSails.push(sailHub);

      // Chimney + Smoke + Hanging Porch Lantern + Corner Snow Rocks
      const chimney = new THREE.Mesh(createRoundedBoxGeometry(0.56, 1.48, 0.56, 2, 0.05), brickMat);
      chimney.position.set(-1.95, 3.92, -0.75);
      const chimSnow = new THREE.Mesh(createRoundedBoxGeometry(0.68, 0.18, 0.68, 2, 0.06), snowMat);
      chimSnow.position.set(-1.95, 4.68, -0.75);
      houseGroup.add(chimney, chimSnow);
      addChimneySmoke(houseGroup, -1.95, 4.78, -0.75, 0.15);

      const porchLamp = buildPorchLanternMesh(0.75);
      porchLamp.position.set(-1.98, 2.22, 1.85);
      houseGroup.add(porchLamp);

      [[-2.52, 1.82, 0.36], [2.45, -1.78, 0.42], [-2.55, -1.8, 0.38]].forEach(([rx, rz, r], ri) => {
        const rock = createOrganicRock(r, 401 + ri * 9, { snowCap: true });
        rock.position.set(rx, -0.02, rz);
        houseGroup.add(rock);
      });

      houseGroup.scale.set(1.94, 1.9, 1.94);
    } else if (spec.style === 'japanese_ryokan') {
      // ── 2. NW: Traditional Hokkaido Cedar Ryokan (Jade-Mint Tiled Roof #2b6e68 + Shirakawa Plaster #f7f3eb) ──
      const plasterMat = getCachedToonMaterial('scenic_ryokan_plaster', {
        color: '#f7f3eb',
        outline: false,
      });
      const jadeRoofMat = getCachedToonMaterial('scenic_ryokan_jade_roof', {
        color: '#2b6e68',
        outline: false,
      });
      const vermilionMat = getCachedToonMaterial('scenic_ryokan_vermilion', {
        color: '#c94336',
        outline: false,
      });

      houseGroup.add(
        createSoftContactShadowMesh(3.6, 3.0, {
          y: CONTACT_SHADOW_DEFAULT_Y / 1.9,
          opacity: 0.34,
        })
      );

      // Stepped Stone Base + Wrapped Wooden Engawa Veranda
      const basePlinth = new THREE.Mesh(createRoundedBoxGeometry(5.25, 0.3, 4.25, 3, 0.08), stoneMat);
      basePlinth.position.y = 0.15;
      basePlinth.receiveShadow = true;
      const engawaDeck = new THREE.Mesh(createRoundedBoxGeometry(5.05, 0.18, 4.05, 2, 0.05), warmTimberMat);
      engawaDeck.position.y = 0.39;
      engawaDeck.receiveShadow = true;
      const entryStep = new THREE.Mesh(createRoundedBoxGeometry(1.95, 0.16, 0.48, 2, 0.04), stoneMat);
      entryStep.position.set(0, 0.08, 2.28);
      houseGroup.add(basePlinth, engawaDeck, entryStep);

      // Lower Floor Plaster & Cedar Lattice Hall
      const lowerBody = new THREE.Mesh(createRoundedBoxGeometry(4.15, 2.15, 2.95, 3, 0.06), plasterMat);
      lowerBody.position.set(0, 1.54, -0.18);
      lowerBody.castShadow = true;
      lowerBody.receiveShadow = true;
      houseGroup.add(lowerBody);
      addHalfTimberFrame(houseGroup, {
        cx: 0,
        cy: 1.54,
        cz: -0.18,
        w: 4.13,
        h: 2.15,
        d: 2.93,
        beamMat: cedarDarkMat,
        includeDiagonals: false,
      });

      // Glowing Sliding Shoji Lattice Screens along front facade
      [-1.18, 0, 1.18].forEach((sx) => {
        const panel = new THREE.Mesh(createRoundedBoxGeometry(0.96, 1.62, 0.08, 2, 0.02), shojiMat);
        panel.position.set(sx, 1.38, 1.31);
        const hBar = new THREE.Mesh(createRoundedBoxGeometry(0.98, 0.06, 0.1, 2, 0.01), cedarDarkMat);
        hBar.position.set(sx, 1.38, 1.33);
        const vBar = new THREE.Mesh(createRoundedBoxGeometry(0.06, 1.62, 0.1, 2, 0.01), cedarDarkMat);
        vBar.position.set(sx, 1.38, 1.33);
        houseGroup.add(panel, hBar, vBar);
      });

      // Vermilion Engawa Handrail + Corner Pillars
      [-2.35, -1.15, 1.15, 2.35].forEach((px) => {
        const post = new THREE.Mesh(createRoundedBoxGeometry(0.14, 2.15, 0.14, 2, 0.03), cedarDarkMat);
        post.position.set(px, 1.55, 1.85);
        post.castShadow = true;
        houseGroup.add(post);
      });
      [-1.75, 1.75].forEach((rx) => {
        const rail = new THREE.Mesh(createRoundedBoxGeometry(1.22, 0.1, 0.1, 2, 0.025), vermilionMat);
        rail.position.set(rx, 1.02, 1.85);
        houseGroup.add(rail);
      });

      // Lower Tier Jade-Mint Sweeping Eave Skirt Roof + Snow Trim
      const lowerEave = new THREE.Mesh(createRoundedBoxGeometry(5.55, 0.24, 4.65, 3, 0.08), jadeRoofMat);
      lowerEave.position.set(0, 2.68, 0.05);
      lowerEave.castShadow = true;
      const lowerEaveSnow = new THREE.Mesh(createRoundedBoxGeometry(5.45, 0.16, 4.55, 3, 0.07), snowMat);
      lowerEaveSnow.position.set(0, 2.86, 0.05);
      houseGroup.add(lowerEave, lowerEaveSnow);

      // Upper 2nd-Story Ryokan Tea-Room Tower + Curved Irimoya Snow Roof
      const upperBody = new THREE.Mesh(createRoundedBoxGeometry(3.05, 1.48, 2.25, 3, 0.06), plasterMat);
      upperBody.position.set(0, 3.56, -0.15);
      upperBody.castShadow = true;
      const upperShoji = new THREE.Mesh(createRoundedBoxGeometry(1.85, 0.92, 0.08, 2, 0.02), shojiMat);
      upperShoji.position.set(0, 3.58, 0.99);
      const upperRoof = createSnowRoofOverhang(4.25, 3.45, 0.62, {
        roofColorHex: '#2b6e68',
        includeIcicles: true,
        seed: 83,
      });
      upperRoof.position.set(0, 4.26, -0.15);
      // Ornamental ridge beam (Onigawara style)
      const ridgeBeam = new THREE.Mesh(createRoundedBoxGeometry(4.48, 0.18, 0.22, 2, 0.05), cedarDarkMat);
      ridgeBeam.position.set(0, 5.42, -0.15);
      houseGroup.add(upperBody, upperShoji, upperRoof, ridgeBeam);

      // Pair of Swaying Red Paper Chōchin Lanterns flanking the front entrance
      [-1.08, 1.08].forEach((lx) => {
        const lPivot = new THREE.Group();
        lPivot.position.set(lx, 2.52, 1.88);
        const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.28, 6), cedarDarkMat);
        cord.position.y = -0.14;
        const globe = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), chochinRedMat);
        globe.scale.set(0.92, 1.28, 0.92);
        globe.position.y = -0.45;
        const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.08, 8), cedarDarkMat);
        capTop.position.y = -0.22;
        const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.08, 8), cedarDarkMat);
        capBot.position.y = -0.7;
        lPivot.add(cord, globe, capTop, capBot);
        houseGroup.add(lPivot);
        swayingLanterns.push(lPivot);
      });

      // Traditional Japanese Stone Garden Lantern (Tōrō) beside front corner
      const toroPost = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.72, 6), stoneMat);
      toroPost.position.set(2.38, 0.42, 2.15);
      const toroBox = new THREE.Mesh(createRoundedBoxGeometry(0.32, 0.32, 0.32, 2, 0.04), shojiMat);
      toroBox.position.set(2.38, 0.92, 2.15);
      const toroRoof = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.26, 6), stoneMat);
      toroRoof.position.set(2.38, 1.2, 2.15);
      const toroSnow = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.14, 6), snowMat);
      toroSnow.position.set(2.38, 1.28, 2.15);
      houseGroup.add(toroPost, toroBox, toroRoof, toroSnow);

      // Subtle Onsen Steam Chimney on rear corner
      const rearChim = new THREE.Mesh(createRoundedBoxGeometry(0.46, 1.25, 0.46, 2, 0.04), cedarDarkMat);
      rearChim.position.set(-1.55, 4.88, -0.75);
      houseGroup.add(rearChim);
      addChimneySmoke(houseGroup, -1.55, 5.55, -0.75, 0.48);

      houseGroup.scale.set(1.94, 1.88, 1.94);
    } else if (spec.style === 'nordic_tower') {
      // ── 3. SE: Nordic Cobalt-Blue Stargazer Tower House (#2c5d99 roof + Ice-Cream #e6f2fa timber walls) ──
      const nordicWallMat = getCachedToonMaterial('scenic_nordic_wall', {
        color: '#ebf4fc',
        map: woodTex,
        outline: false,
      });
      const cobaltRoofMat = getCachedToonMaterial('scenic_nordic_cobalt_roof', {
        color: '#2c5d99',
        outline: false,
      });
      const honeyOakMat = getCachedToonMaterial('scenic_nordic_honey', {
        color: '#c68b59',
        outline: false,
      });
      const flowerBerryMat = getCachedToonMaterial('scenic_nordic_flower', {
        color: '#e86f88',
        outline: false,
      });

      houseGroup.add(
        createSoftContactShadowMesh(3.35, 2.95, {
          y: CONTACT_SHADOW_DEFAULT_Y / 1.92,
          opacity: 0.34,
        })
      );

      // Raised Stone Plinth + Front Curved Stairs
      const plinth = new THREE.Mesh(createRoundedBoxGeometry(4.9, 0.3, 4.15, 3, 0.1), stoneMat);
      plinth.position.y = 0.15;
      plinth.receiveShadow = true;
      const stepA = new THREE.Mesh(createRoundedBoxGeometry(1.65, 0.16, 0.36, 2, 0.04), stoneMat);
      stepA.position.set(0.75, 0.2, 2.18);
      const stepB = new THREE.Mesh(createRoundedBoxGeometry(1.82, 0.12, 0.4, 2, 0.04), stoneMat);
      stepB.position.set(0.75, 0.06, 2.46);
      houseGroup.add(plinth, stepA, stepB);

      // Tall Cylindrical/Octagonal Stargazer Spire Tower on the Left
      const spireStone = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.24, 1.55, 10), stoneMat);
      spireStone.position.set(-1.18, 1.05, 0.12);
      spireStone.castShadow = true;
      const spireBody = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 1.08, 3.05, 10), nordicWallMat);
      spireBody.position.set(-1.18, 3.3, 0.12);
      spireBody.castShadow = true;
      const spireRing = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.09, 8, 16), honeyOakMat);
      spireRing.rotation.x = Math.PI / 2;
      spireRing.position.set(-1.18, 4.78, 0.12);
      const spireCone = new THREE.Mesh(new THREE.ConeGeometry(1.38, 2.45, 10), cobaltRoofMat);
      spireCone.position.set(-1.18, 6.02, 0.12);
      spireCone.castShadow = true;
      const spireSnow = new THREE.Mesh(new THREE.ConeGeometry(1.26, 1.35, 10), snowMat);
      spireSnow.position.set(-1.18, 6.62, 0.12);
      // Golden star finial at apex of spire (~13.8u world height!)
      const finialStem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.55, 6), brassMat);
      finialStem.position.set(-1.18, 7.36, 0.12);
      const finialStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), brassMat);
      finialStar.position.set(-1.18, 7.66, 0.12);
      // Tower glowing windows
      [2.25, 3.85].forEach((wy) => {
        const tWin = new THREE.Mesh(createRoundedBoxGeometry(0.56, 0.72, 0.14, 2, 0.03), windowMat);
        tWin.position.set(-1.18, wy, 1.06);
        const tFrame = new THREE.Mesh(createRoundedBoxGeometry(0.68, 0.84, 0.1, 2, 0.03), honeyOakMat);
        tFrame.position.set(-1.18, wy, 1.02);
        houseGroup.add(tFrame, tWin);
      });
      houseGroup.add(spireStone, spireBody, spireRing, spireCone, spireSnow, finialStem, finialStar);

      // Right Gable Wing + Cantilevered 2nd-Floor Timber Balcony
      const wingBody = new THREE.Mesh(createRoundedBoxGeometry(2.75, 2.95, 3.1, 3, 0.1), nordicWallMat);
      wingBody.position.set(0.88, 1.78, -0.08);
      wingBody.castShadow = true;
      wingBody.receiveShadow = true;
      houseGroup.add(wingBody);
      addHalfTimberFrame(houseGroup, {
        cx: 0.88,
        cy: 1.78,
        cz: -0.08,
        w: 2.73,
        h: 2.95,
        d: 3.08,
        beamMat: honeyOakMat,
        includeDiagonals: true,
      });

      const wingRoof = createSnowRoofOverhang(3.55, 3.8, 0.82, {
        roofColorHex: '#2c5d99',
        includeIcicles: true,
        seed: 94,
      });
      wingRoof.position.set(0.88, 3.24, -0.08);
      houseGroup.add(wingRoof);

      // Arched Front Door + Cantilevered 2nd-Floor Balcony with Winter Flower Box
      const doorFrame = new THREE.Mesh(createRoundedBoxGeometry(1.18, 1.98, 0.16, 2, 0.05), darkOakMat);
      doorFrame.position.set(0.75, 1.3, 1.48);
      const doorLeaf = new THREE.Mesh(createRoundedBoxGeometry(0.96, 1.84, 0.12, 2, 0.04), cobaltRoofMat);
      doorLeaf.position.set(0.75, 1.28, 1.53);
      const balconyFloor = new THREE.Mesh(createRoundedBoxGeometry(2.25, 0.14, 0.85, 2, 0.04), honeyOakMat);
      balconyFloor.position.set(0.88, 2.48, 1.82);
      const balconyRail = new THREE.Mesh(createRoundedBoxGeometry(2.25, 0.52, 0.1, 2, 0.03), darkOakMat);
      balconyRail.position.set(0.88, 2.8, 2.18);
      const balconyWin = new THREE.Mesh(createRoundedBoxGeometry(1.22, 0.96, 0.12, 2, 0.03), windowMat);
      balconyWin.position.set(0.88, 3.05, 1.48);
      const flowerBox = new THREE.Mesh(createRoundedBoxGeometry(1.1, 0.24, 0.24, 2, 0.04), honeyOakMat);
      flowerBox.position.set(0.88, 2.94, 2.3);
      [-0.3, 0, 0.3].forEach((fx) => {
        const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.11, 7, 7), flowerBerryMat);
        bloom.position.set(0.88 + fx, 3.12, 2.3);
        houseGroup.add(bloom);
      });
      houseGroup.add(doorFrame, doorLeaf, balconyFloor, balconyRail, balconyWin, flowerBox);

      // Stacked Firewood Rack under Right Eave + Hanging Lantern + Chimney
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 3; col++) {
          const log = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.65, 7), darkOakMat);
          log.rotation.z = Math.PI / 2;
          log.position.set(2.38, 0.42 + row * 0.2, -0.55 + col * 0.24);
          houseGroup.add(log);
        }
      }
      const nLamp = buildPorchLanternMesh(0.76);
      nLamp.position.set(1.75, 2.15, 1.85);
      houseGroup.add(nLamp);

      const nChim = new THREE.Mesh(createRoundedBoxGeometry(0.56, 1.45, 0.56, 2, 0.05), stoneMat);
      nChim.position.set(1.75, 4.3, -0.82);
      const nChimSnow = new THREE.Mesh(createRoundedBoxGeometry(0.68, 0.18, 0.68, 2, 0.06), snowMat);
      nChimSnow.position.set(1.75, 5.05, -0.82);
      houseGroup.add(nChim, nChimSnow);
      addChimneySmoke(houseGroup, 1.75, 5.15, -0.82, 0.72);

      houseGroup.scale.set(1.9, 1.92, 1.9);
    } else {
      // ── 4. NE: Honey-Mustard Alpine Timber Chalet with Luminous Glass Conservatory (#3a6b52 roof + #f5cf76 walls) ──
      const mustardWallMat = getCachedToonMaterial('scenic_alpine_mustard', {
        color: '#f5cf76',
        map: woodTex,
        outline: false,
      });
      const mossRoofMat = getCachedToonMaterial('scenic_alpine_moss_roof', {
        color: '#3a6b52',
        outline: false,
      });
      const shutterGreenMat = getCachedToonMaterial('scenic_alpine_shutter', {
        color: '#2f5e47',
        outline: false,
      });

      houseGroup.add(
        createSoftContactShadowMesh(3.55, 3.0, {
          y: CONTACT_SHADOW_DEFAULT_Y / 1.9,
          opacity: 0.34,
        })
      );

      // Raised Stone Plinth + 2-Step Timber Entry Stairs
      const plinth = new THREE.Mesh(createRoundedBoxGeometry(5.2, 0.3, 4.15, 3, 0.1), stoneMat);
      plinth.position.y = 0.15;
      plinth.receiveShadow = true;
      const step1 = new THREE.Mesh(createRoundedBoxGeometry(1.75, 0.16, 0.36, 2, 0.04), warmTimberMat);
      step1.position.set(-0.85, 0.2, 2.18);
      const step2 = new THREE.Mesh(createRoundedBoxGeometry(1.92, 0.12, 0.4, 2, 0.04), darkOakMat);
      step2.position.set(-0.85, 0.06, 2.46);
      houseGroup.add(plinth, step1, step2);

      // Main Honey-Mustard Alpine Timber Chalet Body
      const chaletBody = new THREE.Mesh(createRoundedBoxGeometry(3.45, 2.85, 3.25, 3, 0.1), mustardWallMat);
      chaletBody.position.set(-0.78, 1.72, -0.08);
      chaletBody.castShadow = true;
      chaletBody.receiveShadow = true;
      houseGroup.add(chaletBody);
      addHalfTimberFrame(houseGroup, {
        cx: -0.78,
        cy: 1.72,
        cz: -0.08,
        w: 3.43,
        h: 2.85,
        d: 3.23,
        beamMat: darkOakMat,
        includeDiagonals: true,
      });

      // Wide Moss-Green Snow Gable Roof + Attic Gable Window
      const chaletRoof = createSnowRoofOverhang(4.35, 3.98, 0.72, {
        roofColorHex: '#3a6b52',
        includeIcicles: true,
        seed: 109,
      });
      chaletRoof.position.set(-0.78, 3.12, -0.08);
      const atticWin = new THREE.Mesh(createRoundedBoxGeometry(0.92, 0.78, 0.14, 2, 0.03), windowMat);
      atticWin.position.set(-0.78, 3.92, 1.56);
      houseGroup.add(chaletRoof, atticWin);

      // Front Door + Shuttered Picture Window
      const doorFrame = new THREE.Mesh(createRoundedBoxGeometry(1.18, 2.02, 0.16, 2, 0.04), darkOakMat);
      doorFrame.position.set(-1.35, 1.32, 1.56);
      const doorLeaf = new THREE.Mesh(createRoundedBoxGeometry(0.96, 1.88, 0.12, 2, 0.03), shutterGreenMat);
      doorLeaf.position.set(-1.35, 1.29, 1.61);
      const frontWin = new THREE.Mesh(createRoundedBoxGeometry(0.96, 0.96, 0.12, 2, 0.03), windowMat);
      frontWin.position.set(0.08, 1.72, 1.56);
      [-0.62, 0.62].forEach((sx) => {
        const shutter = new THREE.Mesh(createRoundedBoxGeometry(0.24, 0.98, 0.08, 2, 0.02), shutterGreenMat);
        shutter.position.set(0.08 + sx, 1.72, 1.59);
        houseGroup.add(shutter);
      });
      houseGroup.add(doorFrame, doorLeaf, frontWin);

      // Right Wing: Luminous Glass Sunroom / Conservatory (glows warm golden at golden hour & night!)
      const consBase = new THREE.Mesh(createRoundedBoxGeometry(1.55, 0.62, 2.65, 2, 0.05), stoneMat);
      consBase.position.set(1.65, 0.62, 0.05);
      const consGlass = new THREE.Mesh(createRoundedBoxGeometry(1.42, 1.55, 2.48, 2, 0.04), conservatoryGlassMat);
      consGlass.position.set(1.65, 1.68, 0.05);
      // Conservatory dark-oak mullions
      [-1.2, 0, 1.2].forEach((mz) => {
        const post = new THREE.Mesh(createRoundedBoxGeometry(0.1, 1.62, 0.1, 2, 0.02), darkOakMat);
        post.position.set(2.34, 1.68, 0.05 + mz);
        houseGroup.add(post);
      });
      const consRoof = new THREE.Mesh(createRoundedBoxGeometry(1.78, 0.18, 2.86, 2, 0.05), mossRoofMat);
      consRoof.position.set(1.68, 2.52, 0.05);
      consRoof.rotation.z = -0.22;
      const consSnow = new THREE.Mesh(createRoundedBoxGeometry(1.72, 0.16, 2.78, 2, 0.06), snowMat);
      consSnow.position.set(1.68, 2.66, 0.05);
      consSnow.rotation.z = -0.22;
      houseGroup.add(consBase, consGlass, consRoof, consSnow);

      // Twin-pot Stone Chimney + Porch Lantern + Snow Rocks
      const aChim = new THREE.Mesh(createRoundedBoxGeometry(0.62, 1.48, 0.62, 2, 0.05), brickMat);
      aChim.position.set(-1.85, 4.18, -0.78);
      const aChimSnow = new THREE.Mesh(createRoundedBoxGeometry(0.74, 0.18, 0.74, 2, 0.06), snowMat);
      aChimSnow.position.set(-1.85, 4.94, -0.78);
      houseGroup.add(aChim, aChimSnow);
      addChimneySmoke(houseGroup, -1.85, 5.04, -0.78, 0.91);

      const aLamp = buildPorchLanternMesh(0.76);
      aLamp.position.set(-2.0, 2.26, 1.86);
      houseGroup.add(aLamp);

      [[-2.55, 1.78, 0.36], [2.52, -1.55, 0.4]].forEach(([rx, rz, r], ri) => {
        const rock = createOrganicRock(r, 517 + ri * 11, { snowCap: true });
        rock.position.set(rx, -0.02, rz);
        houseGroup.add(rock);
      });

      houseGroup.scale.set(1.94, 1.9, 1.94);
    }

    wrapper.add(houseGroup);

    if (opts?.forSale) {
      const forSaleSign = buildGhibliForSaleSignMesh();
      forSaleSign.position.set(3.6, 0, 5.1);
      forSaleSign.rotation.y = -0.18;
      wrapper.add(forSaleSign);
    }

    wrapper.rotation.y = spec.rotY;
    wrapper.traverse((obj) => {
      obj.userData.scenicHouseId = spec.id;
    });
  }

  const obstacle: IslandObstacle = {
    id: spec.id,
    kind: 'box',
    cx: spec.x,
    cz: spec.z,
    halfW: spec.halfW,
    halfD: spec.halfD,
    rotY: spec.rotY,
    label: spec.label,
  };

  return { group: wrapper, obstacle, smokePuffs, windmillSails, swayingLanterns };
}

/**
 * Builds all 4 Hero-Scale Scenic Town Houses (Windmill Bakery, Japanese Ryokan,
 * Nordic Stargazer Tower & Alpine Conservatory) grouped in world space.
 */
export function buildScenicTownHousesMesh(): ScenicTownHousesRig {
  const root = new THREE.Group();
  root.name = 'scenic_town_houses';
  const obstacles: IslandObstacle[] = [];
  const smokePuffs: ScenicTownHousesRig['smokePuffs'] = [];
  const windmillSails: THREE.Object3D[] = [];
  const swayingLanterns: THREE.Object3D[] = [];

  for (const spec of SCENIC_TOWN_HOUSES) {
    const built = buildScenicLuxuryHouseMesh(spec);
    built.group.position.set(spec.x, 0, spec.z);
    root.add(built.group);
    obstacles.push(built.obstacle);
    smokePuffs.push(...built.smokePuffs);
    windmillSails.push(...built.windmillSails);
    swayingLanterns.push(...built.swayingLanterns);
  }

  return { group: root, obstacles, smokePuffs, windmillSails, swayingLanterns };
}
