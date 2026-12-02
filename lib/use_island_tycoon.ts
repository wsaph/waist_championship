'use client';

import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import confetti from 'canvas-confetti';
import {
  awaitPendingChannelRemoval,
  getSharedSupabaseClient,
  removeSharedChannel,
  type RealtimeChannel,
} from '@/network/supabase_client';
import type * as THREE from 'three';
import type { TrackMarkerParts } from '@/engine/entities/character_entity';
import {
  getIslandPawnBoardSlotPos,
  type IslandTycoonBoardController,
} from '@/engine/entities/tycoon_board_entity';
import type { TycoonRollSummary } from '@/lib/tycoon_db';
import {
  TYCOON_BOARD_TILES,
  type TycoonPlayerView,
  type TycoonTileState,
} from '@/engine/physics/tycoon_rules';

export interface IslandRoamMarkerRefItem {
  id: number;
  parts: TrackMarkerParts;
  tagEl: HTMLElement;
  pos: THREE.Vector3;
}

interface UseIslandTycoonOptions {
  enabled: boolean;
  currentUserId: number | null;
  currentUserIdRef: MutableRefObject<number | null>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  charMeshesRef: MutableRefObject<any[]>;
  roamMarkersRef: MutableRefObject<IslandRoamMarkerRefItem[]>;
  islandTycoonCtrlRef: MutableRefObject<IslandTycoonBoardController | null>;
  showToast: (emoji: string, title: string, desc: string) => void;
  onDoubleRolled?: (roll: TycoonRollSummary) => void;
}

