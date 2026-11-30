import * as THREE from 'three';
import type {
  DeviceTier,
  QualityConfig,
  QualityMode,
  ResolvedQualityTier,
} from '@/types/game_types';

export type { DeviceTier, QualityConfig, QualityMode, ResolvedQualityTier };

const QUALITY_STORAGE_KEY = 'waist_quality_mode';
export const MAX_RENDERER_PIXEL_RATIO = 2;

export function detectDeviceTier(): DeviceTier {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'desktop';
  }
  const ua = navigator.userAgent || '';
  const w = Math.min(window.innerWidth || 1280, window.screen?.width || 1280);
  const maxTouch = navigator.maxTouchPoints || 0;

  const isIpad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTouch > 1);
  const isAndroidTablet = /Android/i.test(ua) && !/Mobile/i.test(ua);
  if (isIpad || isAndroidTablet) return 'tablet';

  const isMobileUa = /iPhone|iPod|Android.*Mobile|Windows Phone|Mobile/i.test(ua);
  if (isMobileUa || (maxTouch > 0 && w < 768)) return 'mobile';

  if (maxTouch > 0 && w < 1024) return 'tablet';
  return 'desktop';
}

export function loadQualityMode(): QualityMode {
  if (typeof window === 'undefined') return 'auto';
  try {
    const raw = localStorage.getItem(QUALITY_STORAGE_KEY);
    if (raw === 'auto' || raw === 'high' || raw === 'medium' || raw === 'lite') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

export function saveQualityMode(mode: QualityMode): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(QUALITY_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

export function resolveQualityTier(mode: QualityMode, device?: DeviceTier): ResolvedQualityTier {
  if (mode === 'high' || mode === 'medium' || mode === 'lite') {
    return mode;
  }
  const d = device ?? detectDeviceTier();
  if (d === 'mobile') return 'lite';
  if (d === 'tablet') return 'medium';
  return 'high';
}

export function getQualityConfig(mode: QualityMode = 'auto'): QualityConfig {
  const device = detectDeviceTier();
  const tier = resolveQualityTier(mode, device);

  if (tier === 'lite') {
    return {
      tier: 'lite',
      device,
      maxPixelRatio: 1.25,
      antialias: false,
      shadowMapSize: 512,
      shadowType: THREE.BasicShadowMap,
      enableBloom: false,
      bloomResolutionScale: 0,
      oceanSegments: 20,
      oceanFrameSkip: 4,
      rainCount: 160,
      starCount: 80,
    };
  }

  if (tier === 'medium') {
    return {
      tier: 'medium',
      device,
      maxPixelRatio: 1.5,
      antialias: true,
      shadowMapSize: 1024,
      shadowType: THREE.PCFSoftShadowMap,
      enableBloom: true,
      bloomResolutionScale: 0.5,
      oceanSegments: 32,
      oceanFrameSkip: 3,
      rainCount: 280,
      starCount: 120,
    };
  }

  return {
    tier: 'high',
    device,
    maxPixelRatio: MAX_RENDERER_PIXEL_RATIO,
    antialias: true,
    shadowMapSize: 2048,
    shadowType: THREE.PCFSoftShadowMap,
    enableBloom: true,
    bloomResolutionScale: 1,
    oceanSegments: 58,
    oceanFrameSkip: 2,
    rainCount: 520,
    starCount: 200,
  };
}

export const QUALITY_MODE_OPTIONS: Array<{ id: QualityMode; label: string; short: string }> = [
  { id: 'auto', label: 'อัตโนมัติ (ตามเครื่อง)', short: 'Auto' },
  { id: 'high', label: 'สวยสุด (Desktop)', short: 'High' },
  { id: 'medium', label: 'สมดุล (iPad)', short: 'Med' },
  { id: 'lite', label: 'ประหยัดแบต (มือถือ)', short: 'Lite' },
];

function disposeMaterial(mat: THREE.Material): void {
  if (mat.userData?.isSharedGltfResource) return;
  const record = mat as unknown as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    const val = record[key];
    if (val && typeof val === 'object' && (val as THREE.Texture).isTexture) {
      const tex = val as THREE.Texture;
      if (!tex.userData?.isSharedGltfResource && !tex.userData?.isCachedSharedTexture) {
        tex.dispose();
      }
    }
  }
  mat.dispose();
}

/**
 * Safely dispose geometries, materials, and non-shared textures inside a Three.js scene/group.
 * Shared resources loaded via asset_loader (marked with `isSharedGltfResource` or `isCachedSharedTexture`)
 * are preserved so cached GLB models and shared textures continue rendering cleanly across scene rebuilds.
 */
export function disposeObject3D(root: THREE.Object3D | null | undefined): void {
  if (!root) return;
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh & {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };

    if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
      if (!mesh.userData?.isSharedGltfResource && !mesh.geometry.userData?.isSharedGltfResource) {
        disposedGeos.add(mesh.geometry);
        mesh.geometry.dispose();
      }
    }

    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m || disposedMats.has(m)) continue;
        if (mesh.userData?.isSharedGltfResource && m.userData?.isSharedGltfResource !== false) {
          continue;
        }
        disposedMats.add(m);
        disposeMaterial(m);
      }
    }
  });
}

