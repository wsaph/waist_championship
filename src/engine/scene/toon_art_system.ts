/**
 * Hand-Painted Soft-Toon / Pastel Winter Rendering System.
 *
 * Central Pure-TypeScript module (`src/engine/**` — ZERO React imports) providing:
 *  - Cached 4x1 stylized Toon Gradient DataTexture ([85, 145, 210, 255]) for crisp Ni no Kuni depth
 *  - Clean lineless MeshToonMaterial factory (OutlineEffect disabled; uses standard renderer.render)
 *  - Warm window & lantern emissive registry (0 PointLights; synced across day/golden/cozy_night presets)
 *  - Cached Soft Contact Shadow decal helper (#5c7aa3 radial gradient, opacity 0.30, Y = 0.018)
 *  - Hand-painted CanvasTextures for pale-blue winter snow ground (#e6f0fa) & seamless cobblestone/plaza tiles
 */
import * as THREE from 'three';

export type WarmEmissiveRole = 'window' | 'lantern';

export const DEFAULT_TOON_OUTLINE_COLOR: readonly [number, number, number] = [0.24, 0.14, 0.09];
export const DEFAULT_TOON_OUTLINE_THICKNESS = 0.0038;
export const DEFAULT_TOON_OUTLINE_ALPHA = 0.9;
export const ISLAND_SNOW_GROUND_HEX = '#e6f0fa';
export const ROOF_SNOW_WHITE_HEX = '#ffffff';
export const ISLAND_CLIFF_ROCK_HEX = '#4b5d78';
export const ISLAND_SEA_LEVEL_Y = -2.4;
export const CONTACT_SHADOW_COLOR = '#5c7aa3';
export const CONTACT_SHADOW_OPACITY = 0.30;
export const CONTACT_SHADOW_DEFAULT_Y = 0.018;

export interface StylizedOutlinePass {
  enabled: boolean;
  render: (scene: THREE.Scene, camera: THREE.Camera) => void;
  setSize: (width: number, height: number) => void;
}

export interface OutlineParameters {
  visible: boolean;
  color?: [number, number, number];
  thickness?: number;
  alpha?: number;
  keepAlive?: boolean;
}

export interface StylizedToonMaterialOptions {
  color?: THREE.ColorRepresentation;
  map?: THREE.Texture | null;
  bumpMap?: THREE.Texture | null;
  bumpScale?: number;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  emissiveMap?: THREE.Texture | null;
  outline?: boolean;
  outlineThickness?: number;
  outlineColor?: readonly [number, number, number];
  outlineAlpha?: number;
  transparent?: boolean;
  opacity?: number;
  alphaTest?: number;
  side?: THREE.Side;
  depthWrite?: boolean;
  polygonOffset?: boolean;
  polygonOffsetFactor?: number;
  polygonOffsetUnits?: number;
  /** Tags this material so Stylized Lighting Presets smoothly modulate its warm emissive glow across day/golden/cozy_night. */
  warmEmissiveRole?: WarmEmissiveRole;
}

let cachedToonGradientMap: THREE.DataTexture | null = null;
let cachedCobblestoneTexture: THREE.CanvasTexture | null = null;
let cachedPlazaTileTexture: THREE.CanvasTexture | null = null;
let cachedRadialPlazaTexture: THREE.CanvasTexture | null = null;
let cachedSnowGroundTexture: THREE.CanvasTexture | null = null;
let cachedContactShadowTexture: THREE.CanvasTexture | null = null;
const cachedContactShadowMaterials = new Map<string, THREE.MeshBasicMaterial>();
const cachedWarmEmissiveMaterials = new Map<THREE.MeshToonMaterial, WarmEmissiveRole>();

/** Registers a cached warm window/lantern material so day/golden/cozy_night presets modulate its glow automatically. */
export function registerWarmEmissiveMaterial(
  material: THREE.MeshToonMaterial,
  role: WarmEmissiveRole
): void {
  material.userData = {
    ...(material.userData || {}),
    warmEmissiveRole: role,
  };
  if (material.userData.isCachedSharedResource) {
    cachedWarmEmissiveMaterials.set(material, role);
  }
}

/** Returns all globally cached warm window & lantern Toon materials (house windows, porch/street/lighthouse lanterns). */
export function getRegisteredWarmEmissiveMaterials(): Array<{
  material: THREE.MeshToonMaterial;
  role: WarmEmissiveRole;
}> {
  const list: Array<{ material: THREE.MeshToonMaterial; role: WarmEmissiveRole }> = [];
  cachedWarmEmissiveMaterials.forEach((role, material) => {
    list.push({ material, role });
  });
  return list;
}

/** Collects all warm window/lantern materials tagged with `userData.warmEmissiveRole` inside a scene subtree once at build time. */
export function collectWarmEmissiveMaterials(
  root: THREE.Object3D | null | undefined
): Array<{ material: THREE.MeshToonMaterial | THREE.MeshStandardMaterial; role: WarmEmissiveRole }> {
  const seen = new Set<THREE.Material>();
  const out: Array<{ material: THREE.MeshToonMaterial | THREE.MeshStandardMaterial; role: WarmEmissiveRole }> = [];
  if (!root) return out;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat || seen.has(mat)) continue;
      const role = mat.userData?.warmEmissiveRole as WarmEmissiveRole | undefined;
      if (role === 'window' || role === 'lantern') {
        seen.add(mat);
        if ((mat as THREE.MeshToonMaterial).isMeshToonMaterial || (mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
          out.push({
            material: mat as THREE.MeshToonMaterial | THREE.MeshStandardMaterial,
            role,
          });
        }
      }
    }
  });
  return out;
}

/** Deterministic PRNG (Mulberry32) for consistent handcrafted CanvasTexture artwork. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Creates (and caches) a 4x1 RedFormat DataTexture with Ni no Kuni Winter brightness stops
 * [85, 145, 210, 255] for richer 3D shadow depth while keeping shadows luminous and never pitch black.
 * Marked with `isCachedSharedTexture = true` so `disposeObject3D` preserves it across rebuilds.
 */
export function createToonGradientMap(): THREE.DataTexture {
  if (cachedToonGradientMap) return cachedToonGradientMap;

  const stops = new Uint8Array([85, 145, 210, 255]);
  const tex = new THREE.DataTexture(stops, 4, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  tex.userData = { ...(tex.userData || {}), isCachedSharedTexture: true };

  cachedToonGradientMap = tex;
  return tex;
}

/**
 * Builds an OutlineParameters object matching Ni no Kuni dark-brown ink aesthetics.
 */
export function buildOutlineParameters(opts?: {
  visible?: boolean;
  thickness?: number;
  color?: readonly [number, number, number];
  alpha?: number;
}): OutlineParameters {
  const visible = opts?.visible !== false;
  if (!visible) {
    return { visible: false };
  }
  const col = opts?.color ?? DEFAULT_TOON_OUTLINE_COLOR;
  return {
    visible: true,
    color: [col[0], col[1], col[2]],
    thickness: opts?.thickness ?? DEFAULT_TOON_OUTLINE_THICKNESS,
    alpha: opts?.alpha ?? DEFAULT_TOON_OUTLINE_ALPHA,
  };
}

/**
 * Helper creating a MeshToonMaterial wired to the shared 4-step pastel gradientMap
 * and `userData.outlineParameters`:
 *  - Default (outline !== false): dark-brown ink outline [0.24, 0.14, 0.09], thickness 0.0038, alpha 0.9
 *  - When outline === false (ground, sea, sky, shadows, smoke, pathways, particles): { visible: false }
 */
export function createStylizedToonMaterial(
  options: StylizedToonMaterialOptions = {}
): THREE.MeshToonMaterial {
  const matParams: THREE.MeshToonMaterialParameters = {
    color: options.color !== undefined ? new THREE.Color(options.color) : new THREE.Color(0xffffff),
    gradientMap: createToonGradientMap(),
    bumpScale: options.bumpScale ?? 0.03,
    emissive:
      options.emissive !== undefined ? new THREE.Color(options.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: options.emissiveIntensity ?? 0,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    alphaTest: options.alphaTest ?? 0,
    side: options.side ?? THREE.FrontSide,
    depthWrite: options.depthWrite ?? true,
    polygonOffset: options.polygonOffset ?? false,
    polygonOffsetFactor: options.polygonOffsetFactor ?? 0,
    polygonOffsetUnits: options.polygonOffsetUnits ?? 0,
  };
  if (options.map) matParams.map = options.map;
  if (options.bumpMap) matParams.bumpMap = options.bumpMap;
  if (options.emissiveMap) matParams.emissiveMap = options.emissiveMap;

  const mat = new THREE.MeshToonMaterial(matParams);

  // Lineless pastel toon rendering: keep outlineParameters explicitly disabled so no ink hull is drawn
  mat.userData = {
    ...(mat.userData || {}),
    outlineParameters: { visible: false },
    ...(options.warmEmissiveRole ? { warmEmissiveRole: options.warmEmissiveRole } : {}),
  };

  return mat;
}

/**
 * Sets `userData.outlineParameters` directly on one material or an array of materials.
 */
export function setMaterialOutline(
  mat: THREE.Material | THREE.Material[] | null | undefined,
  visible: boolean,
  opts?: {
    thickness?: number;
    color?: readonly [number, number, number];
    alpha?: number;
  }
): void {
  if (!mat) return;
  const list = Array.isArray(mat) ? mat : [mat];
  const params = buildOutlineParameters({
    visible,
    thickness: opts?.thickness,
    color: opts?.color,
    alpha: opts?.alpha,
  });
  for (const m of list) {
    if (!m) continue;
    m.userData = {
      ...(m.userData || {}),
      outlineParameters: { ...params },
    };
  }
}

/**
 * Recursively applies an outline visibility policy across an Object3D subtree.
 */
export function setObjectOutline(
  root: THREE.Object3D | null | undefined,
  visible: boolean,
  opts?: {
    thickness?: number;
    color?: readonly [number, number, number];
    alpha?: number;
  }
): void {
  if (!root) return;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.material) {
      setMaterialOutline(mesh.material, visible, opts);
    }
  });
}

