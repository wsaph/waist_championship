import * as THREE from 'three';
import { disposeObject3D } from '@/engine/scene/scene_manager';
import type { FestivalAvatarRef } from '../types';
import {
  CLOUD_DRINKS,
  LUCKY_AURA_OPTIONS,
  type AuraColorId,
  type CloudDrinkId,
} from './catalog';

export type FestivalHeldPropId =
  | ''
  | CloudDrinkId
  | 'sparkler'
  | 'glowstick'
  | 'grape_bowl'
  | 'banknote_fan';

export interface AvatarFestivalVisualState {
  heldProp: FestivalHeldPropId;
  propExpiresAt: number;
  auraId: AuraColorId | '';
  auraExpiresAt: number;
  tipsyLevel: number;
  tipsyExpiresAt: number;
  startleUntilSec: number;
  cheersUntilSec: number;
}

interface AttachedAvatarNodes {
  avatarRoot: THREE.Object3D;
  propParent: THREE.Object3D;
  propId: FestivalHeldPropId;
  propGroup: THREE.Group | null;
  hiddenOriginalProps: THREE.Object3D[];
  auraId: AuraColorId | '';
  auraGroup: THREE.Group | null;
  sparkTip?: THREE.Object3D;
  blushGroup?: THREE.Group | null;
}

function buildHeldPropMesh(propId: Exclude<FestivalHeldPropId, ''>): {
  group: THREE.Group;
  sparkTip?: THREE.Object3D;
} {
  const g = new THREE.Group();
  g.name = `ny-held-prop-${propId}`;

  if (propId === 'beer') {
    // Classic golden frothy beer mug with handle + puffy foam dome!
    const mug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.14, 0.36, 12),
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xb45309,
        emissiveIntensity: 0.25,
        roughness: 0.25,
      })
    );
    mug.position.y = 0.14;
    const foam = new THREE.Mesh(
      new THREE.SphereGeometry(0.175, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.7 })
    );
    foam.scale.set(1, 0.65, 1);
    foam.position.y = 0.33;
    const handle = new THREE.Mesh(
      new THREE.TorusGeometry(0.1, 0.026, 6, 12),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.3 })
    );
    handle.position.set(0.16, 0.14, 0);
    g.add(mug, foam, handle);
  } else if (propId === 'champagne') {
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.08, 0.22, 8),
      new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.15, metalness: 0.2 })
    );
    stem.position.y = 0.04;
    const flute = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.045, 0.34, 12),
      new THREE.MeshStandardMaterial({
        color: 0xfde68a,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.35,
        roughness: 0.18,
      })
    );
    flute.position.y = 0.3;
    g.add(stem, flute);
  } else if (propId === 'aurora_cocktail') {
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.09, 0.2, 8),
      new THREE.MeshStandardMaterial({ color: 0xf0f9ff, roughness: 0.2 })
    );
    stem.position.y = 0.04;
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.24, 12),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0xc084fc,
        emissiveIntensity: 0.55,
        roughness: 0.18,
      })
    );
    cone.rotation.x = Math.PI;
    cone.position.y = 0.24;
    const umbrella = new THREE.Mesh(
      new THREE.ConeGeometry(0.12, 0.07, 8),
      new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0xec4899, emissiveIntensity: 0.3 })
    );
    umbrella.position.set(0.07, 0.38, 0);
    umbrella.rotation.z = -0.35;
    g.add(stem, cone, umbrella);
  } else if (propId === 'boba_cocoa') {
    const meta = CLOUD_DRINKS.find((d) => d.id === 'boba_cocoa');
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.1, 0.34, 12),
      new THREE.MeshStandardMaterial({
        color: meta?.liquidHex ?? 0x92400e,
        roughness: 0.5,
      })
    );
    cup.position.y = 0.14;
    const lid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15, 0.15, 0.04, 12),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.4 })
    );
    lid.position.y = 0.32;
    const straw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.024, 0.22, 6),
      new THREE.MeshStandardMaterial({ color: 0xf472b6 })
    );
    straw.position.set(0.04, 0.42, 0);
    straw.rotation.z = -0.2;
    g.add(cup, lid, straw);
  } else if (propId === 'sparkler') {
    const stick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.62, 6),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6 })
    );
    stick.position.y = 0.28;
    const tip = new THREE.Group();
    tip.position.y = 0.6;
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    const rays = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.2, 0),
      new THREE.MeshBasicMaterial({
        color: 0xfb923c,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
      })
    );
    tip.add(core, rays);
    g.add(stick, tip);
    return { group: g, sparkTip: tip };
  } else if (propId === 'glowstick') {
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.18, 8),
      new THREE.MeshStandardMaterial({ color: 0x1e293b })
    );
    handle.position.y = 0.04;
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.045, 0.46, 10),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    rod.position.y = 0.34;
    g.add(handle, rod);
    return { group: g, sparkTip: rod };
  } else if (propId === 'grape_bowl') {
    const bowl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.14, 0.14, 12),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.4 })
    );
    bowl.position.y = 0.08;
    g.add(bowl);
    const grapeGeo = new THREE.SphereGeometry(0.055, 7, 7);
    const grapeMat = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x16a34a,
      emissiveIntensity: 0.3,
      roughness: 0.25,
    });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const gr = new THREE.Mesh(grapeGeo, grapeMat);
      gr.position.set(Math.cos(a) * 0.09, 0.17 + (i % 2) * 0.05, Math.sin(a) * 0.09);
      g.add(gr);
    }
  } else if (propId === 'banknote_fan') {
    // Fan of lucky 1,000-baht grey-gold bills!
    const billGeo = new THREE.BoxGeometry(0.28, 0.14, 0.015);
    const billMat = new THREE.MeshStandardMaterial({
      color: 0xd6d3d1,
      emissive: 0xfacc15,
      emissiveIntensity: 0.28,
    });
    for (let i = -2; i <= 2; i++) {
      const bill = new THREE.Mesh(billGeo, billMat);
      bill.position.set(i * 0.04, 0.16 + Math.abs(i) * 0.015, i * 0.015);
      bill.rotation.z = -i * 0.22;
      g.add(bill);
    }
  }

  return { group: g };
}

