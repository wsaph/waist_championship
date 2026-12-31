import * as THREE from 'three';
import { disposeObject3D } from '@/engine/scene/scene_manager';
import {
  getCurrentBgmTrack,
  isBgmPlaying,
  startBgm,
  updateFestivalBgmYoutubeId,
} from '@/engine/core/audio_manager';
import type {
  FestivalAvatarRef,
  FestivalFrameContext,
  FestivalSceneContext,
  FestivalSceneController,
} from '../types';
import {
  CLOUD_BAR_POS,
  CLOUD_DANCE_PLAZA_POS,
  CLOUD_DRINKS,
  CLOUD_FIRECRACKER_POS,
  CLOUD_GRAPE_TABLE_POS,
  CLOUD_GROUND_Y,
  CLOUD_LIVE_SCREEN_SLOTS,
  CLOUD_PICNIC_MATS,
  CLOUD_SEATS,
  CLOUD_SPAWN_POINT,
  CLOUD_SUPERSTITION_POS,
  CLOUD_SWING_POS,
  CLOUD_WISH_BOX_POS,
  DEFAULT_NEW_YEAR_CONTROL_STATE,
  LUCKY_AURA_OPTIONS,
  NEW_YEAR_LIVE_SCREEN_COUNT,
  NY_CHEERS_EVENT,
  NY_CONCERT_BGM_TRACK_ID,
  NY_DEFAULT_CONCERT_YT_ID,
  NY_DEFAULT_MIDNIGHT_YT_ID,
  NY_FIRECRACKER_EVENT,
  NY_FIREWORK_LAUNCH_EVENT,
  NY_MIDNIGHT_BGM_TRACK_ID,
  NY_PROP_STATE_EVENT,
  NY_SEAT_STATE_EVENT,
  NY_SUPERSTITION_EVENT,
  NY_SWING_BOOST_EVENT,
  computeNewYearShowState,
  detectLiveStreamProvider,
  getCloudSeatById,
  isValidAuraColorId,
  isValidCloudDrinkId,
  isValidFirecrackerType,
  isValidFireworkStyle,
  pickAvailableCloudSeat,
  type AuraColorId,
  type CloudDrinkId,
  type CloudSeatDef,
  type FirecrackerTypeId,
  type FireworkAnimalId,
  type FireworkStyleId,
  type NewYearControlState,
  type NewYearLiveScreenSlot,
  type NewYearWishItem,
} from './catalog';
import { buildCloudPlatform3D } from './cloudPlatform3d';
import { createNewYearFireworksController } from './fireworks3d';
import { createFirecrackersController } from './firecrackers3d';
import { createAvatarPropsManager, type FestivalHeldPropId } from './avatarProps3d';
import {
  playCheersClinkSfx,
  playFirecrackerSfx,
  playSuperstitionChimeSfx,
} from './bgm';

export interface NewYearSceneUiSnapshot {
  nearZone:
    | ''
    | 'swing'
    | 'picnic_0'
    | 'picnic_1'
    | 'picnic_2'
    | 'concert_stage'
    | 'live_screen'
    | 'drink_bar'
    | 'superstitions'
    | 'firecrackers'
    | 'wish_box';
  seatedId: string;
  seatedGroup: CloudSeatDef['group'] | '';
  swingOccupiedCount: number;
  heldProp: FestivalHeldPropId;
  activeAura: AuraColorId | '';
  tipsyLevel: number;
  canCheersWithName: string;
  canCheersWithUserId: number | null;
  showPhase: string;
  isFireworksActive: boolean;
  nearLiveSlot: number | null;
  lastTappedLiveSlot: number;
  liveScreenTapAction: 'select_or_toggle' | 'force_pip';
  liveScreenTapNonce: number;
}