/**
 * Disabled pass-through stub replacing OutlineEffect so all callers render directly
 * via standard `renderer.render(scene, camera)` with zero outline hull overhead.
 */
export function createStylizedOutlineEffect(
  renderer: THREE.WebGLRenderer,
  _enabled = false
): StylizedOutlinePass {
  return {
    enabled: false,
    render: (scene: THREE.Scene, camera: THREE.Camera) => {
      renderer.render(scene, camera);
    },
    setSize: (width: number, height: number) => {
      renderer.setSize(width, height);
    },
  };
}

/**
 * Safely upgrades MeshStandardMaterial / MeshLambertMaterial / MeshPhongMaterial meshes
 * inside an Object3D group (buildings, trees, houses, props) to MeshToonMaterial with the
 * shared 4-step pastel gradientMap and dark-brown ink outlineParameters.
 *
 * Preserves shared GLTF assets, textures, emissive maps, and explicit `outlineParameters.visible === false`
 * opt-outs; automatically disables outlines on BackSide, translucent (<0.85), depthWrite=false, and InstancedMesh.
 */
export function convertGroupToStylizedToon(
  root: THREE.Object3D | null | undefined,
  opts?: {
    outline?: boolean;
    outlineThickness?: number;
    outlineColor?: readonly [number, number, number];
    outlineAlpha?: number;
    skipTransparentBelow?: number;
  }
): void {
  if (!root) return;
  const gradientMap = createToonGradientMap();
  const skipTransparentBelow = opts?.skipTransparentBelow ?? 0.85;
  // Lineless pastel toon rendering: keep outlineParameters disabled across all converted groups
  const defaultOutline = false;

  const convertedByUuid = new Map<string, THREE.Material>();
  const oldMaterialsToDispose = new Set<THREE.Material>();

  const convertOne = (
    src: THREE.Material,
    mesh: THREE.Mesh & { isInstancedMesh?: boolean }
  ): THREE.Material => {
    if (!src) return src;

    const existingOutline = src.userData?.outlineParameters as OutlineParameters | undefined;
    const isExplicitlyHidden = existingOutline?.visible === false;
    const isAutoNoOutline =
      isExplicitlyHidden ||
      Boolean(mesh.isInstancedMesh) ||
      src.side === THREE.BackSide ||
      src.depthWrite === false ||
      (src.transparent && src.opacity < skipTransparentBelow);

    const allowOutline = defaultOutline && !isAutoNoOutline;

    // Never mutate shared cached GLTF or cached Toon materials in place except assigning safe outlineParameters
    if (src.userData?.isSharedGltfResource || src.userData?.isCachedSharedResource) {
      if (!existingOutline) {
        setMaterialOutline(src, allowOutline, {
          thickness: opts?.outlineThickness,
          color: opts?.outlineColor,
          alpha: opts?.outlineAlpha,
        });
      }
      return src;
    }

    // Already MeshToonMaterial -> just ensure gradientMap & outlineParameters are applied
    if ((src as THREE.MeshToonMaterial).isMeshToonMaterial) {
      const toon = src as THREE.MeshToonMaterial;
      if (!toon.gradientMap) {
        toon.gradientMap = gradientMap;
        toon.needsUpdate = true;
      }
      if (!existingOutline) {
        setMaterialOutline(toon, allowOutline, {
          thickness: opts?.outlineThickness,
          color: opts?.outlineColor,
          alpha: opts?.outlineAlpha,
        });
      }
      return toon;
    }

    // Leave Basic/Shader/Sprite/Points/Line materials un-converted (e.g. smoke puffs, ripples, water foam, glow discs)
    const isConvertibleLit =
      (src as THREE.MeshStandardMaterial).isMeshStandardMaterial ||
      (src as THREE.MeshLambertMaterial).isMeshLambertMaterial ||
      (src as THREE.MeshPhongMaterial).isMeshPhongMaterial;

    if (!isConvertibleLit) {
      if (!existingOutline) {
        setMaterialOutline(src, false);
      }
      return src;
    }

    const cacheKey = `${src.uuid}:${allowOutline ? '1' : '0'}:${opts?.outlineThickness ?? ''}`;
    const existing = convertedByUuid.get(cacheKey);
    if (existing) return existing;

    const std = src as THREE.MeshStandardMaterial;
    const toonParams: THREE.MeshToonMaterialParameters = {
      name: std.name,
      color: std.color ? std.color.clone() : new THREE.Color(0xffffff),
      gradientMap,
      bumpScale: std.bumpScale ?? 0.03,
      emissive: std.emissive ? std.emissive.clone() : new THREE.Color(0x000000),
      emissiveIntensity: std.emissiveIntensity ?? 0,
      transparent: std.transparent,
      opacity: std.opacity,
      alphaTest: std.alphaTest,
      side: std.side,
      depthWrite: std.depthWrite,
      depthTest: std.depthTest,
      visible: std.visible,
      fog: std.fog,
      polygonOffset: std.polygonOffset,
      polygonOffsetFactor: std.polygonOffsetFactor,
      polygonOffsetUnits: std.polygonOffsetUnits,
    };
    if (std.map) toonParams.map = std.map;
    if (std.bumpMap) toonParams.bumpMap = std.bumpMap;
    if (std.emissiveMap) toonParams.emissiveMap = std.emissiveMap;

    const toon = new THREE.MeshToonMaterial(toonParams);
    toon.userData = {
      ...(std.userData || {}),
      outlineParameters: existingOutline
        ? { ...existingOutline }
        : buildOutlineParameters({
            visible: allowOutline,
            thickness: opts?.outlineThickness,
            color: opts?.outlineColor,
            alpha: opts?.outlineAlpha,
          }),
    };

    convertedByUuid.set(cacheKey, toon);
    oldMaterialsToDispose.add(src);
    return toon;
  };

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh & { isInstancedMesh?: boolean };
    if (!mesh.isMesh || !mesh.material) return;
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => convertOne(m, mesh));
    } else {
      mesh.material = convertOne(mesh.material, mesh);
    }
  });

  // Dispose replaced materials without touching their transferred textures
  for (const oldMat of oldMaterialsToDispose) {
    oldMat.dispose();
  }
}

/**
 * Safety pass across an entire scene before rendering with OutlineEffect:
 * guarantees sky domes (BackSide), translucent particles/smoke/shadows/ripples,
 * depthWrite=false decals, InstancedMeshes, and un-annotated MeshBasicMaterials
 * explicitly disable outlines so no dark-brown artifacts ever appear.
 */
export function applySceneOutlineSafetyPass(root: THREE.Object3D | null | undefined): void {
  if (!root) return;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh & { isInstancedMesh?: boolean };
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat) continue;
      const existing = mat.userData?.outlineParameters as OutlineParameters | undefined;
      const mustHide =
        Boolean(mesh.isInstancedMesh) ||
        mat.side === THREE.BackSide ||
        mat.depthWrite === false ||
        (mat.transparent && mat.opacity < 0.85);
      if (mustHide) {
        mat.userData = {
          ...(mat.userData || {}),
          outlineParameters: { visible: false },
        };
      } else if (!existing && (mat as THREE.MeshBasicMaterial).isMeshBasicMaterial) {
        mat.userData = {
          ...(mat.userData || {}),
          outlineParameters: { visible: false },
        };
      }
    }
  });
}

/**
 * Hand-painted luminous winter snow ground CanvasTexture (#f3f8fd) with soft pastel
 * snow-drift waves & micro powder sparkles (cached singleton, headless-safe).
 */