function buildAuraMesh(auraId: AuraColorId): THREE.Group {
  const opt = LUCKY_AURA_OPTIONS.find((a) => a.id === auraId) ?? LUCKY_AURA_OPTIONS[0];
  const g = new THREE.Group();
  g.name = `ny-aura-${auraId}`;

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.75, 1.08, 28),
    new THREE.MeshBasicMaterial({
      color: opt.hex,
      transparent: true,
      opacity: 0.58,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.09;
  g.add(ring);

  // Orbiting glowing motes
  const moteGeo = new THREE.OctahedronGeometry(0.085, 0);
  const moteMat = new THREE.MeshBasicMaterial({
    color: opt.hex,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
  });
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(moteGeo, moteMat);
    const a = (i / 6) * Math.PI * 2;
    m.position.set(Math.cos(a) * 0.85, 0.65 + (i % 3) * 0.42, Math.sin(a) * 0.85);
    m.userData.moteIndex = i;
    g.add(m);
  }
  return g;
}

export interface AvatarPropsManager {
  setProp: (userId: number, propId: FestivalHeldPropId, durationMs?: number) => void;
  setAura: (userId: number, auraId: AuraColorId | '', durationMs?: number) => void;
  addTipsy: (userId: number, delta: number, clearIfZero?: boolean) => void;
  triggerStartle: (userId: number, elapsed: number) => void;
  triggerCheers: (userId: number, elapsed: number) => void;
  hasActiveHeldProp: (userId: number) => boolean;
  getState: (userId: number) => AvatarFestivalVisualState | undefined;
  update: (
    elapsed: number,
    nowWallMs: number,
    avatars: Map<number, FestivalAvatarRef>,
    seatedUserIds?: ReadonlySet<number>
  ) => void;
  dispose: () => void;
}