export function createNewYearSceneController(
  ctx: FestivalSceneContext
): FestivalSceneController<NewYearWishItem> {
  const { scene, labelsContainer, qualityTier, showToast, broadcastRealtimeEvent, onUiStateChange } = ctx;

  const group = new THREE.Group();
  group.name = 'new-year-festival-world';
  group.visible = false;

  const platform = buildCloudPlatform3D(qualityTier);
  const fireworks = createNewYearFireworksController(qualityTier);
  const firecrackers = createFirecrackersController(qualityTier);
  const avatarProps = createAvatarPropsManager();

  group.add(platform.group, fireworks.group, firecrackers.group);
  scene.add(group);

  // Floating 3D Landmark HTML Tags (static landmarks + dynamic 4 curved-arc live screens)
  const landmarkDefs = [
    { label: '🎤 เวทีคอนเสิร์ตพี่ยาม', x: 0, y: 7.4, z: -17.5 },
    { label: '🎢 ชิงช้ายาว 6 ที่นั่ง', x: CLOUD_SWING_POS.x, y: 5.4, z: CLOUD_SWING_POS.z },
    { label: '🍺 บูธเครื่องดื่มก้อนเมฆ', x: CLOUD_BAR_POS.x, y: 4.1, z: CLOUD_BAR_POS.z },
    { label: '🍇 ซุ้มความเชื่อปีใหม่', x: CLOUD_GRAPE_TABLE_POS.x + 1.4, y: 3.4, z: CLOUD_GRAPE_TABLE_POS.z - 1.2 },
    { label: '🧨 ลานจุดประทัด', x: CLOUD_FIRECRACKER_POS.x + 2.4, y: 2.6, z: CLOUD_FIRECRACKER_POS.z },
    { label: '✨ กล่องฝากคำอวยพรพลุ', x: CLOUD_WISH_BOX_POS.x, y: 3.1, z: CLOUD_WISH_BOX_POS.z },
  ];
  const landmarkTags: Array<{ el: HTMLDivElement; pos: THREE.Vector3 }> = [];
  const liveScreenTags: Array<{
    slot: number;
    el: HTMLDivElement;
    pillEl: HTMLDivElement;
    pos: THREE.Vector3;
    lastText: string;
  }> = [];
  if (typeof document !== 'undefined' && labelsContainer) {
    for (const lm of landmarkDefs) {
      const el = document.createElement('div');
      el.className = 'player-tag pointer-events-none';
      el.style.display = 'none';
      el.innerHTML = `<div class="player-tag-pill" style="background:rgba(15,23,42,0.82);color:#fef08a;border-color:rgba(251,191,36,0.65);">${lm.label}</div>`;
      labelsContainer.appendChild(el);
      landmarkTags.push({ el, pos: new THREE.Vector3(lm.x, lm.y, lm.z) });
    }
    for (const slotDef of CLOUD_LIVE_SCREEN_SLOTS) {
      const el = document.createElement('div');
      el.className = 'player-tag pointer-events-none';
      el.style.display = 'none';
      const pillEl = document.createElement('div');
      pillEl.className = 'player-tag-pill';
      pillEl.style.background = 'rgba(15,23,42,0.84)';
      pillEl.style.color = '#fef08a';
      pillEl.style.borderColor = 'rgba(239,68,68,0.75)';
      pillEl.textContent = `📺 ${slotDef.label}`;
      el.appendChild(pillEl);
      labelsContainer.appendChild(el);
      liveScreenTags.push({
        slot: slotDef.slot,
        el,
        pillEl,
        // Row 0 tags sit cleanly below the bottom frame; Row 1 tags sit above the top frame -> ZERO tag overlap!
        pos: new THREE.Vector3(
          slotDef.x,
          slotDef.row === 0 ? slotDef.y - 2.15 : slotDef.y + 2.25,
          slotDef.z
        ),
        lastText: pillEl.textContent,
      });
    }
  }

  // Seated players map: userId -> seatId
  const seatAssignments = new Map<number, string>();
  const savedPreRitualProp = new Map<number, FestivalHeldPropId>();
  let localUserId: number | null = null;
  let lastElapsed = 0;
  let lastLocalPos = { x: CLOUD_SPAWN_POINT.x, y: CLOUD_GROUND_Y, z: CLOUD_SPAWN_POINT.z };
  let lastAvatars = new Map<number, FestivalAvatarRef>();
  let activeLiveSlot = 0;
  let lastTappedLiveSlot = 0;
  let liveScreenTapAction: 'select_or_toggle' | 'force_pip' = 'select_or_toggle';
  let liveScreenTapNonce = 0;
  let lastUiSig = '';
  let lastAppliedConcertYt = '';
  let lastAppliedMidnightYt = '';

  const _proj = new THREE.Vector3();

  const resetAvatarPoseOnStand = (uid: number) => {
    const av = lastAvatars.get(uid);
    if (!av) return;
    if (av.bounceGroup) {
      av.bounceGroup.position.set(0, 0, 0);
      av.bounceGroup.rotation.set(0, 0, 0);
    }
    if (!av.isChibiAnimalGlb && av.rpgBones) {
      av.rpgBones.torsoBone?.rotation.set(0, 0, 0);
      av.rpgBones.headBone?.rotation.set(0, 0, 0);
      av.rpgBones.legLeftBone?.rotation.set(0, 0, 0);
      av.rpgBones.legRightBone?.rotation.set(0, 0, 0);
      av.rpgBones.armLeftBone?.rotation.set(0, 0, 0);
      av.rpgBones.armRightBone?.rotation.set(0, 0, 0);
    }
  };

  const restoreRitualProp = (uid: number) => {
    const cur = avatarProps.getState(uid)?.heldProp ?? '';
    if (cur === 'grape_bowl' || cur === 'banknote_fan') {
      const prev = savedPreRitualProp.get(uid) ?? '';
      savedPreRitualProp.delete(uid);
      avatarProps.setProp(uid, prev, prev ? 240_000 : 0);
      broadcastRealtimeEvent?.(NY_PROP_STATE_EVENT, {
        userId: uid,
        propId: prev,
      });
    } else {
      savedPreRitualProp.delete(uid);
    }
  };

  const getOccupiedSet = (): Set<string> => new Set(seatAssignments.values());

  const sitLocalOnGroup = (targetGroup: CloudSeatDef['group']) => {
    if (!localUserId) return;
    const currentSeat = seatAssignments.get(localUserId);
    if (currentSeat && getCloudSeatById(currentSeat)?.group === targetGroup) {
      return;
    }
    const free = pickAvailableCloudSeat(targetGroup, getOccupiedSet());
    if (!free) {
      showToast('😅', 'ที่นั่งเต็มแล้ว!', 'ลองเลือกที่นั่งโซนอื่นหรือรอเพื่อนลุกก่อนนะ');
      return;
    }
    seatAssignments.set(localUserId, free.seatId);
    broadcastRealtimeEvent?.(NY_SEAT_STATE_EVENT, {
      userId: localUserId,
      seatId: free.seatId,
    });
    showToast(
      targetGroup === 'swing' ? '🎢' : targetGroup === 'grape_table' ? '🍇' : '🧺',
      free.label,
      targetGroup === 'swing'
        ? 'นั่งชิงช้าชมพลุพร้อมเพื่อนได้เลย! กดแกว่งแรงขึ้นได้ด้วยนะ'
        : targetGroup === 'grape_table'
          ? 'มุดใต้โต๊ะพร้อมแล้ว! กดกินองุ่นให้ครบ 12 เม็ดเลย!'
          : 'นั่งชิลบนเสื่อปิกนิกชมพลุได้เลย!'
    );
  };

  const standUpLocal = () => {
    if (!localUserId) return;
    const prev = seatAssignments.get(localUserId);
    if (!prev) return;
    const def = getCloudSeatById(prev);
    seatAssignments.delete(localUserId);
    resetAvatarPoseOnStand(localUserId);
    broadcastRealtimeEvent?.(NY_SEAT_STATE_EVENT, {
      userId: localUserId,
      seatId: '',
    });
    if (def) {
      const exitZ = def.group === 'swing' ? def.z - 2.4 : def.z + 2.2;
      ctx.onPlayerTeleport?.(def.x, CLOUD_GROUND_Y, exitZ, Math.PI / 2);
    }
  };

  const handleCommand = (command: string, payload?: Record<string, unknown>) => {
    if (command === 'set_active_live_slot') {
      const slotNum = Number(payload?.slot);
      if (
        Number.isInteger(slotNum) &&
        slotNum >= 0 &&
        slotNum < NEW_YEAR_LIVE_SCREEN_COUNT
      ) {
        activeLiveSlot = slotNum;
      }
      return;
    }
    if (command === 'toggle_live_pip') {
      const slotNum = Number(payload?.slot);
      if (
        Number.isInteger(slotNum) &&
        slotNum >= 0 &&
        slotNum < NEW_YEAR_LIVE_SCREEN_COUNT
      ) {
        lastTappedLiveSlot = slotNum;
      }
      liveScreenTapAction = 'force_pip';
      liveScreenTapNonce++;
      return;
    }
    if (!localUserId) return;
    const uid = localUserId;

    if (command === 'sit_group') {
      const grp = String(payload?.group ?? '') as CloudSeatDef['group'];
      if (
        grp === 'swing' ||
        grp === 'picnic_0' ||
        grp === 'picnic_1' ||
        grp === 'picnic_2' ||
        grp === 'grape_table'
      ) {
        sitLocalOnGroup(grp);
      }
      return;
    }

    if (command === 'stand_up') {
      standUpLocal();
      return;
    }

    if (command === 'boost_swing') {
      platform.boostSwing(0.24);
      broadcastRealtimeEvent?.(NY_SWING_BOOST_EVENT, { userId: uid, power: 0.24 });
      ctx.onLocalSpeechBubble?.('วู้ววว!! แกว่งสูง ๆ เลย!! 🎢✨', 3000);
      return;
    }

    if (command === 'grab_drink') {
      const drinkId = payload?.drinkId;
      if (!isValidCloudDrinkId(drinkId)) return;
      const meta = CLOUD_DRINKS.find((d) => d.id === drinkId)!;
      avatarProps.setProp(uid, drinkId, 300_000);
      if (meta.alcoholStrength === 0) {
        avatarProps.addTipsy(uid, 0, true);
      }
      broadcastRealtimeEvent?.(NY_PROP_STATE_EVENT, {
        userId: uid,
        propId: drinkId,
        tipsyDelta: 0,
        clearTipsy: meta.alcoholStrength === 0,
      });
      showToast(meta.emoji, `หยิบ${meta.name}แล้ว!`, 'ถือเดินเล่น นั่งชิงช้า หรือกดชนแก้วกับเพื่อนได้เลย');
      return;
    }

    if (command === 'sip_drink') {
      const st = avatarProps.getState(uid);
      if (!st || !isValidCloudDrinkId(st.heldProp)) return;
      const meta = CLOUD_DRINKS.find((d) => d.id === st.heldProp)!;
      avatarProps.triggerCheers(uid, lastElapsed);
      if (meta.alcoholStrength > 0) {
        avatarProps.addTipsy(uid, 1, false);
        const newLevel = avatarProps.getState(uid)?.tipsyLevel ?? 1;
        ctx.onLocalSpeechBubble?.(
          newLevel >= 3
            ? `อึก ๆ~ ${meta.emoji} เอิ๊ก... ลานก้อนเมฆหมุนนิด ๆ นะเนี่ย! 😵‍💫💕`
            : `อึก ๆ~ ${meta.emoji} ชื่นใจรับปีใหม่!!`,
          3400
        );
      } else {
        avatarProps.addTipsy(uid, 0, true);
        ctx.onLocalSpeechBubble?.(`อุ่นละมุน~ ${meta.emoji} สร่างเมาเลย!`, 3000);
      }
      broadcastRealtimeEvent?.(NY_PROP_STATE_EVENT, {
        userId: uid,
        propId: st.heldProp,
        tipsyDelta: meta.alcoholStrength,
        clearTipsy: meta.alcoholStrength === 0,
      });
      return;
    }

    if (command === 'cheers') {
      const targetUserId = Number(payload?.targetUserId ?? 0) || null;
      const targetName = String(payload?.targetName ?? 'เพื่อน');
      playCheersClinkSfx();
      avatarProps.triggerCheers(uid, lastElapsed);
      if (targetUserId) avatarProps.triggerCheers(targetUserId, lastElapsed);
      ctx.onLocalSpeechBubble?.(`🍻 ชนแก้วกับ ${targetName}!! สวัสดีปีใหม่ 2027!`, 3800);
      broadcastRealtimeEvent?.(NY_CHEERS_EVENT, {
        userId: uid,
        targetUserId,
        targetName,
      });
      return;
    }

    if (command === 'wave_glowstick') {
      avatarProps.setProp(uid, 'glowstick', 120_000);
      ctx.onLocalSpeechBubble?.('🎤 พี่ยามร้องโคตรมันส์!! โบกแท่งไฟ!! ✨', 3500);
      broadcastRealtimeEvent?.(NY_PROP_STATE_EVENT, {
        userId: uid,
        propId: 'glowstick',
      });
      return;
    }

    if (command === 'drop_prop') {
      avatarProps.setProp(uid, '', 0);
      broadcastRealtimeEvent?.(NY_PROP_STATE_EVENT, { userId: uid, propId: '' });
      return;
    }

    if (command === 'firecracker') {
      const type = payload?.type;
      if (!isValidFirecrackerType(type)) return;
      const av = lastAvatars.get(uid);
      const rotY = av?.rootGroup.rotation.y ?? Math.PI / 2;
      // Forward vector for +X facing avatars rotated by rotY: (cos(rotY), -sin(rotY))
      const dirX = Math.cos(rotY);
      const dirZ = -Math.sin(rotY);

      if (type === 'sparkler') {
        avatarProps.setProp(uid, 'sparkler', 20_000);
        playFirecrackerSfx('sparkler');
        broadcastRealtimeEvent?.(NY_PROP_STATE_EVENT, {
          userId: uid,
          propId: 'sparkler',
          durationMs: 20_000,
        });
        return;
      }

      firecrackers.spawn({
        type,
        fromX: lastLocalPos.x,
        fromZ: lastLocalPos.z,
        dirX,
        dirZ,
        senderUserId: uid,
        allowAudio: true,
      });
      broadcastRealtimeEvent?.(NY_FIRECRACKER_EVENT, {
        userId: uid,
        type,
        fromX: Number(lastLocalPos.x.toFixed(2)),
        fromZ: Number(lastLocalPos.z.toFixed(2)),
        dirX: Number(dirX.toFixed(2)),
        dirZ: Number(dirZ.toFixed(2)),
      });
      return;
    }

    if (command === 'superstition_start') {
      const kind = String(payload?.kind ?? '');
      const existingProp = avatarProps.getState(uid)?.heldProp ?? '';
      if (existingProp && existingProp !== 'grape_bowl' && existingProp !== 'banknote_fan') {
        savedPreRitualProp.set(uid, existingProp);
      }
      if (kind === 'grapes_12') {
        sitLocalOnGroup('grape_table');
        avatarProps.setProp(uid, 'grape_bowl', 60_000);
        broadcastRealtimeEvent?.(NY_PROP_STATE_EVENT, { userId: uid, propId: 'grape_bowl' });
      } else if (kind === 'count_money') {
        if (seatAssignments.get(uid)?.startsWith('grape_table_')) {
          standUpLocal();
        }
        avatarProps.setProp(uid, 'banknote_fan', 45_000);
        broadcastRealtimeEvent?.(NY_PROP_STATE_EVENT, { userId: uid, propId: 'banknote_fan' });
      }
      return;
    }

    if (command === 'superstition_cancel') {
      restoreRitualProp(uid);
      if (seatAssignments.get(uid)?.startsWith('grape_table_')) {
        standUpLocal();
      }
      return;
    }

    if (command === 'superstition_step') {
      const step = Number(payload?.step ?? 0);
      playSuperstitionChimeSfx(step);
      return;
    }

    if (command === 'superstition_complete') {
      const auraId = payload?.auraId;
      const bubble = String(payload?.bubble ?? '');
      restoreRitualProp(uid);
      if (isValidAuraColorId(auraId)) {
        avatarProps.setAura(uid, auraId, 300_000);
        playSuperstitionChimeSfx(5);
        if (bubble) ctx.onLocalSpeechBubble?.(bubble, 4500);
        broadcastRealtimeEvent?.(NY_SUPERSTITION_EVENT, {
          userId: uid,
          auraId,
          bubble,
        });
      }
      if (seatAssignments.get(uid)?.startsWith('grape_table_')) {
        standUpLocal();
      }
      return;
    }

    if (command === 'launch_player_firework') {
      const styleId = isValidFireworkStyle(payload?.styleId)
        ? (payload?.styleId as FireworkStyleId)
        : 'chrysanthemum';
      const animalId = payload?.animalId as FireworkAnimalId | undefined;
      const colorHex = String(payload?.colorHex ?? '#FBBF24');
      const wishText = String(payload?.wishText ?? '');
      const senderName = String(payload?.senderName ?? '');
      const x = (Math.random() - 0.5) * 32;
      const z = -45 - Math.random() * 8;
      fireworks.spawnPlayerFirework({
        styleId,
        animalId,
        colorHex,
        wishText,
        senderName,
        x,
        z,
      });
      broadcastRealtimeEvent?.(NY_FIREWORK_LAUNCH_EVENT, {
        userId: uid,
        styleId,
        animalId,
        colorHex,
        wishText,
        senderName,
        x: Number(x.toFixed(1)),
        z: Number(z.toFixed(1)),
      });
    }
  };

  const handleRealtimeEvent = (event: string, payload: Record<string, unknown>) => {
    const uid = Number(payload?.userId ?? 0);

    if (event === NY_SEAT_STATE_EVENT && uid > 0) {
      const seatId = String(payload?.seatId ?? '');
      if (!seatId) {
        seatAssignments.delete(uid);
        resetAvatarPoseOnStand(uid);
      } else if (getCloudSeatById(seatId)) {
        seatAssignments.set(uid, seatId);
      }
      return;
    }

    if (event === NY_SWING_BOOST_EVENT) {
      platform.boostSwing(Number(payload?.power ?? 0.22));
      return;
    }

    if (event === NY_PROP_STATE_EVENT && uid > 0) {
      const propId = String(payload?.propId ?? '') as FestivalHeldPropId;
      const dur = Number(payload?.durationMs ?? 240_000);
      avatarProps.setProp(uid, propId, dur);
      if (payload?.clearTipsy) {
        avatarProps.addTipsy(uid, 0, true);
      } else if (Number(payload?.tipsyDelta ?? 0) > 0) {
        avatarProps.addTipsy(uid, Number(payload.tipsyDelta), false);
      }
      return;
    }

    if (event === NY_CHEERS_EVENT && uid > 0) {
      playCheersClinkSfx();
      avatarProps.triggerCheers(uid, lastElapsed);
      const tUid = Number(payload?.targetUserId ?? 0);
      if (tUid > 0) avatarProps.triggerCheers(tUid, lastElapsed);
      return;
    }

    if (event === NY_FIRECRACKER_EVENT) {
      const type = payload?.type;
      if (isValidFirecrackerType(type) && type !== 'sparkler') {
        firecrackers.spawn({
          type,
          fromX: Number(payload?.fromX ?? CLOUD_FIRECRACKER_POS.x),
          fromZ: Number(payload?.fromZ ?? CLOUD_FIRECRACKER_POS.z),
          dirX: Number(payload?.dirX ?? 0),
          dirZ: Number(payload?.dirZ ?? -1),
          senderUserId: uid || null,
          allowAudio: true,
        });
      }
      return;
    }

    if (event === NY_SUPERSTITION_EVENT && uid > 0) {
      const auraId = payload?.auraId;
      if (isValidAuraColorId(auraId)) {
        avatarProps.setAura(uid, auraId, 300_000);
      }
      return;
    }

    if (event === NY_FIREWORK_LAUNCH_EVENT) {
      fireworks.spawnPlayerFirework({
        styleId: isValidFireworkStyle(payload?.styleId) ? payload.styleId : 'chrysanthemum',
        animalId: payload?.animalId as FireworkAnimalId | undefined,
        colorHex: String(payload?.colorHex ?? '#FBBF24'),
        wishText: String(payload?.wishText ?? ''),
        senderName: String(payload?.senderName ?? ''),
        x: typeof payload?.x === 'number' ? payload.x : undefined,
        z: typeof payload?.z === 'number' ? payload.z : undefined,
      });
    }
  };

  return {
    group,
    replacesIslandWorld: true,
    getWalkBounds: () => platform.walkBounds,
    getObstacles: () => platform.obstacles,
    sampleGroundY: () => CLOUD_GROUND_Y,
    getWalkableTargets: () => platform.walkableTargets,
    getCameraColliders: () => platform.cameraColliders,
    getSpawnPoint: () => ({ ...CLOUD_SPAWN_POINT }),
    isPlayerMovementLocked: (userId: number) => seatAssignments.has(userId),
    shouldSuppressIdleActivity: (userId: number) =>
      seatAssignments.has(userId) || avatarProps.hasActiveHeldProp(userId),
    handleCommand,
    handleRealtimeEvent,
    getHelloReplyPayload() {
      if (!localUserId) return null;
      const seatId = seatAssignments.get(localUserId) ?? '';
      const st = avatarProps.getState(localUserId);
      if (!seatId && !st?.heldProp && !st?.auraId) return null;
      return {
        s: seatId || undefined,
        p: st?.heldProp || undefined,
        a: st?.auraId || undefined,
        t: st?.tipsyLevel || undefined,
      };
    },
    applyHelloReplyPayload(userId: number, payload: Record<string, unknown>) {
      const seatId = String(payload?.s ?? '');
      if (seatId && getCloudSeatById(seatId)) {
        seatAssignments.set(userId, seatId);
      }
      const prop = String(payload?.p ?? '') as FestivalHeldPropId;
      if (prop) avatarProps.setProp(userId, prop, 240_000);
      const aura = String(payload?.a ?? '');
      if (isValidAuraColorId(aura)) avatarProps.setAura(userId, aura, 240_000);
      const tipsy = Number(payload?.t ?? 0);
      if (tipsy > 0) avatarProps.addTipsy(userId, tipsy, false);
    },
    onPointerTap(raycaster: THREE.Raycaster): boolean {
      if (!group.visible) return false;
      const hits = raycaster.intersectObjects(platform.group.children, true);
      for (const h of hits) {
        let cur: THREE.Object3D | null = h.object;
        while (cur) {
          const z = cur.userData?.nyZone as string | undefined;
          if (z === 'swing' || z === 'picnic_0' || z === 'picnic_1' || z === 'picnic_2') {
            sitLocalOnGroup(z);
            return true;
          }
          if (z === 'live_screen') {
            const slotNum = Number(cur.userData?.nyLiveSlot ?? 0);
            lastTappedLiveSlot =
              Number.isInteger(slotNum) &&
              slotNum >= 0 &&
              slotNum < NEW_YEAR_LIVE_SCREEN_COUNT
                ? slotNum
                : 0;
            liveScreenTapAction = 'select_or_toggle';
            liveScreenTapNonce++;
            return true;
          }
          cur = cur.parent;
        }
      }
      return false;
    },
    update(frame: FestivalFrameContext<NewYearWishItem>) {
      group.visible = frame.isVisible;
      if (!frame.isVisible) {
        for (const t of landmarkTags) t.el.style.display = 'none';
        for (const lt of liveScreenTags) lt.el.style.display = 'none';
        return;
      }

      const dt = frame.delta ?? 1 / 60;
      lastElapsed = frame.elapsed;
      localUserId = frame.localUserId ?? frame.viewerUserId ?? null;
      if (frame.localPlayerPos) {
        lastLocalPos = frame.localPlayerPos;
      }
      if (frame.avatars) {
        lastAvatars = frame.avatars;
      }

      const serverNow = frame.serverNowMs ?? frame.nowWallMs;
      const ctrl = (frame.adminControl as NewYearControlState | null) ?? DEFAULT_NEW_YEAR_CONTROL_STATE;
      const showState = computeNewYearShowState(serverNow, ctrl);

      // Sync both pre-midnight (18:00-23:59) and midnight (00:00+) YouTube DJ overrides live from /cat!
      const wantedConcertYt = ctrl.concertYoutubeId?.trim() || NY_DEFAULT_CONCERT_YT_ID;
      if (wantedConcertYt !== lastAppliedConcertYt) {
        lastAppliedConcertYt = wantedConcertYt;
        updateFestivalBgmYoutubeId(NY_CONCERT_BGM_TRACK_ID, wantedConcertYt);
      }
      const wantedMidnightYt = ctrl.midnightYoutubeId?.trim() || NY_DEFAULT_MIDNIGHT_YT_ID;
      if (wantedMidnightYt !== lastAppliedMidnightYt) {
        lastAppliedMidnightYt = wantedMidnightYt;
        updateFestivalBgmYoutubeId(NY_MIDNIGHT_BGM_TRACK_ID, wantedMidnightYt);
      }

      // Automatically switch from pre-midnight track -> midnight New Year dance track (`WYqY4xiDvUY` or DJ slot 2) at 00:00!
      const shouldMidnightTrack = showState.isFireworksActive || showState.phase === 'post_show';
      if (isBgmPlaying()) {
        const wantedTrack = shouldMidnightTrack
          ? NY_MIDNIGHT_BGM_TRACK_ID
          : NY_CONCERT_BGM_TRACK_ID;
        if (getCurrentBgmTrack() !== wantedTrack) {
          startBgm(wantedTrack);
        }
      }

      const liveScreensList: readonly NewYearLiveScreenSlot[] =
        Array.isArray(ctrl.liveScreens) && ctrl.liveScreens.length > 0
          ? ctrl.liveScreens
          : ctrl.liveYoutubeId
            ? [
                {
                  slot: 0,
                  provider: detectLiveStreamProvider(ctrl.liveYoutubeId),
                  videoId: ctrl.liveYoutubeId,
                  title: ctrl.liveYoutubeTitle,
                },
              ]
            : [];
      const activeLiveBySlot = new Map<number, NewYearLiveScreenSlot>();
      for (const s of liveScreensList) {
        if (s?.videoId?.trim() && s.slot >= 0 && s.slot < NEW_YEAR_LIVE_SCREEN_COUNT) {
          activeLiveBySlot.set(s.slot, s);
        }
      }
      const effectiveSelectedLiveSlot = activeLiveBySlot.has(activeLiveSlot)
        ? activeLiveSlot
        : (activeLiveBySlot.keys().next().value ?? 0);

      platform.update(dt, frame.elapsed, showState, {
        liveYoutubeId: ctrl.liveYoutubeId,
        liveYoutubeTitle: ctrl.liveYoutubeTitle,
        liveScreens: liveScreensList,
        activeLiveSlot: effectiveSelectedLiveSlot,
      });
      fireworks.update(dt, showState, frame.items ?? [], true);
      firecrackers.update(dt, (popX, popZ) => {
        // Playful pop-snap startle bounce for any avatar standing near the crack!
        if (!frame.avatars) return;
        for (const [uid, av] of frame.avatars.entries()) {
          const d = Math.hypot(av.rootGroup.position.x - popX, av.rootGroup.position.z - popZ);
          if (d < 3.4) {
            avatarProps.triggerStartle(uid, frame.elapsed);
          }
        }
      });

      // Apply seated poses (6-seat swing pendulum sync, picnic mats, crawl-under grape table!)
      const seatedIdsSet = new Set<number>(seatAssignments.keys());
      if (frame.avatars) {
        for (const [uid, seatId] of seatAssignments.entries()) {
          const av = frame.avatars.get(uid);
          const def = getCloudSeatById(seatId);
          if (!av || !def) continue;

          // Always hide normal-island groundPropGroup (yoga mats/shabu/cards/pull-up bars) while seated!
          if (av.groundPropGroup) {
            av.groundPropGroup.visible = false;
          }

          if (def.group === 'swing') {
            const sp = platform.getSwingSeatWorldPos(def.seatIndex);
            av.rootGroup.position.set(sp.x, sp.y, sp.z);
            av.targetPos?.set(sp.x, sp.y, sp.z);
            av.rootGroup.rotation.y = def.facingY;
            if (av.bounceGroup) {
              av.bounceGroup.position.set(0, 0, 0);
              av.bounceGroup.rotation.set(0, 0, sp.pitch * 0.35);
            }
            if (!av.isChibiAnimalGlb && av.rpgBones) {
              av.rpgBones.torsoBone?.rotation.set(-0.08 + sp.pitch * 0.15, 0, 0);
              av.rpgBones.headBone?.rotation.set(-0.18, Math.sin(frame.elapsed * 0.7 + uid) * 0.12, 0);
              // Forward sitting leg bend uses X-axis (-1.2 rad), NOT sideways Z-axis!
              av.rpgBones.legLeftBone?.rotation.set(-1.18 - sp.pitch * 0.55, 0, 0);
              av.rpgBones.legRightBone?.rotation.set(-1.18 - sp.pitch * 0.55, 0, 0);
              av.rpgBones.armLeftBone?.rotation.set(0.2, -0.35, -0.35);
              if (!avatarProps.hasActiveHeldProp(uid)) {
                av.rpgBones.armRightBone?.rotation.set(0.2, 0.35, 0.35);
              }
            }
          } else {
            av.rootGroup.position.set(def.x, def.y, def.z);
            av.targetPos?.set(def.x, def.y, def.z);
            av.rootGroup.rotation.y = def.facingY;
            if (av.bounceGroup) {
              av.bounceGroup.position.set(0, def.group === 'grape_table' ? -0.18 : -0.1, 0);
              av.bounceGroup.rotation.set(0, 0, 0);
            }
            if (!av.isChibiAnimalGlb && av.rpgBones) {
              av.rpgBones.torsoBone?.rotation.set(def.lounge ? -0.22 : -0.06, 0, 0);
              av.rpgBones.headBone?.rotation.set(
                def.group === 'grape_table' ? 0.18 : -0.22,
                Math.sin(frame.elapsed * 0.8 + uid) * 0.1,
                0
              );
              av.rpgBones.legLeftBone?.rotation.set(-1.28, 0, 0);
              av.rpgBones.legRightBone?.rotation.set(-1.28, 0, 0);
              av.rpgBones.armLeftBone?.rotation.set(0.15, -0.4, -0.45);
              if (!avatarProps.hasActiveHeldProp(uid)) {
                av.rpgBones.armRightBone?.rotation.set(0.15, 0.4, 0.45);
              }
            }
          }
        }

        avatarProps.update(frame.elapsed, frame.nowWallMs, frame.avatars, seatedIdsSet);
      }

      // Project floating 3D landmark signs
      const minY = frame.minVisibleY ?? 48;
      for (const t of landmarkTags) {
        _proj.copy(t.pos).project(frame.camera);
        if (_proj.z >= 1 || _proj.z < -1) {
          t.el.style.display = 'none';
          continue;
        }
        const sx = (_proj.x * 0.5 + 0.5) * frame.viewportWidth;
        const sy = (-_proj.y * 0.5 + 0.5) * frame.viewportHeight;
        if (sx < 16 || sx > frame.viewportWidth - 16 || sy < minY || sy > frame.viewportHeight - 40) {
          t.el.style.display = 'none';
          continue;
        }
        t.el.style.display = 'block';
        t.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      }

      // Project dynamic 8 curved-arc 4×2 live screen labels (only active screens, or standby Slot 0)
      const anyLive = activeLiveBySlot.size > 0;
      for (const lt of liveScreenTags) {
        const activeEntry = activeLiveBySlot.get(lt.slot);
        const shouldShowTag = anyLive ? Boolean(activeEntry) : lt.slot === 0;
        if (!shouldShowTag) {
          lt.el.style.display = 'none';
          continue;
        }
        const isSel = Boolean(activeEntry) && lt.slot === effectiveSelectedLiveSlot;
        const prov = activeEntry
          ? detectLiveStreamProvider(activeEntry.videoId, activeEntry.provider)
          : 'youtube';
        const nextText = activeEntry
          ? `${isSel ? '⭐' : prov === 'facebook' ? '📘' : '🔴'} จอ ${lt.slot + 1}${activeEntry.title ? `: ${activeEntry.title.slice(0, 16)}` : prov === 'facebook' ? ' · FB LIVE' : ' · LIVE'}`
          : '📺 ผนังจอไลฟ์โค้งซ้ายเวที (สูงสุด 8 จอ 2 แถว)';
        if (nextText !== lt.lastText) {
          lt.lastText = nextText;
          lt.pillEl.textContent = nextText;
          lt.pillEl.style.borderColor = !activeEntry
            ? 'rgba(56,189,248,0.75)'
            : isSel
              ? 'rgba(250,204,21,0.95)'
              : prov === 'facebook'
                ? 'rgba(59,130,246,0.85)'
                : 'rgba(239,68,68,0.75)';
        }
        _proj.copy(lt.pos).project(frame.camera);
        if (_proj.z >= 1 || _proj.z < -1) {
          lt.el.style.display = 'none';
          continue;
        }
        const sx = (_proj.x * 0.5 + 0.5) * frame.viewportWidth;
        const sy = (-_proj.y * 0.5 + 0.5) * frame.viewportHeight;
        if (sx < 16 || sx > frame.viewportWidth - 16 || sy < minY || sy > frame.viewportHeight - 40) {
          lt.el.style.display = 'none';
          continue;
        }
        lt.el.style.display = 'block';
        lt.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      }

      // Compute discrete proximity & UI snapshot (emit only on change!)
      let nearZone: NewYearSceneUiSnapshot['nearZone'] = '';
      let nearLiveSlot: number | null = null;
      if (frame.localPlayerPos) {
        const px = frame.localPlayerPos.x;
        const pz = frame.localPlayerPos.z;
        const dist = (x: number, z: number) => Math.hypot(px - x, pz - z);

        // Closest visible live screen along the 4×2 curved left arc (prefer selected slot on same-column tie)
        let bestLiveDist = 6.8;
        for (const slotDef of CLOUD_LIVE_SCREEN_SLOTS) {
          const visibleSlot = anyLive ? activeLiveBySlot.has(slotDef.slot) : slotDef.slot === 0;
          if (!visibleSlot) continue;
          const d = dist(slotDef.x, slotDef.z);
          const isCloser = d < bestLiveDist - 0.05;
          const isSameColSelected =
            Math.abs(d - bestLiveDist) <= 0.05 && slotDef.slot === effectiveSelectedLiveSlot;
          if (isCloser || isSameColSelected) {
            bestLiveDist = d;
            nearLiveSlot = slotDef.slot;
          }
        }

        if (dist(CLOUD_SWING_POS.x, CLOUD_SWING_POS.z) < 6.4) {
          nearZone = 'swing';
        } else if (dist(CLOUD_BAR_POS.x, CLOUD_BAR_POS.z) < 4.8) {
          nearZone = 'drink_bar';
        } else if (
          dist(CLOUD_GRAPE_TABLE_POS.x, CLOUD_GRAPE_TABLE_POS.z) < 5.2 ||
          dist(CLOUD_SUPERSTITION_POS.x, CLOUD_SUPERSTITION_POS.z) < 5.6
        ) {
          nearZone = 'superstitions';
        } else if (dist(CLOUD_FIRECRACKER_POS.x, CLOUD_FIRECRACKER_POS.z) < 6.2) {
          nearZone = 'firecrackers';
        } else if (dist(CLOUD_WISH_BOX_POS.x, CLOUD_WISH_BOX_POS.z) < 4.5) {
          nearZone = 'wish_box';
        } else if (nearLiveSlot !== null) {
          nearZone = 'live_screen';
        } else if (dist(CLOUD_DANCE_PLAZA_POS.x, CLOUD_DANCE_PLAZA_POS.z) < 7.5) {
          nearZone = 'concert_stage';
        } else {
          for (const mat of CLOUD_PICNIC_MATS) {
            if (dist(mat.x, mat.z) < 4.2) {
              nearZone = mat.id;
              break;
            }
          }
        }
      }

      const mySeatId = localUserId ? (seatAssignments.get(localUserId) ?? '') : '';
      const mySeatGroup = mySeatId ? (getCloudSeatById(mySeatId)?.group ?? '') : '';
      const myVisual = localUserId ? avatarProps.getState(localUserId) : undefined;
      const myProp = myVisual?.heldProp ?? '';
      const myAura = myVisual?.auraId ?? '';
      const myTipsy = myVisual?.tipsyLevel ?? 0;

      let swingOccupiedCount = 0;
      for (const s of seatAssignments.values()) {
        if (s.startsWith('swing_')) swingOccupiedCount++;
      }

      // Detect nearby peer to "🍻 ชนแก้ว!" with when holding a drink
      let canCheersWithName = '';
      let canCheersWithUserId: number | null = null;
      if (isValidCloudDrinkId(myProp) && frame.localPlayerPos && frame.avatars && localUserId) {
        let bestD = 4.6;
        for (const [uid, av] of frame.avatars.entries()) {
          if (uid === localUserId) continue;
          const d = Math.hypot(
            av.rootGroup.position.x - frame.localPlayerPos.x,
            av.rootGroup.position.z - frame.localPlayerPos.z
          );
          if (d < bestD) {
            bestD = d;
            canCheersWithName = av.name;
            canCheersWithUserId = uid;
          }
        }
      }

      const nextUi: NewYearSceneUiSnapshot = {
        nearZone,
        seatedId: mySeatId,
        seatedGroup: mySeatGroup,
        swingOccupiedCount,
        heldProp: myProp,
        activeAura: myAura,
        tipsyLevel: myTipsy,
        canCheersWithName,
        canCheersWithUserId,
        showPhase: showState.phase,
        isFireworksActive: showState.isFireworksActive,
        nearLiveSlot,
        lastTappedLiveSlot,
        liveScreenTapAction,
        liveScreenTapNonce,
      };
      const uiSig = JSON.stringify(nextUi);
      if (uiSig !== lastUiSig) {
        lastUiSig = uiSig;
        onUiStateChange?.(nextUi as unknown as Record<string, unknown>);
      }
    },
    dispose() {
      for (const t of landmarkTags) {
        t.el.remove();
      }
      landmarkTags.length = 0;
      for (const lt of liveScreenTags) {
        lt.el.remove();
      }
      liveScreenTags.length = 0;
      avatarProps.dispose();
      firecrackers.dispose();
      fireworks.dispose();
      platform.dispose();
      scene.remove(group);
      disposeObject3D(group);
    },
  };
}