export function useIslandTycoon({
  enabled,
  currentUserId,
  currentUserIdRef,
  charMeshesRef,
  roamMarkersRef,
  islandTycoonCtrlRef,
  showToast,
  onDoubleRolled,
}: UseIslandTycoonOptions) {
  const [tycoonPlayers, setTycoonPlayers] = useState<TycoonPlayerView[]>([]);
  const [tycoonTiles, setTycoonTiles] = useState<TycoonTileState[]>([]);
  const [tycoonRolling, setTycoonRolling] = useState(false);
  const [tycoonBusy, setTycoonBusy] = useState(false);
  const [tycoonInspectedTile, setTycoonInspectedTile] = useState<number | null>(null);
  const [tycoonAdminUnlocked, setTycoonAdminUnlocked] = useState(false);

  const tycoonPlayersRef = useRef<TycoonPlayerView[]>([]);
  const tycoonTilesRef = useRef<TycoonTileState[]>([]);

  const syncIslandBoardPawnTargets = useCallback(
    (nextTycoonPlayers: TycoonPlayerView[]) => {
      if (!enabled) return;
      const meshes = charMeshesRef.current || [];
      const roamMarkers = roamMarkersRef.current || [];
      if (meshes.length === 0 && roamMarkers.length === 0) return;

      type BoardOccupant =
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        | { kind: 'mesh'; id: number; mesh: any }
        | { kind: 'marker'; id: number; marker: IslandRoamMarkerRefItem };

      const occupantsByTile = new Map<number, BoardOccupant[]>();
      for (const m of meshes) {
        if (m.isSpectator || m.isInFoodStall || m.rootGroup?.userData?.tycoonHopping) continue;
        const tp = nextTycoonPlayers.find((x) => x.userId === m.id);
        const tileIdx = tp ? tp.currentTile : 0;
        const arr = occupantsByTile.get(tileIdx) || [];
        arr.push({ kind: 'mesh', id: m.id, mesh: m });
        occupantsByTile.set(tileIdx, arr);
      }
      for (const rm of roamMarkers) {
        const tp = nextTycoonPlayers.find((x) => x.userId === rm.id);
        const tileIdx = tp ? tp.currentTile : 0;
        const arr = occupantsByTile.get(tileIdx) || [];
        arr.push({ kind: 'marker', id: rm.id, marker: rm });
        occupantsByTile.set(tileIdx, arr);
      }

      for (const [tileIdx, group] of occupantsByTile.entries()) {
        group.sort((a, b) => a.id - b.id);
        const tileDef = TYCOON_BOARD_TILES[tileIdx] || TYCOON_BOARD_TILES[0];
        group.forEach((occ, slotIdx) => {
          const slot = getIslandPawnBoardSlotPos(tileIdx, slotIdx, group.length);
          if (occ.kind === 'mesh') {
            occ.mesh.targetPos.set(slot.x, slot.y, slot.z);
            occ.mesh.rootGroup.rotation.y = slot.facingY;
          } else {
            occ.marker.pos.set(slot.x, slot.y - 0.14, slot.z);
            occ.marker.parts.group.position.copy(occ.marker.pos);
            occ.marker.parts.group.rotation.y = -Math.PI * 0.42;
            const tileSpan = occ.marker.tagEl.querySelector('[data-roam-tile]');
            if (tileSpan) {
              tileSpan.textContent = `#${tileIdx} ${tileDef.shortName}`;
            }
          }
        });
      }
    },
    [charMeshesRef, enabled, roamMarkersRef]
  );

  const applyTycoonSnapshot = useCallback(
    (nextPlayers: TycoonPlayerView[], nextTiles: TycoonTileState[]) => {
      tycoonPlayersRef.current = nextPlayers;
      tycoonTilesRef.current = nextTiles;
      setTycoonPlayers(nextPlayers);
      setTycoonTiles(nextTiles);
      islandTycoonCtrlRef.current?.syncTiles(nextTiles, nextPlayers);
      syncIslandBoardPawnTargets(nextPlayers);
    },
    [islandTycoonCtrlRef, syncIslandBoardPawnTargets]
  );

  const fetchTycoonState = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await fetch('/api/tycoon', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.players) && Array.isArray(data.tiles)) {
        applyTycoonSnapshot(data.players, data.tiles);
      }
    } catch {
      // ignore transient error
    }
  }, [applyTycoonSnapshot, enabled]);

  useEffect(() => {
    if (!enabled) return;

    void fetchTycoonState();

    const bc =
      typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('waist-tycoon-local') : null;
    if (bc) {
      bc.onmessage = () => void fetchTycoonState();
    }

    const sb = getSharedSupabaseClient();
    if (!sb) {
      return () => bc?.close();
    }

    let disposed = false;
    let activeChannel: RealtimeChannel | null = null;
    const topic = 'waist-tycoon-live';

    void awaitPendingChannelRemoval(topic).then(() => {
      if (disposed) return;
      const ch = sb.channel(topic);
      ch.on('broadcast', { event: 'tycoon_roll' }, async ({ payload }) => {
        const roll = payload?.roll as TycoonRollSummary | undefined;
        if (roll && roll.actorId !== currentUserIdRef.current) {
          showToast('🎲', roll.headline, roll.detail);
          const actorMesh = charMeshesRef.current.find((m) => m.id === roll.actorId && !m.isSpectator);
          if (islandTycoonCtrlRef.current) {
            await islandTycoonCtrlRef.current.playRollOnIsland(roll, actorMesh);
          }
        }
        void fetchTycoonState();
      });
      ch.on('broadcast', { event: 'tycoon_sync' }, ({ payload }) => {
        if (payload?.message && payload?.actorId !== currentUserIdRef.current) {
          showToast('🏰', String(payload.message), '');
        }
        void fetchTycoonState();
      });
      ch.subscribe();
      activeChannel = ch;
    });

    return () => {
      disposed = true;
      bc?.close();
      void removeSharedChannel(sb, activeChannel);
    };
  }, [charMeshesRef, currentUserIdRef, enabled, fetchTycoonState, islandTycoonCtrlRef, showToast]);

  const handleIslandTycoonRoll = useCallback(
    async (opts: { chargePower: number; isTestRoll?: boolean; forcedTotal?: number }) => {
      if (!enabled || !currentUserId || currentUserId <= 0 || tycoonRolling || tycoonBusy) return;
      setTycoonRolling(true);
      try {
        const res = await fetch('/api/tycoon', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: opts.isTestRoll ? 'test_roll' : 'roll_dice',
            userId: currentUserId,
            chargePower: opts.chargePower,
            adminPin: opts.isTestRoll ? '9999' : undefined,
            forcedTotal: opts.forcedTotal,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          showToast('⚠️', 'ทอยลูกเต๋าไม่ได้', data.error || '');
          return;
        }
        const roll = data.roll as TycoonRollSummary;
        if (roll.isDouble) {
          onDoubleRolled?.(roll);
        }
        showToast('🎲', roll.headline, roll.detail);
        const myMesh = charMeshesRef.current.find((m) => m.id === currentUserId && !m.isSpectator);
        if (islandTycoonCtrlRef.current) {
          await islandTycoonCtrlRef.current.playRollOnIsland(roll, myMesh);
        }
        if (data.snapshot) {
          applyTycoonSnapshot(data.snapshot.players, data.snapshot.tiles);
        }
        if (roll.isDouble || roll.passedStart) {
          confetti({ particleCount: 55, spread: 70, origin: { y: 0.65 } });
        }
      } catch {
        showToast('⚠️', 'เชื่อมต่อกระดานไม่สำเร็จ', 'กรุณาลองอีกครั้ง');
      } finally {
        setTycoonRolling(false);
      }
    },
    [
      applyTycoonSnapshot,
      charMeshesRef,
      currentUserId,
      enabled,
      islandTycoonCtrlRef,
      onDoubleRolled,
      showToast,
      tycoonBusy,
      tycoonRolling,
    ]
  );

  const handleIslandTycoonAction = useCallback(
    async (body: Record<string, unknown>, celebrate = false) => {
      if (!enabled || !currentUserId || currentUserId <= 0 || tycoonBusy || tycoonRolling) return;
      setTycoonBusy(true);
      try {
        const res = await fetch('/api/tycoon', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: currentUserId, ...body }),
        });
        const data = await res.json();
        if (!res.ok) {
          showToast('⚠️', 'ดำเนินการไม่สำเร็จ', data.error || '');
          return;
        }
        if (data.message) {
          showToast('✨', data.message, '');
        }
        if (data.snapshot) {
          applyTycoonSnapshot(data.snapshot.players, data.snapshot.tiles);
        }
        if (celebrate) {
          confetti({ particleCount: 50, spread: 65, origin: { y: 0.6 } });
        }
      } catch {
        showToast('⚠️', 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้', '');
      } finally {
        setTycoonBusy(false);
      }
    },
    [applyTycoonSnapshot, currentUserId, enabled, showToast, tycoonBusy, tycoonRolling]
  );

  return {
    tycoonPlayers,
    tycoonTiles,
    tycoonPlayersRef,
    tycoonTilesRef,
    tycoonRolling,
    tycoonBusy,
    tycoonInspectedTile,
    setTycoonInspectedTile,
    tycoonAdminUnlocked,
    setTycoonAdminUnlocked,
    fetchTycoonState,
    handleIslandTycoonRoll,
    handleIslandTycoonAction,
  };
}
