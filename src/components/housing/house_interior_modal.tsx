'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  disposeObject3D,
  getQualityConfig,
  type QualityMode,
} from '@/engine/scene/scene_manager';
import {
  animateCharacterMotion,
  animatePetMotion,
  buildCharacterMesh,
  buildPetMesh,
  syncCharacterMountPose,
  type CharacterMeshParts,
} from '@/engine/entities/character_entity';
import {
  buildFurnitureMesh,
  buildHouseInteriorRoom,
  buildInteriorFurnitureObstacles,
  gridCellToWorld,
  HOUSE_TILE_SIZE,
  worldToGridCell,
} from '@/engine/entities/housing_entity';
import {
  projectWalkTargetOutsideObstacles,
  resolveWalkStep,
  type IslandObstacle,
} from '@/engine/physics/island_collision';
import { CoinText, GoldCoinIcon } from '@/src/components/ui/gold_coin_icon';
import {
  getFurnitureDef,
  getHouseThemeDef,
  getHouseTierDef,
  getNextHouseTierDef,
  getRotatedFootprint,
  getVacantPlotMeta,
  HOUSE_FURNITURE_CATALOG,
  HOUSE_THEMES,
  HOUSE_TIERS,
  type FurnitureCategory,
  type HousePlacementRecord,
  type OwnerHouseDetail,
  type PublicIslandHouse,
} from '@/lib/housing_catalog';
import { sessionFetch } from '@/lib/client_session';
import type { PropColorMap } from '@/lib/rpg_catalog';

export interface HouseOwnerAvatarSummary {
  id: number;
  name: string;
  emoji: string;
  colorHex: string;
  bandColor?: string;
  species?: string;
  breed?: string;
  equipHat?: string;
  equipFace?: string;
  equipArmor?: string;
  equipWeapon?: string;
  equipWings?: string;
  equipAura?: string;
  equipPetGear?: string;
  petType?: string;
  equipMount?: string;
  propColors?: PropColorMap;
  points?: number;
}

export interface HouseInteriorModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Currently signed-in player (viewer / walker). Null when viewing as a guest. */
  owner: HouseOwnerAvatarSummary | null;
  /** Target house owner avatar summary when visiting another player's owned house. */
  houseOwner?: HouseOwnerAvatarSummary | null;
  /** Explicit owner userId of the house to open (defaults to current user's id). */
  targetOwnerId?: number | null;
  targetPlotIndex?: number | null;
  qualityMode?: QualityMode;
  onHousesUpdated: (houses: PublicIslandHouse[], nextPoints?: number) => void;
  onToast?: (icon: string, title: string, desc?: string) => void;
}

const GUEST_VISITOR_AVATAR: HouseOwnerAvatarSummary = {
  id: 0,
  name: 'ผู้เยี่ยมชม',
  emoji: '👀',
  colorHex: '#38bdf8',
  bandColor: '#FACC15',
  species: 'bunny',
};

function buildAvatarVisualKey(a: HouseOwnerAvatarSummary | null | undefined): string {
  if (!a) return 'none';
  return JSON.stringify([
    a.id,
    a.colorHex,
    a.bandColor ?? '',
    a.species ?? '',
    a.breed ?? '',
    a.equipHat ?? '',
    a.equipFace ?? '',
    a.equipArmor ?? '',
    a.equipWeapon ?? '',
    a.equipWings ?? '',
    a.equipAura ?? '',
    a.equipPetGear ?? '',
    a.petType ?? '',
    a.propColors ?? null,
  ]);
}

const ROOF_PRESETS = ['#9a3412', '#1d4ed8', '#6d28d9', '#be123c', '#0f766e', '#334155'];
const WALL_PRESETS = ['#fef3c7', '#fffbeb', '#f8fafc', '#fce7f3', '#ecfeff', '#e2e8f0'];

const CATEGORY_TABS: Array<{ id: FurnitureCategory; label: string; icon: string }> = [
  { id: 'seating', label: 'เตียง/นั่ง', icon: '🛋️' },
  { id: 'table', label: 'โต๊ะ/ตู้', icon: '📚' },
  { id: 'decor', label: 'ของแต่ง', icon: '🔥' },
  { id: 'pet_fitness', label: 'สัตว์เลี้ยง/ยิม', icon: '🐾' },
];