export function clampDevicePixelRatio(
  rawDevicePixelRatio: number,
  qualityMaxRatio = MAX_RENDERER_PIXEL_RATIO
): number {
  const safeRaw = Number.isFinite(rawDevicePixelRatio) && rawDevicePixelRatio > 0 ? rawDevicePixelRatio : 1;
  return Math.min(safeRaw, MAX_RENDERER_PIXEL_RATIO, qualityMaxRatio);
}

export interface SceneManagerOptions {
  container: HTMLElement | null;
  qualityMode?: QualityMode;
  fov?: number;
  near?: number;
  far?: number;
  skyHex?: number;
  fogDensity?: number;
  hemiIntensity?: number;
  dirLightHex?: number;
  dirIntensity?: number;
  shadowBoundsRadius?: number;
  onResize?: (width: number, height: number) => void;
}

/**
 * Pure TypeScript Three.js Scene + WebGLRenderer + Lighting + Resize lifecycle manager.
 * Guarantees `devicePixelRatio <= 2` and deterministic GPU resource cleanup on `dispose()`.
 */
export class SceneManager {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer | null;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly dirLight: THREE.DirectionalLight;
  public readonly quality: QualityConfig;
  public readonly skyColor: THREE.Color;
  public readonly fog: THREE.FogExp2;

  private readonly container: HTMLElement | null;
  private readonly onResizeCallback?: (width: number, height: number) => void;
  private readonly boundHandleResize: () => void;

  constructor(options: SceneManagerOptions) {
    this.container = options.container;
    this.onResizeCallback = options.onResize;
    this.quality = getQualityConfig(options.qualityMode ?? 'auto');

    const initSky = options.skyHex ?? 0xbae6fd;
    this.skyColor = new THREE.Color(initSky);
    this.scene = new THREE.Scene();
    this.scene.background = this.skyColor;
    this.fog = new THREE.FogExp2(initSky, options.fogDensity ?? 0.0045);
    this.scene.fog = this.fog;

    const width =
      this.container?.clientWidth ||
      (typeof window !== 'undefined' ? window.innerWidth : 1280);
    const height =
      this.container?.clientHeight ||
      (typeof window !== 'undefined' ? window.innerHeight : 720);

    this.camera = new THREE.PerspectiveCamera(
      options.fov ?? 45,
      width / Math.max(1, height),
      options.near ?? 0.1,
      options.far ?? 400
    );

    if (this.container && typeof window !== 'undefined') {
      const renderer = new THREE.WebGLRenderer({
        antialias: this.quality.antialias,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.setSize(width, height);
      renderer.setPixelRatio(
        clampDevicePixelRatio(window.devicePixelRatio || 1, this.quality.maxPixelRatio)
      );
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = this.quality.shadowType;
      this.container.appendChild(renderer.domElement);
      this.renderer = renderer;
    } else {
      this.renderer = null;
    }

    this.hemiLight = new THREE.HemisphereLight(
      0xffffff,
      0xbae6fd,
      options.hemiIntensity ?? 0.92
    );
    this.hemiLight.position.set(0, 34, 0);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(
      options.dirLightHex ?? 0xfffbeb,
      options.dirIntensity ?? 1.25
    );
    this.dirLight.position.set(16, 32, 18);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.width = this.quality.shadowMapSize;
    this.dirLight.shadow.mapSize.height = this.quality.shadowMapSize;
    this.dirLight.shadow.camera.near = 5;
    this.dirLight.shadow.camera.far = 160;
    const d = Math.max(32, options.shadowBoundsRadius ?? 56);
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.0005;
    this.scene.add(this.dirLight);

    this.boundHandleResize = this.handleResize.bind(this);
    if (typeof window !== 'undefined' && this.renderer) {
      window.addEventListener('resize', this.boundHandleResize);
    }
  }

  public render(): void {
    this.renderer?.render(this.scene, this.camera);
  }

  public handleResize(): void {
    if (typeof window === 'undefined') return;
    const w = this.container?.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container?.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.renderer) {
      this.renderer.setPixelRatio(
        clampDevicePixelRatio(window.devicePixelRatio || 1, this.quality.maxPixelRatio)
      );
      this.renderer.setSize(w, h);
    }
    this.onResizeCallback?.(w, h);
  }

  public dispose(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.boundHandleResize);
    }
    disposeObject3D(this.scene);
    this.scene.clear();
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
    }
  }
}