export function createAvatarPropsManager(): AvatarPropsManager {
  const states = new Map<number, AvatarFestivalVisualState>();
  const attached = new Map<number, AttachedAvatarNodes>();

  const ensureState = (userId: number): AvatarFestivalVisualState => {
    let s = states.get(userId);
    if (!s) {
      s = {
        heldProp: '',
        propExpiresAt: 0,
        auraId: '',
        auraExpiresAt: 0,
        tipsyLevel: 0,
        tipsyExpiresAt: 0,
        startleUntilSec: 0,
        cheersUntilSec: 0,
      };
      states.set(userId, s);
    }
    return s;
  };

  const restoreHiddenOriginalProps = (node: AttachedAvatarNodes) => {
    for (const orig of node.hiddenOriginalProps) {
      orig.visible = true;
    }
    node.hiddenOriginalProps = [];
  };

  const cleanupNode = (node: AttachedAvatarNodes) => {
    restoreHiddenOriginalProps(node);
    if (node.propGroup) {
      node.propGroup.parent?.remove(node.propGroup);
      disposeObject3D(node.propGroup);
      node.propGroup = null;
    }
    if (node.auraGroup) {
      node.auraGroup.parent?.remove(node.auraGroup);
      disposeObject3D(node.auraGroup);
      node.auraGroup = null;
    }
    if (node.blushGroup) {
      node.blushGroup.parent?.remove(node.blushGroup);
      disposeObject3D(node.blushGroup);
      node.blushGroup = null;
    }
  };

  return {
    setProp(userId, propId, durationMs = 180_000) {
      const s = ensureState(userId);
      s.heldProp = propId;
      s.propExpiresAt = propId ? Date.now() + durationMs : 0;
    },
    setAura(userId, auraId, durationMs = 240_000) {
      const s = ensureState(userId);
      s.auraId = auraId;
      s.auraExpiresAt = auraId ? Date.now() + durationMs : 0;
    },
    addTipsy(userId, delta, clearIfZero = false) {
      const s = ensureState(userId);
      if (clearIfZero && delta === 0) {
        s.tipsyLevel = 0;
        s.tipsyExpiresAt = 0;
        return;
      }
      s.tipsyLevel = Math.min(5, s.tipsyLevel + delta);
      s.tipsyExpiresAt = Date.now() + 90_000;
    },
    triggerStartle(userId, elapsed) {
      const s = ensureState(userId);
      s.startleUntilSec = elapsed + 0.55;
    },
    triggerCheers(userId, elapsed) {
      const s = ensureState(userId);
      s.cheersUntilSec = elapsed + 1.1;
    },
    hasActiveHeldProp(userId) {
      const s = states.get(userId);
      if (!s || !s.heldProp) return false;
      if (s.propExpiresAt > 0 && Date.now() > s.propExpiresAt) return false;
      return true;
    },
    getState(userId) {
      return states.get(userId);
    },
    update(elapsed, nowWallMs, avatars, seatedUserIds) {
      // Remove nodes for departed avatars
      for (const [uid, node] of attached.entries()) {
        const av = avatars.get(uid);
        if (!av || av.rootGroup !== node.avatarRoot) {
          cleanupNode(node);
          attached.delete(uid);
        }
      }

      for (const [uid, s] of states.entries()) {
        if (s.heldProp && s.propExpiresAt > 0 && nowWallMs > s.propExpiresAt) {
          s.heldProp = '';
        }
        if (s.auraId && s.auraExpiresAt > 0 && nowWallMs > s.auraExpiresAt) {
          s.auraId = '';
        }
        if (s.tipsyLevel > 0 && s.tipsyExpiresAt > 0 && nowWallMs > s.tipsyExpiresAt) {
          s.tipsyLevel = 0;
        }

        const av = avatars.get(uid);
        if (!av) continue;

        const propParent =
          !av.isChibiAnimalGlb && av.rpgBones?.armRightBone
            ? av.rpgBones.armRightBone
            : av.armR ?? av.bounceGroup ?? av.rootGroup;

        let node = attached.get(uid);
        if (!node) {
          node = {
            avatarRoot: av.rootGroup,
            propParent,
            propId: '',
            propGroup: null,
            hiddenOriginalProps: [],
            auraId: '',
            auraGroup: null,
            blushGroup: null,
          };
          attached.set(uid, node);
        }

        // Sync held prop mesh & temporarily hide permanent right-hand weapon/food (`propHolderR`) to prevent clipping!
        if (node.propId !== s.heldProp) {
          if (node.propGroup) {
            node.propGroup.parent?.remove(node.propGroup);
            disposeObject3D(node.propGroup);
            node.propGroup = null;
            node.sparkTip = undefined;
          }
          restoreHiddenOriginalProps(node);
          node.propId = s.heldProp;
          if (s.heldProp) {
            // Hide any permanent equipped right-hand props (e.g. boba staff, guitar, pizza, dumbbell)
            if (!av.isChibiAnimalGlb && av.rpgBones?.armRightBone) {
              for (const ch of propParent.children) {
                if (ch.visible && !ch.userData?.isFestivalHeldProp) {
                  ch.visible = false;
                  node.hiddenOriginalProps.push(ch);
                }
              }
            }
            const built = buildHeldPropMesh(s.heldProp);
            built.group.userData.isFestivalHeldProp = true;
            if (!av.isChibiAnimalGlb && av.rpgBones?.armRightBone) {
              // Exact right-paw socket matching `propHolderR` (-0.36, 0, 0.04) in character_entity.ts!
              built.group.position.set(-0.36, -0.04, 0.12);
            } else {
              // 4-legged GLB animal fallback: float neatly beside right cheek/side!
              built.group.position.set(0.45, 0.85, 0.42);
            }
            propParent.add(built.group);
            node.propGroup = built.group;
            node.sparkTip = built.sparkTip;
          }
        }

        // Sync glowing aura
        if (node.auraId !== s.auraId) {
          if (node.auraGroup) {
            node.auraGroup.parent?.remove(node.auraGroup);
            disposeObject3D(node.auraGroup);
            node.auraGroup = null;
          }
          node.auraId = s.auraId;
          if (s.auraId) {
            const aura = buildAuraMesh(s.auraId);
            av.rootGroup.add(aura);
            node.auraGroup = aura;
          }
        }

        // Hide normal island groundPropGroup (yoga mats/shabu pots/card tables) while holding festival items
        if (s.heldProp && av.groundPropGroup) {
          av.groundPropGroup.visible = false;
        }

        // Clean right-arm pose while holding festival props (prevents drink/sparkler clipping into body)
        if (s.heldProp && !av.isChibiAnimalGlb && av.rpgBones?.armRightBone) {
          if (s.cheersUntilSec > elapsed) {
            // Raise glass high for "🍻 ชนแก้ว!" or sipping!
            av.rpgBones.armRightBone.rotation.set(0.28, 0.95, -0.82);
          } else if (s.heldProp === 'glowstick') {
            av.rpgBones.armRightBone.rotation.set(
              0.15,
              0.55,
              -1.15 + Math.sin(elapsed * 7.5 + uid) * 0.42
            );
          } else if (s.heldProp === 'sparkler') {
            av.rpgBones.armRightBone.rotation.set(
              0.2,
              0.75 + Math.sin(elapsed * 4.2 + uid) * 0.22,
              -0.65 + Math.cos(elapsed * 4.2 + uid) * 0.18
            );
          } else if (s.heldProp === 'banknote_fan') {
            av.rpgBones.armRightBone.rotation.set(
              0.18,
              0.92 + Math.sin(elapsed * 12 + uid) * 0.2,
              -0.35
            );
          } else {
            // Drinks & grape bowl: hold comfortably upright in front!
            av.rpgBones.armRightBone.rotation.set(0.16, 0.78, -0.22);
          }
        }

        // Animate sparkler / glowstick tips
        if (node.sparkTip && s.heldProp === 'sparkler') {
          node.sparkTip.rotation.y = elapsed * 14;
          node.sparkTip.rotation.x = elapsed * 9;
          const pulse = 0.78 + Math.sin(elapsed * 32 + uid) * 0.35;
          node.sparkTip.scale.setScalar(pulse);
        } else if (node.sparkTip && s.heldProp === 'glowstick') {
          const hue = (elapsed * 0.35 + uid * 0.17) % 1;
          ((node.sparkTip as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setHSL(
            hue,
            0.92,
            0.62
          );
        }

        if (node.auraGroup) {
          node.auraGroup.rotation.y = elapsed * 0.85;
          node.auraGroup.children.forEach((ch) => {
            const idx = ch.userData.moteIndex;
            if (typeof idx === 'number') {
              ch.position.y = 0.55 + ((elapsed * 0.65 + idx * 0.27) % 1.45);
            }
          });
        }

        // Playful pop-snap startle hop (only when standing, not while strapped to swing!)
        const isSeated = Boolean(seatedUserIds?.has(uid));
        if (!isSeated && s.startleUntilSec > elapsed && av.bounceGroup) {
          const remain = s.startleUntilSec - elapsed;
          const jump = Math.sin((remain / 0.55) * Math.PI) * 0.95;
          av.bounceGroup.position.y = Math.max(av.bounceGroup.position.y, jump);
        }

        // Lighthearted tipsy rosy sway after 3+ beers/champagnes
        if (s.tipsyLevel >= 3) {
          if (!isSeated && av.bounceGroup) {
            av.bounceGroup.rotation.z = Math.sin(elapsed * 3.4 + uid) * 0.14;
          }
          if (!node.blushGroup) {
            const bg = new THREE.Group();
            const cheekMat = new THREE.MeshBasicMaterial({
              color: 0xfb7185,
              transparent: true,
              opacity: 0.55,
            });
            const halo = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.44, 16), cheekMat);
            halo.rotation.x = -Math.PI / 2;
            halo.position.y = 2.15;
            bg.add(halo);
            av.rootGroup.add(bg);
            node.blushGroup = bg;
          }
          node.blushGroup.rotation.y = elapsed * 2.4;
        } else if (node.blushGroup) {
          node.blushGroup.parent?.remove(node.blushGroup);
          disposeObject3D(node.blushGroup);
          node.blushGroup = null;
          if (!isSeated && av.bounceGroup) av.bounceGroup.rotation.z = 0;
        }
      }
    },
    dispose() {
      for (const node of attached.values()) {
        cleanupNode(node);
      }
      attached.clear();
      states.clear();
    },
  };
}