export function HouseInteriorModal({
  isOpen,
  onClose,
  owner,
  houseOwner = null,
  targetOwnerId = null,
  targetPlotIndex = null,
  qualityMode = 'auto',
  onHousesUpdated,
  onToast,
}: HouseInteriorModalProps) {
  const resolvedOwnerId =
    targetOwnerId && targetOwnerId > 0
      ? targetOwnerId
      : houseOwner?.id && houseOwner.id > 0
        ? houseOwner.id
        : owner?.id && owner.id > 0
          ? owner.id
          : null;

  const isOwner = Boolean(
    owner && owner.id > 0 && resolvedOwnerId !== null && owner.id === resolvedOwnerId
  );
  const isVisiting = !isOwner;

  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [detail, setDetail] = useState<OwnerHouseDetail | null>(null);
  const [userPoints, setUserPoints] = useState<number>(owner?.points ?? 0);

  const [mode, setMode] = useState<'walk' | 'decorate'>('walk');
  const [visitorOverviewCam, setVisitorOverviewCam] = useState(false);
  const [rightTab, setRightTab] = useState<'inventory' | 'shop' | 'style'>('inventory');
  const [shopCat, setShopCat] = useState<FurnitureCategory>('seating');

  // Local editable placements (synced on Save)
  const [placements, setPlacements] = useState<HousePlacementRecord[]>([]);
  const [dirty, setDirty] = useState(false);
  const [selectedInventoryItemId, setSelectedInventoryItemId] = useState<string | null>(null);
  const [selectedPlacementIdx, setSelectedPlacementIdx] = useState<number | null>(null);
  const [pendingRotation, setPendingRotation] = useState<0 | 90 | 180 | 270>(0);

  // Exterior style editor fields
  const [draftHouseName, setDraftHouseName] = useState('');
  const [draftRoofColor, setDraftRoofColor] = useState('#9a3412');
  const [draftWallColor, setDraftWallColor] = useState('#fef3c7');

  // 3D viewport refs
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const keysRef = useRef<Record<string, boolean>>({});
  const walkTargetRef = useRef<THREE.Vector3 | null>(null);
  const modeRef = useRef<'walk' | 'decorate'>('walk');
  const visitorOverviewCamRef = useRef(false);
  const obstaclesRef = useRef<IslandObstacle[]>([]);
  const placementsRef = useRef<HousePlacementRecord[]>([]);
  const selectedInvRef = useRef<string | null>(null);
  const selectedPlacementIdxRef = useRef<number | null>(null);
  const pendingRotRef = useRef<0 | 90 | 180 | 270>(0);

  useEffect(() => {
    modeRef.current = isOwner ? mode : 'walk';
  }, [isOwner, mode]);
  useEffect(() => {
    visitorOverviewCamRef.current = visitorOverviewCam;
  }, [visitorOverviewCam]);
  useEffect(() => {
    placementsRef.current = placements;
  }, [placements]);
  useEffect(() => {
    selectedInvRef.current = selectedInventoryItemId;
  }, [selectedInventoryItemId]);
  useEffect(() => {
    selectedPlacementIdxRef.current = selectedPlacementIdx;
  }, [selectedPlacementIdx]);
  useEffect(() => {
    pendingRotRef.current = pendingRotation;
  }, [pendingRotation]);

  const applyServerDetail = useCallback((next: OwnerHouseDetail) => {
    setDetail(next);
    setPlacements(next.placements);
    setUserPoints(next.points);
    setDraftHouseName(next.house.houseName || `บ้านของ${next.house.ownerName}`);
    setDraftRoofColor(next.house.roofColor);
    setDraftWallColor(next.house.wallColor);
    setDirty(false);
    setSelectedPlacementIdx(null);
  }, []);

  const viewerId = owner?.id && owner.id > 0 ? owner.id : 0;
  const fallbackViewerPointsRef = useRef<number>(owner?.points ?? 0);
  fallbackViewerPointsRef.current = owner?.points ?? 0;

  useEffect(() => {
    if (!isOpen || !resolvedOwnerId || resolvedOwnerId <= 0) return;

    let cancelled = false;
    setMode('walk');
    setVisitorOverviewCam(false);
    setSelectedInventoryItemId(null);
    setSelectedPlacementIdx(null);
    setDetail(null);
    setPlacements([]);
    setDirty(false);
    setLoading(true);
    setErrorMsg('');

    const reqUrl = isOwner
      ? `/api/housing?ownerId=${resolvedOwnerId}&requesterId=${viewerId}`
      : `/api/housing?ownerId=${resolvedOwnerId}${viewerId > 0 ? `&requesterId=${viewerId}` : ''}`;

    void (async () => {
      try {
        const res = await sessionFetch(reqUrl, { cache: 'no-store' });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setErrorMsg(data.error || 'โหลดข้อมูลบ้านไม่สำเร็จ');
          return;
        }
        if (data.house) {
          applyServerDetail({
            house: data.house,
            inventory: Array.isArray(data.inventory) ? data.inventory : [],
            unlockedThemes: Array.isArray(data.unlockedThemes) ? data.unlockedThemes : [],
            placements: Array.isArray(data.placements) ? data.placements : [],
            points: typeof data.points === 'number' ? data.points : fallbackViewerPointsRef.current,
          });
        } else if (isOwner) {
          setDetail(null);
          setPlacements([]);
          setUserPoints(Number(data.points ?? fallbackViewerPointsRef.current));
        } else {
          setDetail(null);
          setErrorMsg('ไม่พบบ้านหลังนี้ หรือยังไม่มีเจ้าของครับ');
        }
      } catch {
        if (!cancelled) {
          setErrorMsg('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, resolvedOwnerId, isOwner, viewerId, applyServerDetail]);

  // Keyboard movement inside house (Walk Mode only)
  useEffect(() => {
    if (!isOpen) return;
    const onDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      keysRef.current[e.code] = true;
    };
    const onUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      keysRef.current = {};
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, [isOpen]);

  const tierDef = useMemo(
    () => (detail ? getHouseTierDef(detail.house.tier) : HOUSE_TIERS[0]),
    [detail]
  );
  const nextTierDef = useMemo(
    () => (detail ? getNextHouseTierDef(detail.house.tier) : null),
    [detail]
  );

  // Remaining unplaced count per furniture itemId
  const remainingByItem = useMemo(() => {
    const map = new Map<string, number>();
    if (!detail) return map;
    for (const inv of detail.inventory) {
      map.set(inv.itemId, inv.quantity);
    }
    for (const p of placements) {
      map.set(p.itemId, Math.max(0, (map.get(p.itemId) ?? 0) - 1));
    }
    return map;
  }, [detail, placements]);

  // Keep solid furniture obstacles synced for Walk Mode collision
  useEffect(() => {
    if (!detail) {
      obstaclesRef.current = [];
      return;
    }
    obstaclesRef.current = buildInteriorFurnitureObstacles(placements, tierDef.gridSize);
  }, [detail, placements, tierDef.gridSize]);

  const tryPlaceOnCell = useCallback(
    (gridX: number, gridZ: number) => {
      if (!isOwner || !detail) return;
      const gSize = getHouseTierDef(detail.house.tier).gridSize;
      const maxPlace = getHouseTierDef(detail.house.tier).maxPlacements;

      const isBlocked = (
        itemId: string,
        gx: number,
        gz: number,
        rot: number,
        ignoreIdx: number | null
      ): string | null => {
        const def = getFurnitureDef(itemId);
        if (!def) return 'ไม่พบเฟอร์นิเจอร์';
        const { w, d } = getRotatedFootprint(def, rot);
        if (gx < 0 || gz < 0 || gx + w > gSize || gz + d > gSize) {
          return 'วางเกินขอบห้องครับ ลองขยับหรือหมุน 90° ดูนะ';
        }
        if (def.walkable) return null;

        const occupied = new Set<string>();
        placementsRef.current.forEach((existing, idx) => {
          if (idx === ignoreIdx) return;
          const eDef = getFurnitureDef(existing.itemId);
          if (!eDef || eDef.walkable) return;
          const eSize = getRotatedFootprint(eDef, existing.rotation);
          for (let ix = existing.gridX; ix < existing.gridX + eSize.w; ix++) {
            for (let iz = existing.gridZ; iz < existing.gridZ + eSize.d; iz++) {
              occupied.add(`${ix},${iz}`);
            }
          }
        });

        for (let ix = gx; ix < gx + w; ix++) {
          for (let iz = gz; iz < gz + d; iz++) {
            if (occupied.has(`${ix},${iz}`)) {
              return 'ช่องนี้มีเฟอร์นิเจอร์ชิ้นอื่นวางอยู่แล้วครับ';
            }
          }
        }
        return null;
      };

      // Case A: Moving an already-placed item
      const selIdx = selectedPlacementIdxRef.current;
      if (selIdx !== null && placementsRef.current[selIdx]) {
        const moving = placementsRef.current[selIdx];
        const err = isBlocked(moving.itemId, gridX, gridZ, moving.rotation, selIdx);
        if (err) {
          setErrorMsg(err);
          return;
        }
        setErrorMsg('');
        setPlacements((prev) =>
          prev.map((p, idx) => (idx === selIdx ? { ...p, gridX, gridZ } : p))
        );
        setDirty(true);
        return;
      }

      // Case B: Placing a new item from inventory
      const invId = selectedInvRef.current;
      if (!invId) return;
      if (placementsRef.current.length >= maxPlace) {
        setErrorMsg(`บ้าน Lv.${detail.house.tier} วางได้สูงสุด ${maxPlace} ชิ้น (อัปเกรดบ้านเพื่อเพิ่มพื้นที่!)`);
        return;
      }
      const rem = remainingByItem.get(invId) ?? 0;
      if (rem <= 0) {
        setErrorMsg('วางครบจำนวนที่มีในคลังแล้ว ซื้อเพิ่มได้ที่แท็บร้านเฟอร์นิเจอร์ครับ');
        return;
      }
      const rot = pendingRotRef.current;
      const err = isBlocked(invId, gridX, gridZ, rot, null);
      if (err) {
        setErrorMsg(err);
        return;
      }
      setErrorMsg('');
      const nextIdx = placementsRef.current.length;
      setPlacements((prev) => [...prev, { itemId: invId, gridX, gridZ, rotation: rot }]);
      setSelectedPlacementIdx(nextIdx);
      setDirty(true);
    },
    [isOwner, detail, remainingByItem]
  );

  const handleRotateSelected = () => {
    if (!isOwner) return;
    if (selectedPlacementIdx !== null && placements[selectedPlacementIdx] && detail) {
      const target = placements[selectedPlacementIdx];
      const nextRot = (((target.rotation + 90) % 360) as 0 | 90 | 180 | 270);
      const def = getFurnitureDef(target.itemId);
      if (!def) return;
      const gSize = tierDef.gridSize;
      const { w, d } = getRotatedFootprint(def, nextRot);
      const clampedX = Math.min(target.gridX, gSize - w);
      const clampedZ = Math.min(target.gridZ, gSize - d);
      setPlacements((prev) =>
        prev.map((p, i) =>
          i === selectedPlacementIdx
            ? { ...p, gridX: Math.max(0, clampedX), gridZ: Math.max(0, clampedZ), rotation: nextRot }
            : p
        )
      );
      setDirty(true);
      setErrorMsg('');
    } else {
      setPendingRotation((r) => (((r + 90) % 360) as 0 | 90 | 180 | 270));
    }
  };

  const handleRemoveSelected = () => {
    if (!isOwner || selectedPlacementIdx === null) return;
    setPlacements((prev) => prev.filter((_, i) => i !== selectedPlacementIdx));
    setSelectedPlacementIdx(null);
    setDirty(true);
    setErrorMsg('');
  };

  const callHousingAction = async (
    payload: Record<string, unknown>,
    successToast?: { icon: string; title: string; desc?: string }
  ) => {
    if (!isOwner || !owner || busy) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await sessionFetch('/api/housing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: owner.id, ...payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'ทำรายการไม่สำเร็จ');
        return;
      }
      if (data.house) {
        applyServerDetail({
          house: data.house,
          inventory: data.inventory || [],
          unlockedThemes: data.unlockedThemes || [],
          placements: data.placements || [],
          points: Number(data.points ?? 0),
        });
      }
      if (Array.isArray(data.houses)) {
        onHousesUpdated(data.houses, typeof data.points === 'number' ? data.points : undefined);
      }
      if (successToast) {
        onToast?.(successToast.icon, successToast.title, successToast.desc);
      }
    } catch {
      setErrorMsg('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
    } finally {
      setBusy(false);
    }
  };

  // =========================================================================
  // 3D HOUSE ROOM SCENE (Owner Walk/Decorate Mode + Visitor Read-Only Tour)
  // =========================================================================
  const placementsSig = useMemo(() => JSON.stringify(placements), [placements]);
  const walkerAvatar = owner ?? GUEST_VISITOR_AVATAR;
  const hostAvatar = isVisiting ? houseOwner : null;
  const walkerVisualKey = buildAvatarVisualKey(walkerAvatar);
  const hostVisualKey = buildAvatarVisualKey(hostAvatar);

  const walkerAvatarRef = useRef<HouseOwnerAvatarSummary>(walkerAvatar);
  walkerAvatarRef.current = walkerAvatar;
  const hostAvatarRef = useRef<HouseOwnerAvatarSummary | null>(hostAvatar);
  hostAvatarRef.current = hostAvatar;

  const placedFurnitureSummary = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of placements) {
      counts.set(p.itemId, (counts.get(p.itemId) ?? 0) + 1);
    }
    const items: Array<{ itemId: string; icon: string; name: string; count: number }> = [];
    for (const [itemId, count] of counts.entries()) {
      const def = getFurnitureDef(itemId);
      if (def) {
        items.push({ itemId, icon: def.icon, name: def.name, count });
      }
    }
    return items;
  }, [placements]);

  useEffect(() => {
    if (!isOpen || !detail || !canvasHostRef.current) return;
    const container = canvasHostRef.current;
    const width = Math.max(260, container.clientWidth || 640);
    const height = Math.max(240, container.clientHeight || 420);

    const gSize = getHouseTierDef(detail.house.tier).gridSize;
    const roomSpan = gSize * HOUSE_TILE_SIZE;
    const halfSpan = roomSpan / 2;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0f172a);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 120);
    const qCfg = getQualityConfig(qualityMode);
    const renderer = new THREE.WebGLRenderer({ antialias: qCfg.antialias });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1, qCfg.maxPixelRatio));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = qCfg.shadowType;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Warm cozy indoor lighting
    scene.add(new THREE.AmbientLight(0xfffbeb, 0.88));
    scene.add(new THREE.HemisphereLight(0xfef3c7, 0x334155, 0.65));
    const sun = new THREE.DirectionalLight(0xfff7ed, 1.15);
    sun.position.set(6, 11, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(Math.min(1024, qCfg.shadowMapSize), Math.min(1024, qCfg.shadowMapSize));
    scene.add(sun);

    const { roomGroup, floorPlane, gridHelper } = buildHouseInteriorRoom(
      gSize,
      detail.house.interiorTheme
    );
    scene.add(roomGroup);

    // Build all placed 3D furniture items
    const furnRoot = new THREE.Group();
    const furnAnimators: Array<(elapsed: number) => void> = [];
    const furnMeshes: Array<{ idx: number; group: THREE.Group }> = [];

    placements.forEach((p, idx) => {
      const def = getFurnitureDef(p.itemId);
      if (!def) return;
      const built = buildFurnitureMesh(p.itemId);
      const { w, d } = getRotatedFootprint(def, p.rotation);
      const pos = gridCellToWorld(p.gridX, p.gridZ, w, d, gSize);
      built.group.position.set(pos.x, 0.01, pos.z);
      built.group.rotation.y = -(p.rotation * Math.PI) / 180;
      built.group.userData.placementIndex = idx;
      built.group.traverse((ch) => {
        ch.userData.placementIndex = idx;
      });

      // Golden selection highlight ring in Owner Decorate Mode only
      if (isOwner && idx === selectedPlacementIdx) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.55, 0.72, 24),
          new THREE.MeshBasicMaterial({
            color: 0xfacc15,
            side: THREE.DoubleSide,
          })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.06;
        built.group.add(ring);
      }

      furnRoot.add(built.group);
      furnMeshes.push({ idx, group: built.group });
      if (built.animate) furnAnimators.push(built.animate);
    });
    scene.add(furnRoot);

    const currentWalker = walkerAvatarRef.current;
    // Spawn the active player's 3D character + companion pet inside the house!
    const charParts: CharacterMeshParts = buildCharacterMesh({
      colorHex: currentWalker.colorHex || '#F8FAFC',
      accessory: 'none',
      bandColor: currentWalker.bandColor || '#FACC15',
      bellyScale: 1,
      muscleScale: 1,
      species: currentWalker.breed || currentWalker.species || 'bunny',
      equipHat: currentWalker.equipHat || 'none',
      equipFace: currentWalker.equipFace || 'face_none',
      equipArmor: currentWalker.equipArmor || 'armor_none',
      equipWeapon: currentWalker.equipWeapon || 'weapon_none',
      equipWings: currentWalker.equipWings || 'wings_none',
      equipAura: currentWalker.equipAura || 'aura_none',
      equipMount: 'mount_none',
      propColors: currentWalker.propColors,
      animMode: 'spectator',
    });

    const spawnPos = projectWalkTargetOutsideObstacles(
      0,
      halfSpan - 1.1,
      0.52,
      {
        minX: -halfSpan + 0.65,
        maxX: halfSpan - 0.65,
        minZ: -halfSpan + 0.65,
        maxZ: halfSpan - 0.65,
      },
      obstaclesRef.current
    );
    charParts.rootGroup.position.set(spawnPos.x, 0.02, spawnPos.z);
    charParts.rootGroup.rotation.y = Math.PI * 0.5;
    scene.add(charParts.rootGroup);

    const activePetType =
      currentWalker.equipPetGear && currentWalker.equipPetGear !== 'pet_none'
        ? currentWalker.equipPetGear
        : currentWalker.petType && currentWalker.petType !== 'none'
          ? currentWalker.petType
          : 'none';
    const petParts =
      activePetType !== 'none' ? buildPetMesh(activePetType, currentWalker.propColors?.pet) : null;
    if (petParts) {
      charParts.rootGroup.add(petParts.petGroup);
      if (petParts.leashMesh) charParts.rootGroup.add(petParts.leashMesh);
    }

    // When visiting another player's house, spawn the house owner chilling warmly inside!
    const currentHost = !isOwner ? hostAvatarRef.current : null;
    let hostParts: CharacterMeshParts | null = null;
    let hostPetParts: ReturnType<typeof buildPetMesh> | null = null;
    let hostPetType = 'none';
    if (currentHost) {
      hostParts = buildCharacterMesh({
        colorHex: currentHost.colorHex || '#F8FAFC',
        accessory: 'none',
        bandColor: currentHost.bandColor || '#FACC15',
        bellyScale: 1,
        muscleScale: 1,
        species: currentHost.breed || currentHost.species || 'bunny',
        equipHat: currentHost.equipHat || 'none',
        equipFace: currentHost.equipFace || 'face_none',
        equipArmor: currentHost.equipArmor || 'armor_none',
        equipWeapon: currentHost.equipWeapon || 'weapon_none',
        equipWings: currentHost.equipWings || 'wings_none',
        equipAura: currentHost.equipAura || 'aura_none',
        equipMount: 'mount_none',
        propColors: currentHost.propColors,
        animMode: 'spectator',
      });
      const hostSpawn = projectWalkTargetOutsideObstacles(
        0,
        -halfSpan + 1.55,
        0.52,
        {
          minX: -halfSpan + 0.65,
          maxX: halfSpan - 0.65,
          minZ: -halfSpan + 0.65,
          maxZ: halfSpan - 0.65,
        },
        obstaclesRef.current
      );
      hostParts.rootGroup.position.set(hostSpawn.x, 0.02, hostSpawn.z);
      hostParts.rootGroup.rotation.y = -Math.PI * 0.5;
      scene.add(hostParts.rootGroup);

      hostPetType =
        currentHost.equipPetGear && currentHost.equipPetGear !== 'pet_none'
          ? currentHost.equipPetGear
          : currentHost.petType && currentHost.petType !== 'none'
            ? currentHost.petType
            : 'none';
      hostPetParts =
        hostPetType !== 'none' ? buildPetMesh(hostPetType, currentHost.propColors?.pet) : null;
      if (hostPetParts) {
        hostParts.rootGroup.add(hostPetParts.petGroup);
        if (hostPetParts.leashMesh) hostParts.rootGroup.add(hostPetParts.leashMesh);
      }
    }

    // Raycast tap handler (Walk Mode = Tap-to-Walk; Owner Decorate Mode = Select/Place on Grid)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const onPointerDown = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      if (isOwner && modeRef.current === 'decorate') {
        const furnHits = raycaster.intersectObject(furnRoot, true);
        if (furnHits.length > 0 && selectedInvRef.current === null) {
          const hitIdx = furnHits[0].object.userData.placementIndex;
          if (typeof hitIdx === 'number') {
            setSelectedPlacementIdx((prev) => (prev === hitIdx ? null : hitIdx));
            return;
          }
        }
        const floorHits = raycaster.intersectObject(floorPlane, false);
        if (floorHits.length > 0) {
          const pt = floorHits[0].point;
          const cell = worldToGridCell(pt.x, pt.z, gSize);
          tryPlaceOnCell(cell.gridX, cell.gridZ);
        }
      } else {
        const floorHits = raycaster.intersectObject(floorPlane, false);
        if (floorHits.length > 0) {
          const pt = floorHits[0].point;
          const safe = projectWalkTargetOutsideObstacles(
            pt.x,
            pt.z,
            0.52,
            {
              minX: -halfSpan + 0.65,
              maxX: halfSpan - 0.65,
              minZ: -halfSpan + 0.65,
              maxZ: halfSpan - 0.65,
            },
            obstaclesRef.current
          );
          walkTargetRef.current = new THREE.Vector3(safe.x, 0.02, safe.z);
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);

    let resizeObs: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObs = new ResizeObserver((entries) => {
        const rect = entries[0]?.contentRect;
        if (!rect) return;
        const w = Math.max(260, Math.round(rect.width));
        const h = Math.max(240, Math.round(rect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      });
      resizeObs.observe(container);
    }

    let rafId = 0;
    const clock = new THREE.Clock();
    let elapsed = 0;
    const camPosTarget = new THREE.Vector3();
    const camLookTarget = new THREE.Vector3();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (typeof document !== 'undefined' && document.hidden) {
        clock.getDelta();
        return;
      }
      const delta = Math.min(0.05, clock.getDelta());
      elapsed += delta;

      const isDecorate = isOwner && modeRef.current === 'decorate';
      gridHelper.visible = isDecorate;

      // Character walking with 2D sliding furniture collision
      let dx = 0;
      let dz = 0;
      let walking = false;
      if (!isDecorate) {
        const k = keysRef.current;
        if (k['KeyW'] || k['ArrowUp']) dz -= 1;
        if (k['KeyS'] || k['ArrowDown']) dz += 1;
        if (k['KeyA'] || k['ArrowLeft']) dx -= 1;
        if (k['KeyD'] || k['ArrowRight']) dx += 1;

        if (dx !== 0 || dz !== 0) {
          walkTargetRef.current = null;
          const len = Math.hypot(dx, dz);
          dx /= len;
          dz /= len;
          walking = true;
        } else if (walkTargetRef.current) {
          const toX = walkTargetRef.current.x - charParts.rootGroup.position.x;
          const toZ = walkTargetRef.current.z - charParts.rootGroup.position.z;
          const dist = Math.hypot(toX, toZ);
          if (dist > 0.18) {
            dx = toX / dist;
            dz = toZ / dist;
            walking = true;
          } else {
            walkTargetRef.current = null;
          }
        }

        if (walking) {
          const step = resolveWalkStep({
            fromX: charParts.rootGroup.position.x,
            fromZ: charParts.rootGroup.position.z,
            deltaX: dx * 3.6 * delta,
            deltaZ: dz * 3.6 * delta,
            actorRadius: 0.5,
            bounds: {
              minX: -halfSpan + 0.62,
              maxX: halfSpan - 0.62,
              minZ: -halfSpan + 0.62,
              maxZ: halfSpan - 0.62,
            },
            obstacles: obstaclesRef.current,
          });
          charParts.rootGroup.position.set(step.x, 0.02, step.z);
          charParts.rootGroup.rotation.y = Math.atan2(-dz, dx);
        }
      }

      charParts.mixer?.update(delta);
      petParts?.mixer?.update(delta);
      if (walking && !charParts.mixer) {
        charParts.bounceGroup.position.y = Math.abs(Math.sin(elapsed * 10)) * 0.16;
        charParts.legL.rotation.z = Math.sin(elapsed * 10) * 0.55;
        charParts.legR.rotation.z = -Math.sin(elapsed * 10) * 0.55;
      } else {
        animateCharacterMotion(
          {
            ...charParts,
            isSpectator: true,
            workoutType: 'cheer',
            charParts,
          },
          elapsed,
          0,
          1
        );
      }
      syncCharacterMountPose(charParts, elapsed, 0, walking, false);
      if (petParts) {
        animatePetMotion(petParts, charParts, activePetType, false, elapsed, 0);
      }

      if (hostParts) {
        const toVisitorX = charParts.rootGroup.position.x - hostParts.rootGroup.position.x;
        const toVisitorZ = charParts.rootGroup.position.z - hostParts.rootGroup.position.z;
        if (Math.hypot(toVisitorX, toVisitorZ) > 0.2) {
          hostParts.rootGroup.rotation.y = Math.atan2(-toVisitorZ, toVisitorX);
        }
        hostParts.mixer?.update(delta);
        hostPetParts?.mixer?.update(delta);
        animateCharacterMotion(
          {
            ...hostParts,
            isSpectator: true,
            workoutType: 'cheer',
            charParts: hostParts,
          },
          elapsed,
          1.3,
          1
        );
        syncCharacterMountPose(hostParts, elapsed, 1.3, false, false);
        if (hostPetParts) {
          animatePetMotion(hostPetParts, hostParts, hostPetType, false, elapsed, 1.3);
        }
      }

      for (const fn of furnAnimators) fn(elapsed);

      // Smooth camera transition between Walk Follow View and Isometric Full-Room View
      const useOverviewCam = isDecorate || (!isOwner && visitorOverviewCamRef.current);
      if (useOverviewCam) {
        const dist = gSize * 1.38 + 3.0;
        camPosTarget.set(dist * 0.72, dist * 0.92, dist * 0.78);
        camLookTarget.set(0, 0.4, 0);
      } else {
        const cp = charParts.rootGroup.position;
        camPosTarget.set(cp.x + 4.4, 5.8, cp.z + 5.8);
        camLookTarget.set(cp.x, 1.1, cp.z);
      }
      camera.position.lerp(camPosTarget, 1 - Math.exp(-7 * delta));
      camera.lookAt(camLookTarget);

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObs?.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      charParts.rootGroup.userData.disposed = true;
      if (petParts) petParts.petGroup.userData.disposed = true;
      if (hostParts) hostParts.rootGroup.userData.disposed = true;
      if (hostPetParts) hostPetParts.petGroup.userData.disposed = true;
      disposeObject3D(scene);
      renderer.dispose();
      container.innerHTML = '';
    };
  }, [
    isOpen,
    isOwner,
    detail?.house.userId,
    detail?.house.tier,
    detail?.house.interiorTheme,
    walkerVisualKey,
    hostVisualKey,
    qualityMode,
    placementsSig,
    selectedPlacementIdx,
    tryPlaceOnCell,
  ]);

  if (!isOpen || !resolvedOwnerId) return null;

  const filteredShop = HOUSE_FURNITURE_CATALOG.filter((f) => f.category === shopCat);
  const activeThemeDef = detail ? getHouseThemeDef(detail.house.interiorTheme) : HOUSE_THEMES[0];
  const displayOwnerName = detail?.house.ownerName || houseOwner?.name || owner?.name || 'เพื่อน';
  const displayOwnerEmoji = detail?.house.ownerEmoji || houseOwner?.emoji || owner?.emoji || '🏡';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4">
      <div
        className={`w-full max-w-6xl h-[92vh] max-h-[820px] rounded-3xl bg-slate-900 border-2 shadow-2xl overflow-hidden flex flex-col ${
          isVisiting ? 'border-sky-400/80' : 'border-amber-400/80'
        }`}
      >
        {/* Header */}
        <div
          className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${
            isVisiting
              ? 'bg-gradient-to-r from-sky-950 via-slate-900 to-indigo-950 border-sky-500/40'
              : 'bg-gradient-to-r from-amber-950 via-slate-900 to-amber-950 border-amber-500/40'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-2xl">{detail ? tierDef.icon : '🏡'}</span>
            <div className="min-w-0">
              <div
                className={`font-[family-name:var(--font-kanit)] font-extrabold text-sm sm:text-base truncate ${
                  isVisiting ? 'text-sky-200' : 'text-amber-200'
                }`}
              >
                {detail
                  ? `${detail.house.houseName || `บ้านของ ${displayOwnerName}`} • ${tierDef.shortName} (${tierDef.gridSize}×${tierDef.gridSize})`
                  : isVisiting
                    ? `👀 เยี่ยมชมบ้านของ ${displayOwnerName}`
                    : '🏡 ตลาดอสังหาเกาะฮอกไกโด (ซื้อและแต่งบ้าน 3D)'}
              </div>
              <div className="text-[11px] font-bold text-amber-100/75">
                {detail
                  ? isVisiting
                    ? `👀 กำลังเยี่ยมชมบ้านของ ${displayOwnerEmoji} ${displayOwnerName} (ดูได้อย่างเดียว) • เฟอร์นิเจอร์ ${placements.length} ชิ้น`
                    : `🏡 บ้านของ ${displayOwnerEmoji} ${displayOwnerName} (เปิดต้อนรับเพื่อนชมได้) • วางแล้ว ${placements.length}/${tierDef.maxPlacements} ชิ้น`
                  : isVisiting
                    ? 'กำลังเปิดประตูเข้าชมภายในบ้าน...'
                    : 'สะสมแต้มซื้อบ้าน 3D ตกแต่งห้อง และเปิดต้อนรับเพื่อนบนเกาะมาเดินชมบ้าน!'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isOwner ? (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-300/60 text-xs font-extrabold text-amber-200">
                <GoldCoinIcon size={14} />
                <span>{userPoints.toLocaleString()}</span>
              </div>
            ) : (
              <div className="px-3 py-1 rounded-full bg-sky-500/20 border border-sky-300/60 text-xs font-extrabold text-sky-200">
                👀 โหมดเยี่ยมชม
              </div>
            )}

            {detail && isOwner && (
              <button
                type="button"
                onClick={() => {
                  setMode((m) => (m === 'walk' ? 'decorate' : 'walk'));
                  setSelectedPlacementIdx(null);
                  setSelectedInventoryItemId(null);
                  setErrorMsg('');
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border-2 cursor-pointer transition ${
                  mode === 'decorate'
                    ? 'bg-amber-400 text-slate-950 border-amber-200'
                    : 'bg-emerald-700 text-white border-emerald-400 hover:brightness-110'
                }`}
              >
                {mode === 'decorate' ? '🚶 กลับไปเดินเล่น' : '🛋️ โหมดแต่งบ้าน'}
              </button>
            )}

            {detail && isVisiting && (
              <button
                type="button"
                onClick={() => setVisitorOverviewCam((v) => !v)}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border-2 cursor-pointer transition ${
                  visitorOverviewCam
                    ? 'bg-sky-400 text-slate-950 border-sky-200'
                    : 'bg-slate-800 text-sky-200 border-sky-400/60 hover:bg-sky-900/60'
                }`}
              >
                {visitorOverviewCam ? '🚶 มุมมองตามตัว' : '🔭 ดูภาพรวมห้อง'}
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-rose-700 text-amber-100 border border-slate-600 text-xs font-extrabold cursor-pointer transition"
            >
              ✕ ออก
            </button>
          </div>
        </div>

        {/* Error Banner */}
        {errorMsg && (
          <div className="px-4 py-2 bg-rose-700/95 text-white text-xs font-bold text-center border-b border-rose-400">
            ⚠️ <CoinText text={errorMsg} size={13} />
          </div>
        )}

        {/* Body */}
        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-amber-200">
            <div className="w-10 h-10 rounded-full border-4 border-amber-400/30 border-t-amber-300 animate-spin" />
            <div className="text-sm font-extrabold">กำลังเปิดประตูบ้าน...</div>
          </div>
        ) : !detail ? (
          isVisiting ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center">
              <div className="text-4xl">🏡</div>
              <div className="font-[family-name:var(--font-kanit)] text-lg font-extrabold text-sky-200">
                ไม่สามารถเข้าชมบ้านหลังนี้ได้ในขณะนี้
              </div>
              <p className="text-xs text-slate-300 max-w-sm">
                {errorMsg || 'บ้านหลังนี้อาจยังไม่มีเจ้าของหรือโหลดข้อมูลไม่สำเร็จ'}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-1 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-extrabold text-white cursor-pointer"
              >
                กลับไปที่เกาะ
              </button>
            </div>
          ) : (
          /* Direct House Purchase View (No House Yet) */
          (() => {
            const targetPlotMeta =
              targetPlotIndex !== null && targetPlotIndex !== undefined && targetPlotIndex >= 0
                ? getVacantPlotMeta(targetPlotIndex)
                : null;
            const isLuxuryTarget = targetPlotMeta?.kind === 'south_luxury';
            const luxuryTierDef = getHouseTierDef(targetPlotMeta?.tier ?? 3);
            return (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 flex flex-col items-center justify-center gap-5">
            <div className="text-center max-w-xl">
              <h2 className="font-[family-name:var(--font-kanit)] text-2xl sm:text-3xl font-black text-amber-300">
                {isLuxuryTarget
                  ? `${targetPlotMeta.icon} ${targetPlotMeta.label}`
                  : '🏡 เป็นเจ้าของบ้าน 3D บนเกาะฮอกไกโด!'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 mt-1">
                {isLuxuryTarget
                  ? targetPlotMeta.desc
                  : 'บ้านทุกหลังสร้างขึ้นจริงบนเกาะ 3D พร้อมป้ายชื่อเจ้าของ แต่งห้องได้ตามใจ และเปิดให้เพื่อนแวะเข้ามาเดินชมภายในบ้านได้ด้วย!'}
              </p>
              {targetPlotMeta && (
                <div className="mt-2.5 inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-emerald-950/90 border-2 border-emerald-400 text-xs font-extrabold text-emerald-200 shadow">
                  <span>{targetPlotMeta.icon}</span>
                  <span>
                    กำลังเลือกซื้อ: {targetPlotMeta.label}
                    {isLuxuryTarget
                      ? ' (วิลล่าพรีเมียม Lv.3 เข้าอยู่ได้ทันที!)'
                      : targetPlotMeta.kind === 'ready_built'
                        ? ' (เข้าอยู่ได้ทันที!)'
                        : ' (สร้างกระท่อมไม้ Lv.1)'}
                  </span>
                </div>
              )}
            </div>

            {isLuxuryTarget && targetPlotMeta ? (
              <div className="w-full max-w-lg rounded-3xl p-5 sm:p-6 border-2 border-amber-400 bg-gradient-to-b from-amber-950/75 via-slate-900/95 to-slate-950 shadow-[0_0_32px_rgba(250,204,21,0.25)] space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="text-4xl">{targetPlotMeta.icon}</span>
                    <div>
                      <div className="text-[11px] font-extrabold text-amber-300 uppercase tracking-wide">
                        ✨ บ้านหรูแลนด์มาร์ก • Lv.{luxuryTierDef.tier}
                      </div>
                      <h3 className="font-[family-name:var(--font-kanit)] text-xl font-black text-amber-100">
                        {targetPlotMeta.label}
                      </h3>
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-slate-950/85 text-amber-300 border border-amber-400/60 shrink-0">
                    {luxuryTierDef.gridSize}×{luxuryTierDef.gridSize} ช่อง
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-slate-950/75 border border-amber-500/30 p-2.5">
                    <div className="text-[10px] text-slate-400 font-bold">ระดับบ้าน</div>
                    <div className="text-sm font-black text-amber-300">Lv.3 สูงสุด</div>
                  </div>
                  <div className="rounded-xl bg-slate-950/75 border border-amber-500/30 p-2.5">
                    <div className="text-[10px] text-slate-400 font-bold">พื้นที่ภายใน</div>
                    <div className="text-sm font-black text-emerald-300">{luxuryTierDef.gridSize}×{luxuryTierDef.gridSize} ช่อง</div>
                  </div>
                  <div className="rounded-xl bg-slate-950/75 border border-amber-500/30 p-2.5">
                    <div className="text-[10px] text-slate-400 font-bold">วางเฟอร์นิเจอร์</div>
                    <div className="text-sm font-black text-sky-300">{luxuryTierDef.maxPlacements} ชิ้น</div>
                  </div>
                </div>

                <div className="pt-3 border-t border-white/10 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-300">ราคาซื้อขาดพร้อมโฉนด &amp; ป้ายชื่อบนเกาะ</span>
                    <span className="inline-flex items-center gap-1.5 text-lg font-black text-amber-300">
                      <GoldCoinIcon size={18} />
                      <span>{targetPlotMeta.price.toLocaleString()} แต้ม</span>
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={busy || userPoints < targetPlotMeta.price}
                    onClick={() =>
                      void callHousingAction(
                        { action: 'buy_house', plotIndex: targetPlotMeta.plotIndex },
                        {
                          icon: targetPlotMeta.icon,
                          title: `ซื้อ${targetPlotMeta.label} สำเร็จ!`,
                          desc: 'บ้านหรู Lv.3 พร้อมป้ายชื่อของคุณบนเกาะและห้องขนาด 12×12 ช่องพร้อมแต่งแล้ว!',
                        }
                      )
                    }
                    className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-300 to-emerald-400 hover:brightness-110 disabled:opacity-50 text-slate-950 font-[family-name:var(--font-kanit)] font-black text-sm sm:text-base cursor-pointer shadow-lg transition"
                  >
                    {busy
                      ? 'กำลังโอนกรรมสิทธิ์บ้าน...'
                      : userPoints >= targetPlotMeta.price
                        ? `${targetPlotMeta.icon} ซื้อ${targetPlotMeta.label} เลย!`
                        : (
                          <span className="inline-flex items-center justify-center gap-1">
                            <span>ต้องการอีก {(targetPlotMeta.price - userPoints).toLocaleString()}</span>
                            <GoldCoinIcon size={15} />
                          </span>
                        )}
                  </button>
                </div>
              </div>
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 w-full max-w-4xl">
              {HOUSE_TIERS.map((t) => (
                <div
                  key={t.id}
                  className={`rounded-2xl p-4 border-2 flex flex-col justify-between gap-3 ${
                    t.tier === 1
                      ? 'bg-amber-950/55 border-amber-400 shadow-[0_0_24px_rgba(250,204,21,0.2)]'
                      : 'bg-slate-800/70 border-slate-700'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-3xl">{t.icon}</span>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-slate-950/80 text-amber-300 border border-amber-400/50">
                        {t.gridSize}×{t.gridSize} ช่อง
                      </span>
                    </div>
                    <h3 className="font-[family-name:var(--font-kanit)] text-lg font-extrabold text-amber-100 mt-2">
                      Lv.{t.tier} {t.name}
                    </h3>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">{t.desc}</p>
                  </div>
                  <div className="pt-2 border-t border-white/10">
                    <div className="inline-flex items-center gap-1.5 text-sm font-black text-amber-300 mb-2">
                      <GoldCoinIcon size={16} />
                      <span>{t.cost.toLocaleString()} แต้ม</span>
                    </div>
                    {t.tier === 1 ? (
                      <button
                        type="button"
                        disabled={busy || userPoints < t.cost}
                        onClick={() =>
                          void callHousingAction(
                            targetPlotMeta
                              ? { action: 'buy_house', plotIndex: targetPlotMeta.plotIndex }
                              : { action: 'buy_house' },
                            {
                              icon: '🏡',
                              title: targetPlotMeta
                                ? `ซื้อบ้านแปลง #${targetPlotMeta.plotNumber} สำเร็จ!`
                                : 'ซื้อกระท่อมไม้ Lv.1 สำเร็จ!',
                              desc: 'บ้านของคุณพร้อมอยู่บนหมู่บ้านฝั่งเหนือแล้ว พร้อมรับพรม & ต้นไม้ฟรี!',
                            }
                          )
                        }
                        className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold text-sm cursor-pointer transition"
                      >
                        {busy
                          ? 'กำลังสร้างบ้าน...'
                          : userPoints >= t.cost
                            ? targetPlotMeta
                              ? targetPlotMeta.kind === 'ready_built'
                                ? `🏡 ซื้อบ้านแปลง #${targetPlotMeta.plotNumber} เลย!`
                                : `🪵 ซื้อที่ดินแปลง #${targetPlotMeta.plotNumber} สร้างบ้าน!`
                              : '🏡 ซื้อบ้านหลังแรกเลย!'
                            : (
                              <span className="inline-flex items-center gap-1">
                                <span>ต้องการอีก {(t.cost - userPoints).toLocaleString()}</span>
                                <GoldCoinIcon size={14} />
                              </span>
                            )}
                      </button>
                    ) : (
                      <div className="text-[11px] font-bold text-slate-400 text-center py-1.5">
                        ปลดล็อกโดยอัปเกรดจาก Lv.{t.tier - 1}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
            )}
          </div>
            );
          })()
          )
        ) : isVisiting ? (
          /* Read-Only Visitor 3D House Tour + House Info Sidebar */
          <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-12">
            {/* LEFT: Big Immersive 3D Room (Walkable Read-Only) */}
            <div className="flex-1 lg:col-span-9 relative bg-slate-950 min-h-[300px] flex flex-col">
              <div ref={canvasHostRef} className="flex-1 w-full h-full cursor-pointer" />

              <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
                <div className="pointer-events-auto rounded-xl bg-slate-950/88 border border-sky-400/50 px-3 py-1.5 text-[11px] font-bold text-sky-100">
                  👀 กด WASD / ลูกศร หรือแตะพื้นเพื่อเดินชมบ้านของ {displayOwnerEmoji} {displayOwnerName}
                </div>
              </div>
            </div>

            {/* RIGHT: Read-Only House Tour Details */}
            <div className="max-h-[210px] lg:max-h-none lg:col-span-3 bg-slate-900 border-t lg:border-t-0 lg:border-l border-sky-500/30 flex flex-col min-h-0">
              <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
                <div className="p-3 rounded-2xl bg-gradient-to-br from-sky-950/80 to-slate-800 border border-sky-400/40 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-2xl">{displayOwnerEmoji}</span>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-sky-200 truncate">
                        เจ้าของบ้าน: {displayOwnerName}
                      </div>
                      <div className="text-[11px] text-slate-300">
                        {tierDef.icon} {tierDef.name} • แปลง #{detail.house.plotIndex + 1}
                      </div>
                    </div>
                  </div>
                  <div className="pt-1.5 border-t border-white/10 text-[11px] text-slate-200 flex items-center justify-between">
                    <span>ธีมห้อง:</span>
                    <span className="font-extrabold text-amber-200">
                      {activeThemeDef.icon} {activeThemeDef.name}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-200 flex items-center justify-between">
                    <span>ขนาดพื้นที่:</span>
                    <span className="font-extrabold text-sky-200">
                      {tierDef.gridSize}×{tierDef.gridSize} ช่อง
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-extrabold text-sky-200 flex items-center justify-between">
                    <span>🛋️ เฟอร์นิเจอร์ภายในบ้าน</span>
                    <span className="text-[10px] text-slate-400">{placements.length} ชิ้น</span>
                  </div>

                  {placedFurnitureSummary.length === 0 ? (
                    <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700 text-center text-[11px] text-slate-400">
                      เจ้าของบ้านยังไม่ได้จัดวางเฟอร์นิเจอร์เพิ่มเติม
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 lg:grid-cols-1 gap-1.5">
                      {placedFurnitureSummary.map((item) => (
                        <div
                          key={item.itemId}
                          className="px-2.5 py-2 rounded-xl bg-slate-800/75 border border-slate-700/90 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-base shrink-0">{item.icon}</span>
                            <span className="text-[11px] font-bold text-amber-100 truncate">
                              {item.name}
                            </span>
                          </div>
                          <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-full bg-slate-950/80 text-sky-300 shrink-0">
                            ×{item.count}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-700/80 text-[10.5px] font-bold text-slate-300 leading-relaxed">
                  🔒 โหมดเยี่ยมชม — สามารถเดินดูและชมการตกแต่งได้เต็มที่ เฉพาะเจ้าของบ้านเท่านั้นที่แต่งหรือแก้ไขห้องได้ครับ
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Owned 3D Private House Interior + Decorator Panel */
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
            {/* LEFT: 3D Interactive Room */}
            <div className="lg:col-span-7 xl:col-span-8 relative bg-slate-950 min-h-[280px] flex flex-col">
              <div ref={canvasHostRef} className="flex-1 w-full h-full cursor-pointer" />

              {/* Bottom Overlay Hint & Quick Controls */}
              <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
                <div className="pointer-events-auto rounded-xl bg-slate-950/88 border border-amber-400/50 px-3 py-1.5 text-[11px] font-bold text-amber-100">
                  {mode === 'walk'
                    ? '🚶 กด WASD / ลูกศร หรือแตะพื้นเพื่อเดินเล่นในบ้าน (เดินชนเฟอร์นิเจอร์ได้จริง!)'
                    : selectedInventoryItemId
                      ? `✨ แตะช่องกริดเพื่อวาง "${getFurnitureDef(selectedInventoryItemId)?.name}" (ทิศ ${pendingRotation}°)`
                      : selectedPlacementIdx !== null
                        ? '🛠️ แตะช่องอื่นเพื่อย้าย หรือกดปุ่ม หมุน/เก็บ ด้านขวา'
                        : '🛋️ เลือกเฟอร์นิเจอร์จากคลังเพื่อวาง หรือแตะของในห้องเพื่อย้าย/หมุน'}
                </div>

                {mode === 'decorate' && (
                  <div className="pointer-events-auto flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleRotateSelected}
                      className="px-3 py-1.5 rounded-xl bg-slate-900/95 border border-amber-400 text-amber-200 text-xs font-extrabold cursor-pointer hover:bg-amber-900/60"
                    >
                      🔄 หมุน 90°
                    </button>
                    {selectedPlacementIdx !== null && (
                      <button
                        type="button"
                        onClick={handleRemoveSelected}
                        className="px-3 py-1.5 rounded-xl bg-rose-900/95 border border-rose-400 text-rose-100 text-xs font-extrabold cursor-pointer hover:bg-rose-800"
                      >
                        📦 เก็บเข้าคลัง
                      </button>
                    )}
                    {dirty && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void callHousingAction(
                            { action: 'save_placements', placements },
                            { icon: '💾', title: 'บันทึกการจัดบ้านแล้ว!' }
                          )
                        }
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-300 text-xs font-extrabold cursor-pointer shadow-lg"
                      >
                        {busy ? 'กำลังบันทึก...' : '💾 บันทึกการจัดบ้าน'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT: Inventory / Furniture Shop / Themes & Upgrade */}
            <div className="lg:col-span-5 xl:col-span-4 bg-slate-900 border-t lg:border-t-0 lg:border-l border-amber-500/30 flex flex-col min-h-0">
              <div className="grid grid-cols-3 gap-1 p-2 bg-slate-950/70 border-b border-slate-800">
                {[
                  { id: 'inventory' as const, label: '📦 คลัง/จัดวาง' },
                  { id: 'shop' as const, label: '🛒 ซื้อของ' },
                  { id: 'style' as const, label: '🎨 ธีม/อัปเกรด' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setRightTab(tab.id);
                      if (tab.id === 'inventory') setMode('decorate');
                    }}
                    className={`py-2 rounded-xl text-xs font-extrabold cursor-pointer transition ${
                      rightTab === tab.id
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-800/80 text-amber-100 hover:bg-slate-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                {rightTab === 'inventory' && (
                  <>
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
                      <span>คลิกเลือกของ แล้วแตะช่องบนพื้นห้องเพื่อวาง</span>
                      {dirty && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void callHousingAction(
                              { action: 'save_placements', placements },
                              { icon: '💾', title: 'บันทึกการจัดบ้านแล้ว!' }
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-extrabold cursor-pointer"
                        >
                          💾 บันทึก
                        </button>
                      )}
                    </div>

                    {detail.inventory.length === 0 ? (
                      <div className="text-center py-8 text-xs text-slate-400">
                        ยังไม่มีเฟอร์นิเจอร์ในคลัง — ไปเลือกซื้อที่แท็บ &ldquo;🛒 ซื้อของ&rdquo; ได้เลย!
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        {detail.inventory.map((inv) => {
                          const def = getFurnitureDef(inv.itemId);
                          if (!def) return null;
                          const rem = remainingByItem.get(inv.itemId) ?? 0;
                          const isSel = selectedInventoryItemId === inv.itemId;
                          return (
                            <button
                              key={inv.itemId}
                              type="button"
                              onClick={() => {
                                setMode('decorate');
                                setSelectedPlacementIdx(null);
                                setSelectedInventoryItemId(isSel ? null : inv.itemId);
                                setErrorMsg('');
                              }}
                              className={`p-2.5 rounded-xl border-2 text-left cursor-pointer transition ${
                                isSel
                                  ? 'bg-amber-900/60 border-amber-300'
                                  : 'bg-slate-800/75 border-slate-700 hover:border-amber-400/60'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-xl">{def.icon}</span>
                                <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-full bg-slate-950/80 text-emerald-300">
                                  เหลือ {rem}/{inv.quantity}
                                </span>
                              </div>
                              <div className="text-xs font-extrabold text-amber-100 truncate mt-1">
                                {def.name}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                ขนาด {def.footprintW}×{def.footprintD} {def.walkable ? '• เดินทับได้' : ''}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}

                {rightTab === 'shop' && (
                  <>
                    <div className="grid grid-cols-4 gap-1">
                      {CATEGORY_TABS.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setShopCat(cat.id)}
                          className={`py-1.5 px-1 rounded-lg text-[10px] font-extrabold cursor-pointer ${
                            shopCat === cat.id
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          {cat.icon} {cat.label}
                        </button>
                      ))}
                    </div>

                    <div className="space-y-2">
                      {filteredShop.map((item) => {
                        const ownedQty =
                          detail.inventory.find((i) => i.itemId === item.id)?.quantity ?? 0;
                        const canAfford = userPoints >= item.cost;
                        return (
                          <div
                            key={item.id}
                            className="p-2.5 rounded-xl bg-slate-800/80 border border-slate-700 flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="text-2xl shrink-0">{item.icon}</span>
                              <div className="min-w-0">
                                <div className="text-xs font-extrabold text-amber-100 truncate">
                                  {item.name}
                                  {ownedQty > 0 && (
                                    <span className="ml-1.5 text-[10px] text-emerald-300">
                                      (มี {ownedQty})
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-400 truncate">
                                  {item.footprintW}×{item.footprintD} • {item.desc}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={busy || !canAfford}
                              onClick={() =>
                                void callHousingAction(
                                  { action: 'buy_furniture', itemId: item.id },
                                  {
                                    icon: item.icon,
                                    title: `ซื้อ "${item.name}" แล้ว!`,
                                    desc: 'เข้าไปวางในห้องได้ที่แท็บ คลัง/จัดวาง เลย',
                                  }
                                )
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 font-extrabold text-[11px] shrink-0 cursor-pointer"
                            >
                              {item.cost === 0 ? (
                                'รับฟรี'
                              ) : (
                                <span className="inline-flex items-center gap-1">
                                  <span>{item.cost}</span>
                                  <GoldCoinIcon size={13} />
                                </span>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}

                {rightTab === 'style' && (
                  <div className="space-y-4">
                    {/* Upgrade Section */}
                    <div className="p-3 rounded-2xl bg-gradient-to-br from-amber-950/70 to-slate-800 border border-amber-400/50 space-y-2">
                      <div className="text-xs font-extrabold text-amber-200">
                        ⬆️ อัปเกรดขนาดบ้าน (ปัจจุบัน: {tierDef.shortName})
                      </div>
                      {nextTierDef ? (
                        <>
                          <div className="text-xs text-slate-200">
                            ระดับถัดไป: <strong>{nextTierDef.icon} {nextTierDef.name}</strong> ({nextTierDef.gridSize}×{nextTierDef.gridSize} ช่อง, วางได้ {nextTierDef.maxPlacements} ชิ้น)
                          </div>
                          <button
                            type="button"
                            disabled={busy || userPoints < nextTierDef.cost}
                            onClick={() =>
                              void callHousingAction(
                                { action: 'upgrade_house' },
                                {
                                  icon: nextTierDef.icon,
                                  title: `อัปเกรดเป็น ${nextTierDef.name} สำเร็จ!`,
                                  desc: `ขยายพื้นที่ห้องเป็น ${nextTierDef.gridSize}×${nextTierDef.gridSize} ช่องแล้ว!`,
                                }
                              )
                            }
                            className="w-full py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-slate-950 font-extrabold text-xs cursor-pointer"
                          >
                            {userPoints >= nextTierDef.cost ? (
                              <span className="inline-flex items-center gap-1">
                                <span>⬆️ อัปเกรดเป็น Lv.{nextTierDef.tier} ({nextTierDef.cost.toLocaleString()}</span>
                                <GoldCoinIcon size={13} />
                                <span>)</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1">
                                <span>ต้องสะสมอีก {(nextTierDef.cost - userPoints).toLocaleString()}</span>
                                <GoldCoinIcon size={13} />
                              </span>
                            )}
                          </button>
                        </>
                      ) : (
                        <div className="text-xs font-bold text-emerald-300">
                          👑 บ้านของคุณอัปเกรดถึงระดับสูงสุด (Lv.3 คฤหาสน์คริสตัล) แล้ว!
                        </div>
                      )}
                    </div>

                    {/* Interior Themes */}
                    <div className="space-y-2">
                      <div className="text-xs font-extrabold text-amber-200">
                        🎨 ธีมผนัง & พื้นห้อง
                      </div>
                      <div className="grid grid-cols-1 gap-1.5">
                        {HOUSE_THEMES.map((th) => {
                          const unlocked =
                            th.isStarterFree || detail.unlockedThemes.includes(th.id);
                          const active = detail.house.interiorTheme === th.id;
                          return (
                            <button
                              key={th.id}
                              type="button"
                              disabled={busy || (!unlocked && userPoints < th.cost)}
                              onClick={() =>
                                void callHousingAction(
                                  { action: 'buy_theme', themeId: th.id },
                                  { icon: th.icon, title: `เปลี่ยนธีม "${th.name}" แล้ว!` }
                                )
                              }
                              className={`p-2 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer disabled:opacity-45 ${
                                active
                                  ? 'bg-emerald-900/50 border-emerald-400'
                                  : 'bg-slate-800/80 border-slate-700 hover:border-amber-400/60'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-extrabold text-amber-100">
                                  {th.icon} {th.name}
                                </div>
                                <div className="text-[10px] text-slate-400 truncate">{th.desc}</div>
                              </div>
                              <span className="text-[11px] font-extrabold shrink-0 text-amber-300 inline-flex items-center gap-1">
                                {active ? (
                                  '✅ ใช้อยู่'
                                ) : unlocked ? (
                                  'ใช้ธีม'
                                ) : (
                                  <>
                                    <span>{th.cost}</span>
                                    <GoldCoinIcon size={13} />
                                  </>
                                )}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Exterior Customization */}
                    <div className="p-3 rounded-2xl bg-slate-800/75 border border-slate-700 space-y-2.5">
                      <div className="text-xs font-extrabold text-amber-200">
                        🏠 แต่งป้ายชื่อ & สีบ้านภายนอกบนเกาะ
                      </div>
                      <input
                        type="text"
                        maxLength={32}
                        value={draftHouseName}
                        onChange={(e) => setDraftHouseName(e.target.value)}
                        placeholder="ตั้งชื่อบ้านของคุณ..."
                        className="w-full rounded-lg bg-slate-950 border border-slate-600 px-2.5 py-1.5 text-xs font-bold text-amber-100"
                      />
                      <div>
                        <div className="text-[10px] font-bold text-slate-300 mb-1">สีหลังคา:</div>
                        <div className="flex gap-1.5 flex-wrap">
                          {ROOF_PRESETS.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setDraftRoofColor(c)}
                              className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                                draftRoofColor === c ? 'border-amber-300 scale-110' : 'border-slate-600'
                              }`}
                              style={{ backgroundColor: c }}
                            />
                          ))}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold text-slate-300 mb-1">สีผนังบ้าน:</div>
                        <div className="flex gap-1.5 flex-wrap">
                          {WALL_PRESETS.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setDraftWallColor(c)}
                              className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                                draftWallColor === c ? 'border-amber-300 scale-110' : 'border-slate-600'
                              }`}
                              style={{ backgroundColor: c }}
                            />
                          ))}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void callHousingAction(
                            {
                              action: 'update_style',
                              houseName: draftHouseName,
                              roofColor: draftRoofColor,
                              wallColor: draftWallColor,
                            },
                            { icon: '🎨', title: 'อัปเดตสีและชื่อบ้านบนเกาะแล้ว!' }
                          )
                        }
                        className="w-full py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-xs cursor-pointer"
                      >
                        🎨 บันทึกชื่อ & สีบ้านภายนอก
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