export function createHandPaintedSnowGroundTexture(): THREE.CanvasTexture | null {
  if (cachedSnowGroundTexture) return cachedSnowGroundTexture;
  if (typeof document === 'undefined') return null;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const rng = mulberry32(9021);

  // Soft pale ice-blue winter snow ground (#e8f2fa) so pure-white (#ffffff) roof snow pops naturally
  ctx.fillStyle = ISLAND_SNOW_GROUND_HEX;
  ctx.fillRect(0, 0, size, size);

  // Faint hand-painted rolling snow-drift swells (soft sky-blue shadows + delicate frost crests)
  for (let i = 0; i < 18; i++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const rx = 58 + rng() * 92;
    const ry = 22 + rng() * 34;
    const rot = (rng() - 0.5) * 0.45;

    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = cx + ox;
        const py = cy + oy;
        if (px + rx < -20 || px - rx > size + 20 || py + ry < -20 || py - ry > size + 20) continue;

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(rot);

        // Soft cool underside drift shadow
        const shadowGrad = ctx.createRadialGradient(0, ry * 0.16, 4, 0, ry * 0.16, rx);
        shadowGrad.addColorStop(0, 'rgba(156, 194, 232, 0.28)');
        shadowGrad.addColorStop(0.55, 'rgba(184, 214, 242, 0.14)');
        shadowGrad.addColorStop(1, 'rgba(230, 240, 250, 0)');
        ctx.fillStyle = shadowGrad;
        ctx.beginPath();
        ctx.ellipse(0, ry * 0.16, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();

        // Delicate sunlit frost crest (kept subtle so pure-white #ffffff roofs pop boldly)
        const crestGrad = ctx.createRadialGradient(-rx * 0.12, -ry * 0.22, 2, -rx * 0.12, -ry * 0.22, rx * 0.8);
        crestGrad.addColorStop(0, 'rgba(255, 255, 255, 0.40)');
        crestGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = crestGrad;
        ctx.beginPath();
        ctx.ellipse(-rx * 0.12, -ry * 0.22, rx * 0.8, ry * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
    }
  }

  // Subtle hand-painted sweeping snow wind ripples
  ctx.lineCap = 'round';
  for (let w = 0; w < 14; w++) {
    const wy = (w / 14) * size + (rng() - 0.5) * 18;
    const amp = 6 + rng() * 10;
    ctx.strokeStyle = w % 2 === 0 ? 'rgba(188, 218, 245, 0.22)' : 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 3 + rng() * 3.5;
    ctx.beginPath();
    ctx.moveTo(0, wy);
    ctx.bezierCurveTo(size * 0.33, wy - amp, size * 0.66, wy + amp, size, wy);
    ctx.stroke();
  }

  // Crisp micro snow sparkles
  for (let s = 0; s < 420; s++) {
    const sx = rng() * size;
    const sy = rng() * size;
    const r = 0.8 + rng() * 1.4;
    ctx.fillStyle = s % 3 === 0 ? 'rgba(255, 255, 255, 0.85)' : 'rgba(180, 216, 248, 0.28)';
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.needsUpdate = true;
  tex.userData = { ...(tex.userData || {}), isCachedSharedTexture: true };

  cachedSnowGroundTexture = tex;
  return tex;
}

/**
 * Paints a seamless vertical-tiling 512x512 Hand-Painted Cobblestone Path CanvasTexture
 * with a TRANSPARENT background (works with alphaTest: 0.1 & soft edge blend into snow):
 *  - Rounded oval warm purple-grey stones (#9ea6b8, #b5bccb, #8b93a6)
 *  - Delicate hand-inked dark outlines around every stone
 *  - Crisp white snow flecks nestled organically in the stone crevices
 *
 * Cached singleton marked with `isCachedSharedTexture = true`, safe in headless Node tests.
 */
export function createHandPaintedCobblestoneTexture(): THREE.CanvasTexture | null {
  if (cachedCobblestoneTexture) return cachedCobblestoneTexture;
  if (typeof document === 'undefined') return null;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Transparent outer margins so scalloped limestone curbstones meet winter snow crisply (opaque alpha-cutout road core)
  ctx.clearRect(0, 0, size, size);

  const rng = mulberry32(31415);
  // Warm Otaru Hokkaido Limestone palette (#cfc6b8 / #dcd4c7 / #c2b9aa / #d5cdbf) with soft warm mortar (#a2998b)
  const stonePalette = ['#cfc6b8', '#dcd4c7', '#c3baa9', '#d5cdbf', '#cac1b2'];
  const curbPalette = ['#dbd4c8', '#d0c7b9', '#e3dcd0'];

  const traceRoundedStone = (
    x: number,
    y: number,
    w: number,
    h: number,
    rad: number,
    rot = 0
  ) => {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const r = Math.min(rad, hw * 0.48, hh * 0.48);
    ctx.save();
    ctx.translate(x, y);
    if (rot !== 0) ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(-hw + r, -hh);
    ctx.lineTo(hw - r, -hh);
    ctx.quadraticCurveTo(hw, -hh, hw, -hh + r);
    ctx.lineTo(hw, hh - r);
    ctx.quadraticCurveTo(hw, hh, hw - r, hh);
    ctx.lineTo(-hw + r, hh);
    ctx.quadraticCurveTo(-hw, hh, -hw, hh - r);
    ctx.lineTo(-hw, -hh + r);
    ctx.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
    ctx.closePath();
  };

  // Pass 1: Crisp opaque warm limestone mortar roadbed inside curb borders (eliminates ghosting & double-dark overlaps)
  const roadLeft = 58;
  const roadRight = size - 58;
  ctx.fillStyle = '#a39a8c';
  ctx.fillRect(roadLeft, 0, roadRight - roadLeft, size);

  // Pass 2: Neatly coursed staggered warm-limestone flagstones down the road center (matches Ghibli / Otaru street art)
  const rows = 8;
  const rowH = size / rows;
  const innerLeft = 96;
  const innerRight = size - 96;
  const innerSpan = innerRight - innerLeft;

  for (let r = 0; r < rows; r++) {
    const isEven = r % 2 === 0;
    const cols = isEven ? 4 : 3;
    const cellW = innerSpan / cols;
    const cy = (r + 0.5) * rowH;

    for (let c = 0; c < cols; c++) {
      const cx = innerLeft + (c + 0.5) * cellW + (rng() - 0.5) * 4;
      const sw = cellW - 9 + (rng() - 0.5) * 3;
      const sh = rowH - 9 + (rng() - 0.5) * 2.5;
      const rot = (rng() - 0.5) * 0.045;
      const col = stonePalette[Math.floor(rng() * stonePalette.length)];

      for (const dy of [-size, 0, size]) {
        const yy = cy + dy;
        if (yy < -rowH || yy > size + rowH) continue;

        traceRoundedStone(cx, yy, sw, sh, 10, rot);
        ctx.fillStyle = col;
        ctx.fill();

        // Soft warm sunlit top-left bevel & gentle bottom-right depth
        ctx.save();
        ctx.clip();
        const grad = ctx.createLinearGradient(-sw * 0.5, -sh * 0.5, sw * 0.5, sh * 0.5);
        grad.addColorStop(0, 'rgba(255, 252, 245, 0.34)');
        grad.addColorStop(0.55, 'rgba(255, 252, 245, 0)');
        grad.addColorStop(1, 'rgba(116, 106, 94, 0.24)');
        ctx.fillStyle = grad;
        ctx.fillRect(-sw * 0.6, -sh * 0.6, sw * 1.2, sh * 1.2);

        // Delicate frost kiss on select stones
        if ((r + c) % 4 === 0) {
          ctx.fillStyle = 'rgba(246, 250, 255, 0.36)';
          ctx.beginPath();
          ctx.ellipse(-sw * 0.16, -sh * 0.28, sw * 0.28, sh * 0.14, -0.1, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        ctx.strokeStyle = 'rgba(130, 121, 109, 0.72)';
        ctx.lineWidth = 2.0;
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // Pass 3: Hand-laid dressed limestone curbstones framing left & right edges of every boulevard
  const curbRows = 8;
  const curbH = size / curbRows;
  for (let cr = 0; cr < curbRows; cr++) {
    const cy = (cr + 0.5) * curbH;
    for (const side of [-1, 1]) {
      const cx = side < 0 ? 73 : size - 73;
      const cw = 34 + (rng() - 0.5) * 4;
      const ch = curbH - 6;
      const col = curbPalette[(cr + (side > 0 ? 1 : 0)) % curbPalette.length];
      for (const dy of [-size, 0, size]) {
        const yy = cy + dy;
        if (yy < -curbH || yy > size + curbH) continue;
        traceRoundedStone(cx, yy, cw, ch, 8, (rng() - 0.5) * 0.03);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.save();
        ctx.clip();
        const cg = ctx.createLinearGradient(-cw * 0.5, 0, cw * 0.5, 0);
        cg.addColorStop(0, side < 0 ? 'rgba(255, 253, 248, 0.42)' : 'rgba(128, 119, 107, 0.22)');
        cg.addColorStop(1, side < 0 ? 'rgba(128, 119, 107, 0.22)' : 'rgba(255, 253, 248, 0.42)');
        ctx.fillStyle = cg;
        ctx.fillRect(-cw * 0.6, -ch * 0.6, cw * 1.2, ch * 1.2);
        ctx.restore();
        ctx.strokeStyle = 'rgba(134, 125, 113, 0.78)';
        ctx.lineWidth = 2.0;
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // Pass 4: Soft snow puffs hugging outer curb edges & sparse mortar corners
  for (let f = 0; f < 46; f++) {
    const onEdge = f < 28;
    const fx = onEdge
      ? f % 2 === 0
        ? 56 + rng() * 14
        : size - 56 - rng() * 14
      : 102 + rng() * (size - 204);
    const fy = rng() * size;
    const fr = onEdge ? 4.0 + rng() * 5.5 : 2.2 + rng() * 3.4;
    for (const dy of [-size, 0, size]) {
      const yy = fy + dy;
      if (yy < -16 || yy > size + 16) continue;
      ctx.fillStyle = onEdge ? 'rgba(244, 249, 255, 0.92)' : 'rgba(246, 250, 255, 0.68)';
      ctx.beginPath();
      ctx.ellipse(fx, yy, fr * 1.25, fr * 0.85, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  tex.userData = { ...(tex.userData || {}), isCachedSharedTexture: true };

  cachedCobblestoneTexture = tex;
  return tex;
}

/**
 * Paints a seamless 2D-tiling 512x512 Warm Hokkaido Limestone Plaza Flagstone CanvasTexture
 * matching `createHandPaintedCobblestoneTexture()` (`#cfc6b8` / `#dcd4c7` / `#c3baa9` pavers
 * over soft warm `#a39a8c` mortar with light snow wisps) so town plazas & roads blend seamlessly.
 */
export function createHandPaintedPlazaTileTexture(): THREE.CanvasTexture | null {
  if (cachedPlazaTileTexture) return cachedPlazaTileTexture;
  if (typeof document === 'undefined') return null;

  const size = 512;
  const canvas = document.createElement('canvas');
  if (!canvas || typeof canvas.getContext !== 'function') return null;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Soft warm sandstone-limestone mortar base (#a39a8c) matching road ribbons seamlessly
  ctx.fillStyle = '#a39a8c';
  ctx.fillRect(0, 0, size, size);

  const rng = mulberry32(42429);
  const stonePalette = ['#cfc6b8', '#dcd4c7', '#c5bcad', '#d6cec0', '#cbc2b3'];
  const rows = 8;
  const cols = 6;
  const cellH = size / rows;
  const cellW = size / cols;

  for (let r = 0; r < rows; r++) {
    const rowOffset = (r % 2) * (cellW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const cx = c * cellW + rowOffset + cellW * 0.5 + (rng() - 0.5) * 4;
      const cy = r * cellH + cellH * 0.5 + (rng() - 0.5) * 3;
      const rw = cellW * (0.45 + rng() * 0.03);
      const rh = cellH * (0.42 + rng() * 0.03);
      const col = stonePalette[Math.floor(rng() * stonePalette.length)];
      const rad = 9 + rng() * 4;

      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const px = cx + ox;
          const py = cy + oy;
          if (px + rw < -10 || px - rw > size + 10 || py + rh < -10 || py - rh > size + 10) continue;

          ctx.save();
          ctx.beginPath();
          const x0 = px - rw;
          const y0 = py - rh;
          const w = rw * 2;
          const h = rh * 2;
          ctx.moveTo(x0 + rad, y0);
          ctx.lineTo(x0 + w - rad, y0);
          ctx.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + rad);
          ctx.lineTo(x0 + w, y0 + h - rad);
          ctx.quadraticCurveTo(x0 + w, y0 + h, x0 + w - rad, y0 + h);
          ctx.lineTo(x0 + rad, y0 + h);
          ctx.quadraticCurveTo(x0, y0 + h, x0, y0 + h - rad);
          ctx.lineTo(x0, y0 + rad);
          ctx.quadraticCurveTo(x0, y0, x0 + rad, y0);
          ctx.closePath();

          ctx.fillStyle = col;
          ctx.fill();

          // Warm sunlit bevel highlight & subtle depth
          ctx.clip();
          const g = ctx.createLinearGradient(x0, y0, x0 + w, y0 + h);
          g.addColorStop(0, 'rgba(255, 252, 245, 0.30)');
          g.addColorStop(0.55, 'rgba(255, 252, 245, 0)');
          g.addColorStop(1, 'rgba(116, 106, 94, 0.22)');
          ctx.fillStyle = g;
          ctx.fillRect(x0, y0, w, h);

          ctx.strokeStyle = 'rgba(130, 121, 109, 0.68)';
          ctx.lineWidth = 2.0;
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  }

  // Subtle frost wisps settled lightly in stone mortar intersections
  for (let s = 0; s < 55; s++) {
    const sx = rng() * size;
    const sy = rng() * size;
    const sr = 2.0 + rng() * 3.8;
    ctx.fillStyle = s % 3 === 0 ? 'rgba(255, 255, 255, 0.65)' : 'rgba(238, 246, 255, 0.42)';
    ctx.beginPath();
    ctx.ellipse(sx, sy, sr * 1.3, sr * 0.72, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  tex.userData = { ...(tex.userData || {}), isCachedSharedTexture: true };
  cachedPlazaTileTexture = tex;
  return tex;
}

/**
 * Paints a 512x512 Concentric Radial Stepped Limestone Fan CanvasTexture
 * tailored for the South Semi-Circular Fountain Plaza (UV center at (0.5, 0.5)
 * radiating outward in curved ashlar stone courses & soft stepped amphitheater bands).
 */
export function createHandPaintedRadialPlazaTexture(): THREE.CanvasTexture | null {
  if (cachedRadialPlazaTexture) return cachedRadialPlazaTexture;
  if (typeof document === 'undefined') return null;

  const size = 512;
  const canvas = document.createElement('canvas');
  if (!canvas || typeof canvas.getContext !== 'function') return null;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cx = size * 0.5;
  const cy = size * 0.5;
  const maxR = size * 0.5;

  // Warm limestone mortar background
  ctx.fillStyle = '#a39a8c';
  ctx.fillRect(0, 0, size, size);

  const rng = mulberry32(91827);
  const stonePalette = ['#d2c9bb', '#dfd7ca', '#c5bcad', '#d7cfc2', '#ccc3b4'];

  // Paint 11 concentric curved radial courses of dressed limestone blocks
  const ringCount = 11;
  const ringStep = maxR / ringCount;
  for (let ri = 0; ri < ringCount; ri++) {
    const rInner = ri * ringStep + 1.6;
    const rOuter = (ri + 1) * ringStep - 1.6;
    const midR = (rInner + rOuter) * 0.5;
    const segCount = Math.max(8, Math.round((2 * Math.PI * midR) / 28));
    const dTheta = (Math.PI * 2) / segCount;
    const phase = (ri % 2) * (dTheta * 0.5);
    const isStepBand = ri === 4 || ri === 7 || ri === ringCount - 1;

    for (let si = 0; si < segCount; si++) {
      const a0 = phase + si * dTheta + 0.012;
      const a1 = phase + (si + 1) * dTheta - 0.012;
      ctx.beginPath();
      ctx.arc(cx, cy, rOuter, a0, a1, false);
      ctx.arc(cx, cy, Math.max(2, rInner), a1, a0, true);
      ctx.closePath();

      const col = isStepBand
        ? '#e2dbd0'
        : stonePalette[Math.floor(rng() * stonePalette.length)];
      ctx.fillStyle = col;
      ctx.fill();

      ctx.strokeStyle = isStepBand
        ? 'rgba(112, 103, 91, 0.78)'
        : 'rgba(132, 123, 111, 0.65)';
      ctx.lineWidth = isStepBand ? 2.2 : 1.6;
      ctx.stroke();
    }

    // Subtle concentric step shadow groove on stepped terrace rings
    if (ri === 4 || ri === 7) {
      ctx.beginPath();
      ctx.arc(cx, cy, rOuter + 1.2, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(98, 90, 79, 0.36)';
      ctx.lineWidth = 3.2;
      ctx.stroke();
    }
  }

  // Light frost sparkles tucked near the outer stone rim
  for (let i = 0; i < 42; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = (0.62 + rng() * 0.36) * maxR;
    const fx = cx + Math.cos(ang) * dist;
    const fy = cy + Math.sin(ang) * dist;
    const fr = 2.0 + rng() * 3.6;
    ctx.fillStyle = 'rgba(248, 252, 255, 0.64)';
    ctx.beginPath();
    ctx.ellipse(fx, fy, fr * 1.25, fr * 0.75, ang, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  tex.userData = { ...(tex.userData || {}), isCachedSharedTexture: true };
  cachedRadialPlazaTexture = tex;
  return tex;
}

// ─────────────────────────────────────────────────────────────────────────────
// Shared Material / Texture / Geometry Caches for iPad & Mobile 60 FPS Efficiency
// ─────────────────────────────────────────────────────────────────────────────

const cachedCanvasTextures = new Map<string, THREE.CanvasTexture | null>();
const cachedToonMaterials = new Map<string, THREE.MeshToonMaterial>();
const cachedSharedGeometries = new Map<string, THREE.BufferGeometry>();

/**
 * Retrieves or creates a shared cached MeshToonMaterial stored in a module Map
 * so multiple houses, trees, rocks, and booths reuse the exact same WebGL program & uniforms.
 */
export function getCachedToonMaterial(
  cacheKey: string,
  options: StylizedToonMaterialOptions
): THREE.MeshToonMaterial {
  const existing = cachedToonMaterials.get(cacheKey);
  if (existing) return existing;

  const mat = createStylizedToonMaterial(options);
  mat.userData = {
    ...(mat.userData || {}),
    isCachedSharedResource: true,
  };
  if (options.warmEmissiveRole) {
    cachedWarmEmissiveMaterials.set(mat, options.warmEmissiveRole);
  }
  cachedToonMaterials.set(cacheKey, mat);
  return mat;
}

/**
 * Retrieves or creates a shared cached BufferGeometry stored in a module Map
 * (protected from `disposeObject3D` via `isCachedSharedResource = true`).
 */
export function getCachedSharedGeometry<T extends THREE.BufferGeometry>(
  cacheKey: string,
  factory: () => T
): T {
  const existing = cachedSharedGeometries.get(cacheKey);
  if (existing) return existing as T;

  const geo = factory();
  geo.userData = {
    ...(geo.userData || {}),
    isCachedSharedResource: true,
  };
  cachedSharedGeometries.set(cacheKey, geo);
  return geo;
}

/**
 * Hand-painted 512x512 warm honey-pine wooden plank CanvasTexture (#b97c4c / #9c6137)
 * featuring organic wood grain brushstrokes, bevel highlights, and thin dark-brown ink grooves.
 * Cached in Map, headless-Node safe.
 */
export function createPaintedWoodTexture(): THREE.CanvasTexture | null {
  if (cachedCanvasTextures.has('painted_wood')) {
    return cachedCanvasTextures.get('painted_wood') ?? null;
  }
  if (typeof document === 'undefined') {
    cachedCanvasTextures.set('painted_wood', null);
    return null;
  }

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    cachedCanvasTextures.set('painted_wood', null);
    return null;
  }

  const rng = mulberry32(8842);
  const plankCount = 8;
  const plankH = size / plankCount;
  const palette = ['#b97c4c', '#9c6137', '#b27444', '#a5693d'];

  for (let row = 0; row < plankCount; row++) {
    const y0 = row * plankH;
    ctx.fillStyle = palette[row % palette.length];
    ctx.fillRect(0, y0, size, plankH);

    // Soft top highlight & lower shadow wash for storybook timber depth
    const wash = ctx.createLinearGradient(0, y0, 0, y0 + plankH);
    wash.addColorStop(0, 'rgba(255, 236, 206, 0.24)');
    wash.addColorStop(0.25, 'rgba(255, 236, 206, 0)');
    wash.addColorStop(0.8, 'rgba(72, 38, 16, 0)');
    wash.addColorStop(1, 'rgba(72, 38, 16, 0.22)');
    ctx.fillStyle = wash;
    ctx.fillRect(0, y0, size, plankH);

    // Painterly organic wood-grain waves
    ctx.lineCap = 'round';
    for (let g = 0; g < 14; g++) {
      const gy = y0 + 5 + rng() * (plankH - 10);
      ctx.strokeStyle =
        g % 3 === 0 ? 'rgba(255, 232, 198, 0.18)' : 'rgba(92, 50, 22, 0.22)';
      ctx.lineWidth = 1.1 + rng() * 1.9;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(
        size * 0.33,
        gy + (rng() - 0.5) * 7,
        size * 0.66,
        gy + (rng() - 0.5) * 7,
        size,
        gy
      );
      ctx.stroke();
    }

    // Subtle hand-painted wood knot
    if (row % 2 === 0) {
      const kx = 90 + ((row * 139) % (size - 180));
      const ky = y0 + plankH * (0.38 + rng() * 0.24);
      ctx.strokeStyle = 'rgba(84, 46, 20, 0.35)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(kx, ky, 14 + rng() * 8, 5 + rng() * 3, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Thin dark-brown ink plank groove
    ctx.fillStyle = '#4e2d18';
    ctx.fillRect(0, y0, size, 3);

    // Staggered vertical plank butt-joint + tiny inked nail dots
    const jointX = 56 + ((row * 173 + 70) % (size - 112));
    ctx.fillStyle = '#4e2d18';
    ctx.fillRect(jointX, y0, 2.5, plankH);
    ctx.fillStyle = 'rgba(56, 30, 14, 0.72)';
    ctx.beginPath();
    ctx.arc(jointX - 9, y0 + plankH * 0.3, 2.4, 0, Math.PI * 2);
    ctx.arc(jointX - 9, y0 + plankH * 0.72, 2.4, 0, Math.PI * 2);
    ctx.arc(jointX + 11, y0 + plankH * 0.3, 2.4, 0, Math.PI * 2);
    ctx.arc(jointX + 11, y0 + plankH * 0.72, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  tex.userData = { ...(tex.userData || {}), isCachedSharedTexture: true };
  cachedCanvasTextures.set('painted_wood', tex);
  return tex;
}

/**
 * Hand-painted 512x512 4-pane glowing timber window CanvasTexture
 * with luminous golden-orange gradient (#ffe08a -> #ff9d3b), cozy curtain silhouettes,
 * diagonal glass shimmer, and dark-oak frame mullions. Cached in Map, headless-Node safe.
 */
export function createGlowingWindowTexture(): THREE.CanvasTexture | null {
  if (cachedCanvasTextures.has('glowing_window')) {
    return cachedCanvasTextures.get('glowing_window') ?? null;
  }
  if (typeof document === 'undefined') {
    cachedCanvasTextures.set('glowing_window', null);
    return null;
  }

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    cachedCanvasTextures.set('glowing_window', null);
    return null;
  }

  // Luminous golden-amber radial hearth glow (#ffe08a -> #ff9d3b)
  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.44,
    24,
    size * 0.5,
    size * 0.5,
    size * 0.64
  );
  grad.addColorStop(0.0, '#fff7d4');
  grad.addColorStop(0.32, '#ffe08a');
  grad.addColorStop(0.76, '#ff9d3b');
  grad.addColorStop(1.0, '#dc6f1e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Soft storybook cozy curtains draped in upper left & right corners
  ctx.fillStyle = 'rgba(182, 76, 52, 0.32)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(155, 0);
  ctx.quadraticCurveTo(92, 175, 0, 270);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(size - 155, 0);
  ctx.quadraticCurveTo(size - 92, 175, size, 270);
  ctx.closePath();
  ctx.fill();

  // Hand-painted warm diagonal glass highlights
  ctx.strokeStyle = 'rgba(255, 252, 232, 0.36)';
  ctx.lineWidth = 18;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(86, 178);
  ctx.lineTo(192, 72);
  ctx.moveTo(318, 412);
  ctx.lineTo(426, 304);
  ctx.stroke();

  // Dark-oak 4-pane window casing & mullions + thin dark ink bevel lines
  const frameW = 34;
  const mullionW = 24;
  ctx.fillStyle = '#5c3a21';
  ctx.fillRect(0, 0, size, frameW);
  ctx.fillRect(0, size - frameW, size, frameW);
  ctx.fillRect(0, 0, frameW, size);
  ctx.fillRect(size - frameW, 0, frameW, size);
  ctx.fillRect(size / 2 - mullionW / 2, 0, mullionW, size);
  ctx.fillRect(0, size / 2 - mullionW / 2, size, mullionW);

  ctx.strokeStyle = '#3b2212';
  ctx.lineWidth = 4;
  ctx.strokeRect(frameW, frameW, size - frameW * 2, size - frameW * 2);
  ctx.strokeRect(size / 2 - mullionW / 2, frameW, mullionW, size - frameW * 2);
  ctx.strokeRect(frameW, size / 2 - mullionW / 2, size - frameW * 2, mullionW);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  tex.userData = { ...(tex.userData || {}), isCachedSharedTexture: true };
  cachedCanvasTextures.set('glowing_window', tex);
  return tex;
}

/**
 * Hand-painted 512x256 parchment Hokkaido Island Map CanvasTexture for the Real Estate Booth tabletop.
 */
export function createIslandMapCanvasTexture(): THREE.CanvasTexture | null {
  if (cachedCanvasTextures.has('island_blueprint_map')) {
    return cachedCanvasTextures.get('island_blueprint_map') ?? null;
  }
  if (typeof document === 'undefined') {
    cachedCanvasTextures.set('island_blueprint_map', null);
    return null;
  }

  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    cachedCanvasTextures.set('island_blueprint_map', null);
    return null;
  }

  // Warm storybook parchment border + turquoise ocean
  ctx.fillStyle = '#f6e7c8';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#6ec8ea';
  ctx.fillRect(16, 16, w - 32, h - 32);

  // Soft snow-white rounded island silhouette
  ctx.fillStyle = '#f3f8fd';
  ctx.strokeStyle = '#5c3a21';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(54, 40, w - 108, h - 80, 36);
  ctx.fill();
  ctx.stroke();

  // Blue 7-lane racing track across center
  ctx.fillStyle = '#568cc8';
  ctx.beginPath();
  ctx.roundRect(118, 108, 224, 40, 8);
  ctx.fill();
  ctx.strokeStyle = '#eef6ff';
  ctx.lineWidth = 2;
  for (let y = 116; y <= 140; y += 8) {
    ctx.beginPath();
    ctx.moveTo(124, y);
    ctx.lineTo(336, y);
    ctx.stroke();
  }

  // North Village plotted houses (mini red/emerald/gold roofs) + Onsen pool dot
  ctx.fillStyle = '#8be0e8';
  ctx.beginPath();
  ctx.ellipse(140, 72, 20, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#4e342e';
  ctx.lineWidth = 2;
  ctx.stroke();

  const houseDots: Array<[number, number, string]> = [
    [206, 68, '#b8533c'],
    [244, 68, '#2d7d67'],
    [282, 68, '#d97706'],
    [320, 68, '#6d28d9'],
  ];
  for (const [hx, hy, col] of houseDots) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(hx - 11, hy + 4);
    ctx.lineTo(hx, hy - 10);
    ctx.lineTo(hx + 11, hy + 4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#3b2212';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Dashed cobblestone road lines & compass mark
  ctx.strokeStyle = '#8b6f56';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(156, 86);
  ctx.lineTo(340, 86);
  ctx.stroke();
  ctx.setLineDash([]);

  // Compass rose in bottom-right corner
  ctx.strokeStyle = '#5c3a21';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(w - 46, h - 44, 14, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w - 46, h - 56);
  ctx.lineTo(w - 46, h - 32);
  ctx.moveTo(w - 58, h - 44);
  ctx.lineTo(w - 34, h - 44);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  tex.userData = { ...(tex.userData || {}), isCachedSharedTexture: true };
  cachedCanvasTextures.set('island_blueprint_map', tex);
  return tex;
}

/**
 * Helper: deterministic organic displacement on an IcosahedronGeometry(1, 1) keyed by
 * rounded vertex position so adjacent triangle seams remain 100% airtight.
 */
function buildDisplacedOrganicRockGeo(variant: number, ySquash: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const rng = mulberry32(19001 + variant * 997);
  const offsetByKey = new Map<string, number>();

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const key = `${Math.round(vx * 1000)}_${Math.round(vy * 1000)}_${Math.round(vz * 1000)}`;
    let factor = offsetByKey.get(key);
    if (factor === undefined) {
      factor = 0.84 + rng() * 0.34;
      offsetByKey.set(key, factor);
    }
    const flatBottom = vy < -0.15 ? 0.72 : 1.0;
    pos.setXYZ(i, vx * factor, vy * factor * ySquash * flatBottom, vz * factor);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a stylized Ghibli / Ni no Kuni organic boulder (`IcosahedronGeometry(radius, 1)`)
 * with seeded irregular vertex sculpting, squashed Y (0.65-0.85), and a plump rounded
 * snow cap (`scaleY: 0.45`) perched naturally on top. Reuses cached shared geometry variants & materials.
 */
export function createOrganicRock(
  radius = 0.6,
  seed = 1,
  opts?: { rockColorHex?: string; snowCap?: boolean; outline?: boolean; contactShadow?: boolean }
): THREE.Group {
  const rng = mulberry32(Math.abs(Math.floor(seed * 733)) + 31);
  const variant = Math.abs(Math.floor(seed)) % 6;
  const ySquash = 0.65 + rng() * 0.2; // 0.65..0.85

  const rockGeo = getCachedSharedGeometry(`organic_rock_v${variant}`, () =>
    buildDisplacedOrganicRockGeo(variant, 0.74)
  );
  const palette = ['#7b8598', '#6b7588', '#8992a4'];
  const rockHex = opts?.rockColorHex ?? palette[variant % palette.length];
  const allowOutline = opts?.outline !== false;

  const rockMat = getCachedToonMaterial(`rock_${rockHex}_${allowOutline ? 'o1' : 'o0'}`, {
    color: rockHex,
    outline: allowOutline,
    outlineThickness: 0.0034,
  });

  const group = new THREE.Group();
  const rockMesh = new THREE.Mesh(rockGeo, rockMat);
  rockMesh.scale.set(radius * (0.94 + rng() * 0.16), radius * (ySquash / 0.74), radius * (0.92 + rng() * 0.18));
  rockMesh.position.y = radius * ySquash * 0.48;
  rockMesh.rotation.y = rng() * Math.PI * 2;
  rockMesh.castShadow = true;
  rockMesh.receiveShadow = true;
  group.add(rockMesh);

  if (opts?.snowCap !== false) {
    const snowCapGeo = getCachedSharedGeometry(`organic_rock_snow_v${variant % 3}`, () =>
      buildDisplacedOrganicRockGeo(variant % 3 + 11, 1.0)
    );
    const snowMat = getCachedToonMaterial(`snow_rock_cap_${allowOutline ? 'o1' : 'o0'}`, {
      color: ROOF_SNOW_WHITE_HEX,
      emissive: '#f4faff',
      emissiveIntensity: 0.1,
      outline: allowOutline,
      outlineThickness: 0.0028,
    });
    const snowCap = new THREE.Mesh(snowCapGeo, snowMat);
    // Plump snow dome perched atop rock (scaleY: 0.45)
    snowCap.scale.set(radius * 0.84, radius * 0.45, radius * 0.82);
    snowCap.position.set(
      (rng() - 0.5) * radius * 0.1,
      radius * ySquash * 0.94,
      (rng() - 0.5) * radius * 0.1
    );
    snowCap.rotation.y = rng() * Math.PI * 2;
    snowCap.receiveShadow = true;
    group.add(snowCap);
  }

  if (opts?.contactShadow) {
    group.add(
      createSoftContactShadowMesh(radius * 1.24, radius * 1.18, {
        y: CONTACT_SHADOW_DEFAULT_Y,
        opacity: 0.32,
      })
    );
  }

  return group;
}

/**
 * Helper: builds a scalloped spruce cone geometry where the bottom rim vertices undulate
 * organically with `sin(angle * 7 + phase)` like real layered snow-pine boughs.
 */
function buildScallopedPineConeGeo(
  radius: number,
  height: number,
  lobePhase: number,
  isSnowLayer: boolean
): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(radius, height, 21, 3, false);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const halfH = height * 0.5;

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const radial = Math.hypot(vx, vz);
    if (radial < 0.0001) continue;

    // Normalized distance from tip (0) down to skirt (1)
    const downFrac = Math.max(0, Math.min(1, (halfH - vy) / Math.max(0.001, height)));
    if (downFrac > 0.25) {
      const ang = Math.atan2(vz, vx);
      const wave = Math.sin(ang * 7 + lobePhase);
      const flare = 1 + wave * (isSnowLayer ? 0.15 : 0.17) * downFrac;
      const droop = -Math.max(0, wave) * height * (isSnowLayer ? 0.11 : 0.13) * downFrac * downFrac;
      pos.setXYZ(i, vx * flare, vy + droop, vz * flare);
    }
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a stylized Ghibli / Ni no Kuni Scalloped Snow Pine Tree (3-4 tiers)
 * with `sin(angle * 7)` wavy spruce skirts in pastel blue-green (#4f8f7b / #62a38d)
 * and matching scalloped white snow mantles on every tier.
 *
 * Uses shared cached geometry variants across the island to keep GPU draw memory ultra-low.
 * Exposes `group.userData.crown` for gentle wind sway animations.
 */
export function createScallopedSnowPine(height = 5.2, seed = 1): THREE.Group {
  const rng = mulberry32(Math.abs(Math.floor(seed * 1301)) + 7);
  const variant = Math.abs(Math.floor(seed)) % 4;
  const tierCount = height >= 4.0 ? 4 : 3;
  const baseCanonicalHeight = tierCount === 4 ? 5.2 : 3.6;
  const scaleFactor = Math.max(0.25, height / baseCanonicalHeight);

  const trunkMat = getCachedToonMaterial('pine_trunk_warm', {
    color: '#7d5030',
    outline: true,
    outlineThickness: 0.0036,
  });
  const pineDarkMat = getCachedToonMaterial('pine_foliage_4f8f7b', {
    color: '#4f8f7b',
    outline: true,
    outlineThickness: 0.0038,
  });
  const pineLightMat = getCachedToonMaterial('pine_foliage_62a38d', {
    color: '#62a38d',
    outline: true,
    outlineThickness: 0.0038,
  });
  const snowMantleMat = getCachedToonMaterial('pine_snow_mantle', {
    color: ROOF_SNOW_WHITE_HEX,
    emissive: '#f4faff',
    emissiveIntensity: 0.11,
    outline: true,
    outlineThickness: 0.003,
  });
  const snowBaseMat = getCachedToonMaterial('pine_snow_ground_mound', {
    color: ISLAND_SNOW_GROUND_HEX,
    outline: false,
  });

  const tree = new THREE.Group();

  // Soft radial contact shadow under pine tree base (exact world Y = 0.018 after scaleFactor)
  tree.add(
    createSoftContactShadowMesh(2.15, 2.15, {
      y: CONTACT_SHADOW_DEFAULT_Y / scaleFactor,
      opacity: 0.32,
    })
  );

  // Soft snow mound at tree base (outline disabled to blend smoothly into island snow)
  const baseMoundGeo = getCachedSharedGeometry('pine_base_snow_mound', () => {
    const g = new THREE.SphereGeometry(1.05, 12, 8);
    g.scale(1.18, 0.28, 1.18);
    return g;
  });
  const baseMound = new THREE.Mesh(baseMoundGeo, snowBaseMat);
  baseMound.position.y = 0.04;
  baseMound.receiveShadow = true;
  tree.add(baseMound);

  // Tapered warm timber trunk
  const trunkGeo = getCachedSharedGeometry('pine_trunk_canonical', () =>
    new THREE.CylinderGeometry(0.18, 0.32, 1.55, 8)
  );
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 0.76;
  trunk.castShadow = true;
  tree.add(trunk);

  const crown = new THREE.Group();
  crown.position.y = 1.12;

  const tiers: ReadonlyArray<[number, number, number]> =
    tierCount === 4
      ? [
          [1.82, 1.55, 0.56],
          [1.46, 1.42, 1.52],
          [1.1, 1.28, 2.42],
          [0.72, 1.14, 3.24],
        ]
      : [
          [1.42, 1.24, 0.42],
          [1.06, 1.12, 1.24],
          [0.68, 0.98, 1.98],
        ];

  tiers.forEach(([r, h, yOff], ti) => {
    const phase = variant * 0.75 + ti * 0.52;
    const foliageGeo = getCachedSharedGeometry(
      `scalloped_pine_f_t${tierCount}_v${variant}_l${ti}`,
      () => buildScallopedPineConeGeo(r, h, phase, false)
    );
    const snowGeo = getCachedSharedGeometry(
      `scalloped_pine_s_t${tierCount}_v${variant}_l${ti}`,
      () => buildScallopedPineConeGeo(r * 0.94, h * 0.54, phase, true)
    );

    const foliage = new THREE.Mesh(foliageGeo, ti % 2 === 0 ? pineDarkMat : pineLightMat);
    foliage.position.y = yOff;
    foliage.castShadow = true;
    foliage.receiveShadow = true;

    const snowCap = new THREE.Mesh(snowGeo, snowMantleMat);
    snowCap.position.y = yOff + h * 0.25;
    snowCap.receiveShadow = true;

    crown.add(foliage, snowCap);
  });

  // Plump rounded treetop snow puff
  const tipGeo = getCachedSharedGeometry('pine_tip_snow_puff', () => {
    const g = new THREE.SphereGeometry(0.28, 10, 8);
    g.scale(1.08, 0.82, 1.08);
    return g;
  });
  const tipSnow = new THREE.Mesh(tipGeo, snowMantleMat);
  tipSnow.position.y = tierCount === 4 ? 3.86 : 2.52;
  crown.add(tipSnow);

  tree.add(crown);
  tree.rotation.y = rng() * Math.PI * 2;
  tree.scale.setScalar(scaleFactor);
  tree.userData.crown = crown;
  return tree;
}

/**
 * Creates a thick, cozy Ghibli Snow Roof Overhang (`ExtrudeGeometry` with `bevelEnabled: true`)
 * topped with overlapping plump rounded snow-blobs hugging both eaves and tiny translucent
 * sky-ice icicles (`ConeGeometry`, `#c9ecff`, `outlineParameters.visible = false`) hanging beneath.
 *
 * Local origin sits at the base center of the gable (`Y = 0`), ridge runs along Z.
 */
export function createSnowRoofOverhang(
  width: number,
  depth: number,
  slopeAngle = 0.72,
  opts?: { roofColorHex?: string; includeIcicles?: boolean; seed?: number }
): THREE.Group {
  const safeSlope = Math.max(0.35, Math.min(1.15, slopeAngle));
  const halfW = width * 0.5;
  const ridgeH = Math.max(0.45, halfW * Math.tan(safeSlope));
  const roofHex = opts?.roofColorHex ?? '#9a3412';
  const rng = mulberry32(Math.abs(Math.floor((opts?.seed ?? 7) * 521)) + 19);

  const group = new THREE.Group();

  const roofMat = getCachedToonMaterial(`roof_overhang_${roofHex}`, {
    color: roofHex,
    outline: true,
    outlineThickness: 0.0038,
  });
  const snowMat = getCachedToonMaterial('roof_snow_blanket', {
    color: ROOF_SNOW_WHITE_HEX,
    emissive: '#f4faff',
    emissiveIntensity: 0.12,
    outline: true,
    outlineThickness: 0.0032,
  });
  // Tiny icicles & edge frost puffs disable outline for clean bright colors + mobile GPU savings
  const icicleMat = getCachedToonMaterial('roof_icicle_c9ecff', {
    color: '#c9ecff',
    emissive: '#8fd7ff',
    emissiveIntensity: 0.22,
    outline: false,
    transparent: true,
    opacity: 0.84,
  });

  // 1. Thick bevelled timber gable under-roof
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-halfW, 0);
  roofShape.lineTo(0, ridgeH);
  roofShape.lineTo(halfW, 0);
  roofShape.closePath();

  const underBevel = Math.min(0.09, depth * 0.04);
  const underDepth = Math.max(0.14, depth - underBevel * 2);
  const underGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: underDepth,
    bevelEnabled: true,
    bevelThickness: underBevel,
    bevelSize: Math.min(0.07, width * 0.02),
    bevelSegments: 3,
    curveSegments: 8,
  });
  underGeo.translate(0, 0, -underDepth * 0.5);
  underGeo.computeVertexNormals();
  const underMesh = new THREE.Mesh(underGeo, roofMat);
  underMesh.castShadow = true;
  underMesh.receiveShadow = true;
  group.add(underMesh);

  // 2. Thick curved snow blanket draped generously over the gable slopes
  const snowPadW = halfW + 0.16;
  const snowThick = Math.min(0.28, Math.max(0.16, ridgeH * 0.16));
  const innerW = Math.max(0.2, snowPadW - snowThick * 0.88);
  const innerH = Math.max(0.15, ridgeH - snowThick * 0.9);

  const snowShape = new THREE.Shape();
  snowShape.moveTo(-snowPadW, -0.05);
  snowShape.quadraticCurveTo(-snowPadW * 0.5, ridgeH * 0.62, 0, ridgeH + snowThick * 0.62);
  snowShape.quadraticCurveTo(snowPadW * 0.5, ridgeH * 0.62, snowPadW, -0.05);
  snowShape.lineTo(innerW, -0.05);
  snowShape.lineTo(0, innerH);
  snowShape.lineTo(-innerW, -0.05);
  snowShape.closePath();

  const snowDepth = Math.max(0.16, depth + 0.08);
  const snowGeo = new THREE.ExtrudeGeometry(snowShape, {
    depth: snowDepth,
    bevelEnabled: true,
    bevelThickness: 0.11,
    bevelSize: 0.09,
    bevelSegments: 3,
    curveSegments: 10,
  });
  snowGeo.translate(0, 0.03, -snowDepth * 0.5);
  snowGeo.computeVertexNormals();
  const snowMesh = new THREE.Mesh(snowGeo, snowMat);
  snowMesh.castShadow = true;
  snowMesh.receiveShadow = true;
  group.add(snowMesh);

  // 3. Plump overlapping rounded snow-blobs lining both left & right roof eaves
  const snowBlobGeo = getCachedSharedGeometry('roof_eave_snow_blob', () =>
    new THREE.SphereGeometry(1, 9, 7)
  );
  const blobCount = Math.max(4, Math.min(9, Math.round(depth / 0.58)));
  for (const side of [-1, 1]) {
    for (let i = 0; i < blobCount; i++) {
      const frac = blobCount === 1 ? 0.5 : i / (blobCount - 1);
      const bz = -depth * 0.48 + frac * depth * 0.96;
      const rScale = 0.22 + rng() * 0.11;
      const blob = new THREE.Mesh(snowBlobGeo, snowMat);
      blob.scale.set(rScale * 1.12, rScale * 0.72, rScale * 1.48);
      blob.position.set(
        side * (snowPadW - 0.03 + (rng() - 0.5) * 0.05),
        0.05 + (rng() - 0.5) * 0.04,
        bz
      );
      group.add(blob);
    }
  }

  // 4. Tiny translucent crystal icicles hanging under the snowy eaves (outline: false!)
  if (opts?.includeIcicles !== false) {
    const icicleGeo = getCachedSharedGeometry('roof_icicle_cone_down', () => {
      const g = new THREE.ConeGeometry(0.042, 1, 5);
      g.rotateX(Math.PI); // point tip downward (-Y)
      return g;
    });
    const icicleCount = Math.max(4, Math.min(10, Math.round(depth / 0.52)));
    for (const side of [-1, 1]) {
      for (let i = 0; i < icicleCount; i++) {
        const frac = (i + 0.5) / icicleCount;
        const iz = -depth * 0.46 + frac * depth * 0.92 + (rng() - 0.5) * 0.1;
        const len = 0.2 + rng() * 0.22;
        const icicle = new THREE.Mesh(icicleGeo, icicleMat);
        icicle.scale.set(0.85 + rng() * 0.45, len, 0.85 + rng() * 0.45);
        icicle.position.set(side * (snowPadW - 0.04), -len * 0.45 - 0.02, iz);
        group.add(icicle);
      }
    }
  }

  return group;
}

/**
 * Samples the organic rounded-rectangle Hokkaido peninsula perimeter points in 2D shape space.
 * When `southBayBulge > 0`, gently extends a sculpted semi-circular coastal promontory at X = 0
 * on the `southEdgeSign` side (`+1` for ExtrudeGeometry rotated +PI/2, `-1` for ShapeGeometry rotated -PI/2)
 * to cradle the South Semi-Circular Fountain Plaza and Ocean Overlook Terrace.
 */
export function sampleOrganicIslandPerimeterPoints(
  width: number,
  depth: number,
  cornerRadius = 24,
  waveAmp = 1.05,
  opts?: { southBayBulge?: number; southEdgeSign?: 1 | -1 }
): THREE.Vector2[] {
  const halfW = width * 0.5;
  const halfD = depth * 0.5;
  const r = Math.max(2, Math.min(cornerRadius, halfW - 1, halfD - 1));
  const innerW = halfW - r;
  const innerD = halfD - r;
  const southBayBulge = opts?.southBayBulge ?? 0;
  const southEdgeSign = opts?.southEdgeSign ?? 1;
  const bayHalfSpan = 24;

  const pts: THREE.Vector2[] = [];
  const pushPoint = (x: number, y: number, nx: number, ny: number, angleParam: number) => {
    const wave =
      waveAmp > 0
        ? (Math.cos(angleParam * 8) * 0.62 + Math.cos(angleParam * 12) * 0.38) * waveAmp
        : 0;
    let bulge = 0;
    if (southBayBulge > 0 && ny * southEdgeSign > 0.5 && Math.abs(x) < bayHalfSpan) {
      const c = Math.cos((x / bayHalfSpan) * (Math.PI * 0.5));
      bulge = southBayBulge * c * c;
    }
    pts.push(new THREE.Vector2(x + nx * wave, y + ny * (wave + bulge)));
  };

  // Bottom edge (-innerW -> +innerW at y = -halfD)
  const edgeStepsH = 20;
  for (let i = 0; i < edgeStepsH; i++) {
    const t = i / edgeStepsH;
    const x = -innerW + t * (innerW * 2);
    pushPoint(x, -halfD, 0, -1, Math.atan2(-halfD, x));
  }
  // Bottom-Right corner arc (-PI/2 -> 0)
  const arcSteps = 12;
  for (let i = 0; i < arcSteps; i++) {
    const a = -Math.PI / 2 + (i / arcSteps) * (Math.PI / 2);
    const cx = innerW + Math.cos(a) * r;
    const cy = -innerD + Math.sin(a) * r;
    pushPoint(cx, cy, Math.cos(a), Math.sin(a), Math.atan2(cy, cx));
  }
  // Right edge (-innerD -> +innerD at x = +halfW)
  const edgeStepsV = 12;
  for (let i = 0; i < edgeStepsV; i++) {
    const t = i / edgeStepsV;
    const y = -innerD + t * (innerD * 2);
    pushPoint(halfW, y, 1, 0, Math.atan2(y, halfW));
  }
  // Top-Right corner arc (0 -> PI/2)
  for (let i = 0; i < arcSteps; i++) {
    const a = (i / arcSteps) * (Math.PI / 2);
    const cx = innerW + Math.cos(a) * r;
    const cy = innerD + Math.sin(a) * r;
    pushPoint(cx, cy, Math.cos(a), Math.sin(a), Math.atan2(cy, cx));
  }
  // Top edge (+innerW -> -innerW at y = +halfD)
  for (let i = 0; i < edgeStepsH; i++) {
    const t = i / edgeStepsH;
    const x = innerW - t * (innerW * 2);
    pushPoint(x, halfD, 0, 1, Math.atan2(halfD, x));
  }
  // Top-Left corner arc (PI/2 -> PI)
  for (let i = 0; i < arcSteps; i++) {
    const a = Math.PI / 2 + (i / arcSteps) * (Math.PI / 2);
    const cx = -innerW + Math.cos(a) * r;
    const cy = innerD + Math.sin(a) * r;
    pushPoint(cx, cy, Math.cos(a), Math.sin(a), Math.atan2(cy, cx));
  }
  // Left edge (+innerD -> -innerD at x = -halfW)
  for (let i = 0; i < edgeStepsV; i++) {
    const t = i / edgeStepsV;
    const y = innerD - t * (innerD * 2);
    pushPoint(-halfW, y, -1, 0, Math.atan2(y, -halfW));
  }
  // Bottom-Left corner arc (PI -> 3PI/2)
  for (let i = 0; i < arcSteps; i++) {
    const a = Math.PI + (i / arcSteps) * (Math.PI / 2);
    const cx = -innerW + Math.cos(a) * r;
    const cy = -innerD + Math.sin(a) * r;
    pushPoint(cx, cy, Math.cos(a), Math.sin(a), Math.atan2(cy, cx));
  }

  return pts;
}

/**
 * Generates an organic rounded-rectangle 2D THREE.Shape centered at (0, 0)
 * with smooth rounded corners (`cornerRadius`) plus gentle coastal wave undulation
 * and optional South Fountain Bay promontory.
 */
export function createOrganicRoundedIslandShape(
  width: number,
  depth: number,
  cornerRadius = 24,
  waveAmp = 1.05,
  opts?: { southBayBulge?: number; southEdgeSign?: 1 | -1 }
): THREE.Shape {
  const pts = sampleOrganicIslandPerimeterPoints(width, depth, cornerRadius, waveAmp, opts);
  const shape = new THREE.Shape(pts);
  shape.closePath();
  return shape;
}

/**
 * Builds an organic rounded-rectangle Hokkaido snow island ExtrudeGeometry
 * whose top surface sits strictly flat at Y = 0 and overhangs as a plump rounded snow cap
 * down to Y = -thickness (default -0.78) above the rocky coastal cliff skirt.
 * Remaps UVs cleanly to world-scale tiling so hand-painted snow drifts never stretch!
 */
export function createOrganicRoundedIslandGeometry(
  width: number,
  depth: number,
  cornerRadius = 24,
  thickness = 0.78,
  southBayBulge = 3.8
): THREE.ExtrudeGeometry {
  const shape = createOrganicRoundedIslandShape(width, depth, cornerRadius, 1.05, {
    southBayBulge,
    southEdgeSign: 1,
  });
  const bevelT = Math.min(0.24, thickness * 0.32);
  const coreDepth = Math.max(0.22, thickness - bevelT * 2);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    bevelEnabled: true,
    bevelThickness: bevelT,
    bevelSize: 0.72,
    bevelSegments: 4,
    curveSegments: 8,
  });

  // ExtrudeGeometry builds along +Z (0..coreDepth) with bevel (-bevelT..coreDepth+bevelT).
  // Rotating X by +PI/2 maps shape +Y -> world +Z, and +Z extrude depth -> world -Y (downward cliff).
  geo.rotateX(Math.PI / 2);
  // Shift vertically so the top surface rests cleanly at Y = 0 (descending down to -thickness)
  geo.translate(0, -bevelT, 0);

  // Remap planar world-scale UVs so snow drift texture repeats evenly with zero distortion
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  if (pos && uv) {
    const uvScale = 1 / 28;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) * uvScale, pos.getZ(i) * uvScale);
    }
    uv.needsUpdate = true;
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the 2nd-tier sculpted rocky cliff skirt descending beneath the overhanging snow cap
 * (`topY = -0.52` down to `bottomY = -3.1`, flaring outward by `taperOut` so the elevated cliff face
 * reads clearly with depth and sunlight shading from both Overview and Street-Walk angles).
 */
export function createIslandCliffSkirtGeometry(
  width: number,
  depth: number,
  cornerRadius = 24,
  opts?: {
    topY?: number;
    bottomY?: number;
    taperOut?: number;
    southBayBulge?: number;
  }
): THREE.BufferGeometry {
  const topY = opts?.topY ?? -0.52;
  const bottomY = opts?.bottomY ?? -3.15;
  const midY = topY + (bottomY - topY) * 0.48;
  const taperOut = opts?.taperOut ?? 2.0;
  const southBayBulge = opts?.southBayBulge ?? 3.8;

  // 3 stacked perimeter rings (top tucked slightly under snow lip, mid faceted ledge, flared cliff foot)
  const topPts = sampleOrganicIslandPerimeterPoints(width - 0.15, depth - 0.15, cornerRadius, 1.05, {
    southBayBulge,
    southEdgeSign: 1,
  });
  const midPts = sampleOrganicIslandPerimeterPoints(
    width + taperOut * 1.05,
    depth + taperOut * 1.05,
    cornerRadius + taperOut * 0.45,
    1.28,
    { southBayBulge: southBayBulge + 0.35, southEdgeSign: 1 }
  );
  const botPts = sampleOrganicIslandPerimeterPoints(
    width + taperOut * 2.15,
    depth + taperOut * 2.15,
    cornerRadius + taperOut * 0.9,
    1.45,
    { southBayBulge: southBayBulge + 0.75, southEdgeSign: 1 }
  );

  const count = Math.min(topPts.length, midPts.length, botPts.length);
  const rings = [
    { pts: topPts, y: topY, v: 1 },
    { pts: midPts, y: midY, v: 0.5 },
    { pts: botPts, y: bottomY, v: 0 },
  ];

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let rIdx = 0; rIdx < rings.length; rIdx++) {
    const ring = rings[rIdx];
    for (let i = 0; i <= count; i++) {
      const p = ring.pts[i % count];
      // Subtle rocky chiseled step variance on mid ring for stylized diorama cliff texture
      const rockyJut = rIdx === 1 ? ((i % 3 === 0 ? 0.28 : -0.14)) : 0;
      const len = Math.hypot(p.x, p.y) || 1;
      const wx = p.x + (p.x / len) * rockyJut;
      const wz = p.y + (p.y / len) * rockyJut;
      positions.push(wx, ring.y, wz);
      uvs.push((i / count) * 18, ring.v);
    }
  }

  const stride = count + 1;
  for (let rIdx = 0; rIdx < rings.length - 1; rIdx++) {
    const rowA = rIdx * stride;
    const rowB = (rIdx + 1) * stride;
    for (let i = 0; i < count; i++) {
      const a = rowA + i;
      const b = rowA + i + 1;
      const c = rowB + i;
      const d = rowB + i + 1;
      // Winding ensures outward-facing normals around CCW perimeter in XZ (shape +Y -> world +Z)
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a flat organic rounded shoreline foam ring (`ShapeGeometry` on XZ plane)
 * that hugs the exact curved contour of `createOrganicRoundedIslandGeometry` + cliff foot.
 */
export function createRoundedShoreFoamGeometry(
  width: number,
  depth: number,
  cornerRadius = 24,
  expand = 2.6,
  southBayBulge = 3.8
): THREE.ShapeGeometry {
  const shape = createOrganicRoundedIslandShape(
    width + expand * 2,
    depth + expand * 2,
    cornerRadius + expand * 0.85,
    1.18,
    {
      southBayBulge: southBayBulge > 0 ? southBayBulge + expand * 0.25 : 0,
      southEdgeSign: -1,
    }
  );
  const geo = new THREE.ShapeGeometry(shape, 12);
  // Rotate X by -PI/2 so face normal points strictly UP (+Y) and shape -Y -> world +Z (South)
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/**
 * Generates (and caches) a 128x128 soft radial-gradient CanvasTexture in muted slate-blue
 * (`#5a7599`) for grounded contact shadows under characters, buildings, and snow pines.
 * Headless-safe (returns null in Node tests).
 */
export function createSoftContactShadowTexture(): THREE.CanvasTexture | null {
  if (cachedContactShadowTexture) return cachedContactShadowTexture;
  if (typeof document === 'undefined') return null;

  const size = 128;
  const canvas = document.createElement('canvas');
  if (!canvas || typeof canvas.getContext !== 'function') return null;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof ctx.createRadialGradient !== 'function') return null;

  const half = size * 0.5;
  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
  // Soft cool blue-violet contact shadow (#5c7aa3 -> rgb(92, 122, 163))
  grad.addColorStop(0.0, 'rgba(92, 122, 163, 1.0)');
  grad.addColorStop(0.45, 'rgba(92, 122, 163, 0.74)');
  grad.addColorStop(0.78, 'rgba(92, 122, 163, 0.24)');
  grad.addColorStop(1.0, 'rgba(92, 122, 163, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  tex.userData = { ...(tex.userData || {}), isCachedSharedTexture: true };
  cachedContactShadowTexture = tex;
  return tex;
}

/**
 * Creates a lightweight shared Soft Contact Shadow disc (`#5c7aa3`, radial gradient,
 * `opacity: 0.28–0.35`, resting flush at `Y = 0.018`) so characters, buildings, rocks,
 * and snow pines look grounded on the pale-blue snow with zero extra GPU materials.
 */
export function createSoftContactShadowMesh(
  radiusX: number,
  radiusZ = radiusX,
  opts?: { y?: number; opacity?: number; offsetX?: number; offsetZ?: number }
): THREE.Mesh {
  const geo = getCachedSharedGeometry('soft_contact_shadow_disc_unit', () => {
    const g = new THREE.CircleGeometry(1, 24);
    g.rotateX(-Math.PI / 2);
    return g;
  });

  const opacity = opts?.opacity ?? CONTACT_SHADOW_OPACITY;
  const opKey = opacity.toFixed(2);
  let mat = cachedContactShadowMaterials.get(opKey);
  if (!mat) {
    const tex = createSoftContactShadowTexture();
    const params: THREE.MeshBasicMaterialParameters = {
      color: tex ? 0xffffff : CONTACT_SHADOW_COLOR,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    };
    if (tex) params.map = tex;
    mat = new THREE.MeshBasicMaterial(params);
    mat.userData = {
      ...(mat.userData || {}),
      outlineParameters: { visible: false },
      isCachedSharedResource: true,
    };
    cachedContactShadowMaterials.set(opKey, mat);
  }

  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.set(Math.max(0.1, radiusX), 1, Math.max(0.1, radiusZ));
  mesh.position.set(opts?.offsetX ?? 0, opts?.y ?? CONTACT_SHADOW_DEFAULT_Y, opts?.offsetZ ?? 0);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 2;
  mesh.userData = {
    ...(mesh.userData || {}),
    isContactShadow: true,
  };
  return mesh;
}



