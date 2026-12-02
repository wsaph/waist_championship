'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  awaitPendingChannelRemoval,
  getSharedSupabaseClient,
  removeSharedChannel,
  type RealtimeChannel,
} from '@/network/supabase_client';
import { restoreTabSessionFromStorage } from '@/lib/client_session';
import { createTycoonBoardScene, type TycoonSceneController } from '@/engine/entities/tycoon_standalone_scene';
import type {
  TycoonCardId,
  TycoonEventItem,
  TycoonPlayerView,
  TycoonTileState,
} from '@/engine/physics/tycoon_rules';
import type { TycoonRollSummary } from '@/lib/tycoon_db';
import { DiceRoller, TycoonHud } from '@/src/components/hud/tycoon_overlay_hud';

export function TycoonStandalonePage() {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const labelsRef = useRef<HTMLDivElement | null>(null);
  const sceneCtrlRef = useRef<TycoonSceneController | null>(null);

  const [players, setPlayers] = useState<TycoonPlayerView[]>([]);
  const [tiles, setTiles] = useState<TycoonTileState[]>([]);
  const [events, setEvents] = useState<TycoonEventItem[]>([]);
  const [activeUserId, setActiveUserId] = useState<number | null>(null);
  const [inspectedTileIndex, setInspectedTileIndex] = useState<number | null>(null);

  const [rolling, setRolling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bannerToast, setBannerToast] = useState<{ headline: string; detail: string } | null>(null);

  // Admin Test Roll PIN modal state
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [adminPinModalOpen, setAdminPinModalOpen] = useState(false);
  const [adminPinInput, setAdminPinInput] = useState('');
  const [adminPinError, setAdminPinError] = useState('');

  const showToast = useCallback((headline: string, detail = '') => {
    setBannerToast({ headline, detail });
  }, []);

  const applySnapshot = useCallback(
    (
      nextPlayers: TycoonPlayerView[],
      nextTiles: TycoonTileState[],
      nextEvents: TycoonEventItem[],
      preferredUid?: number | null
    ) => {
      setPlayers(nextPlayers);
      setTiles(nextTiles);
      setEvents(nextEvents);
      setActiveUserId((prev) => {
        const candidate = preferredUid ?? prev;
        if (candidate && nextPlayers.some((p) => p.userId === candidate)) return candidate;
        return nextPlayers[0]?.userId ?? null;
      });
    },
    []
  );

  const fetchBoardState = useCallback(
    async (preferredUid?: number | null) => {
      try {
        const res = await fetch('/api/tycoon', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data.players) && Array.isArray(data.tiles)) {
          applySnapshot(data.players, data.tiles, data.events || [], preferredUid);
        }
      } catch {
        // ignore transient network errors
      }
    },
    [applySnapshot]
  );

  // Initial session restore + board fetch
  useEffect(() => {
    const restored = restoreTabSessionFromStorage();
    void fetchBoardState(restored.userId);
  }, [fetchBoardState]);

  // Mount Three.js Isometric 3D Floating Board Scene
  useEffect(() => {
    if (!canvasRef.current || !labelsRef.current) return;
    const ctrl = createTycoonBoardScene({
      canvasContainer: canvasRef.current,
      labelsContainer: labelsRef.current,
      onSelectTile: (idx) => setInspectedTileIndex(idx),
    });
    sceneCtrlRef.current = ctrl;
    return () => {
      sceneCtrlRef.current = null;
      ctrl.dispose();
    };
  }, []);

  // Sync 3D scene whenever players, tiles, or activeUserId update
  useEffect(() => {
    if (!sceneCtrlRef.current || players.length === 0 || tiles.length === 0) return;
    sceneCtrlRef.current.syncWorld(players, tiles, activeUserId);
  }, [players, tiles, activeUserId]);

  // Subscribe to Supabase Realtime (`waist-tycoon-live`) + BroadcastChannel for instant multi-device sync!
  useEffect(() => {
    const bc =
      typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('waist-tycoon-local') : null;
    if (bc) {
      bc.onmessage = () => {
        void fetchBoardState();
      };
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
        if (roll && roll.actorId !== activeUserId && sceneCtrlRef.current) {
          showToast(roll.headline, roll.detail);
          await sceneCtrlRef.current.playRollAnimation(roll);
        }
        void fetchBoardState();
      });
      ch.on('broadcast', { event: 'tycoon_sync' }, ({ payload }) => {
        if (payload?.message && payload?.actorId !== activeUserId) {
          showToast(String(payload.message), '');
        }
        void fetchBoardState();
      });
      ch.subscribe();
      activeChannel = ch;
    });

    return () => {
      disposed = true;
      bc?.close();
      void removeSharedChannel(sb, activeChannel);
    };
  }, [activeUserId, fetchBoardState, showToast]);

  const currentPlayer = useMemo(
    () => players.find((p) => p.userId === activeUserId) || null,
    [players, activeUserId]
  );

  const notifyLocalTabs = () => {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel('waist-tycoon-local');
      bc.postMessage({ at: Date.now() });
      bc.close();
    }
  };

  const executeRoll = async (opts: {
    chargePower: number;
    isTestRoll?: boolean;
    forcedTotal?: number;
  }) => {
    if (!currentPlayer || rolling || busy) return;
    setRolling(true);
    try {
      const res = await fetch('/api/tycoon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: opts.isTestRoll ? 'test_roll' : 'roll_dice',
          userId: currentPlayer.userId,
          chargePower: opts.chargePower,
          adminPin: opts.isTestRoll ? '9999' : undefined,
          forcedTotal: opts.forcedTotal,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('⚠️ ทอยลูกเต๋าไม่ได้', data.error || 'กรุณาลองอีกครั้ง');
        return;
      }

      const roll = data.roll as TycoonRollSummary;
      showToast(roll.headline, roll.detail);

      if (sceneCtrlRef.current) {
        await sceneCtrlRef.current.playRollAnimation(roll);
      }

      applySnapshot(data.snapshot.players, data.snapshot.tiles, data.snapshot.events || []);
      notifyLocalTabs();

      if (roll.isDouble || roll.passedStart) {
        confetti({ particleCount: 55, spread: 70, origin: { y: 0.65 } });
      }
    } catch {
      showToast('⚠️ การเชื่อมต่อขัดข้อง', 'กรุณาลองทอยใหม่อีกครั้ง');
    } finally {
      setRolling(false);
    }
  };

  const runSimpleAction = async (body: Record<string, unknown>, celebrate = false) => {
    if (!currentPlayer || busy || rolling) return;
    setBusy(true);
    try {
      const res = await fetch('/api/tycoon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: currentPlayer.userId, ...body }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('⚠️ ดำเนินการไม่สำเร็จ', data.error || '');
        return;
      }
      if (data.message) {
        showToast(data.message, '');
      }
      if (data.snapshot) {
        applySnapshot(data.snapshot.players, data.snapshot.tiles, data.snapshot.events || []);
      }
      notifyLocalTabs();
      if (celebrate) {
        confetti({ particleCount: 50, spread: 65, origin: { y: 0.6 } });
      }
    } catch {
      showToast('⚠️ เชื่อมต่อเซิร์ฟเวอร์ไม่ได้', '');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-sky-200 touch-none select-none">
      {/* 3D WebGL Canvas */}
      <div ref={canvasRef} className="absolute inset-0 w-full h-full touch-none select-none" />

      {/* Projected 3D Pawn Overhead Name Tags */}
      <div
        ref={labelsRef}
        className="pointer-events-none absolute inset-0 overflow-hidden z-10 select-none"
      />

      {/* Responsive iPad & Mobile HUD */}
      <TycoonHud
        players={players}
        tiles={tiles}
        events={events}
        currentPlayer={currentPlayer}
        inspectedTileIndex={inspectedTileIndex}
        busy={busy || rolling}
        bannerToast={bannerToast}
        onCloseInspectTile={() => setInspectedTileIndex(null)}
        onSelectActiveUser={(uid) => {
          setActiveUserId(uid);
          const p = players.find((x) => x.userId === uid);
          if (p) sceneCtrlRef.current?.focusTile(p.currentTile);
        }}
        onFocusTile={(idx) => sceneCtrlRef.current?.focusTile(idx)}
        onBuyOrUpgrade={() => void runSimpleAction({ action: 'buy_or_upgrade' }, true)}
        onPayBail={() => void runSimpleAction({ action: 'pay_bail' })}
        onPlayMiniGame={(sportKind) => void runSimpleAction({ action: 'play_minigame', sportKind }, true)}
        onSkyWarp={(targetTileIndex) =>
          void runSimpleAction({ action: 'sky_warp', targetTileIndex }, true)
        }
        onUseCard={(cardId: TycoonCardId) => void runSimpleAction({ action: 'use_card', cardId }, true)}
        onRotateLeft={() => sceneCtrlRef.current?.rotateCamera(-Math.PI / 6)}
        onRotateRight={() => sceneCtrlRef.current?.rotateCamera(Math.PI / 6)}
        onZoomIn={() => sceneCtrlRef.current?.zoomCamera(0.84)}
        onZoomOut={() => sceneCtrlRef.current?.zoomCamera(1.18)}
        onResetCamera={() => sceneCtrlRef.current?.resetCamera()}
      />

      {/* Bottom Giant Hold-to-Charge Dice Roller */}
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
        <DiceRoller
          diceQuota={currentPlayer?.diceQuota ?? 0}
          bonusRolls={currentPlayer?.bonusRolls ?? 0}
          claimableDiceNow={currentPlayer?.claimableDiceNow ?? 0}
          dailyClaimedCount={currentPlayer?.dailyClaimedCount ?? 0}
          isBankruptLocked={Boolean(currentPlayer?.isBankruptLocked)}
          rolling={rolling}
          adminUnlocked={adminUnlocked}
          onRoll={(chargePower) => void executeRoll({ chargePower })}
          onClaimStepDice={() => void runSimpleAction({ action: 'claim_step_dice' }, true)}
          onAdminTestRoll={(forcedTotal) =>
            void executeRoll({ chargePower: 0.85, isTestRoll: true, forcedTotal })
          }
          onRequestAdminUnlock={() => {
            setAdminPinInput('');
            setAdminPinError('');
            setAdminPinModalOpen(true);
          }}
        />
      </div>

      {/* Admin Test Roll Unlock Modal */}
      {adminPinModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setAdminPinModalOpen(false)}
        >
          <div
            className="w-full max-w-xs rounded-3xl bg-slate-950 border-2 border-amber-300 p-5 space-y-3 text-amber-50"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-black text-amber-300">
              🧪 เปิดโหมดทดลองทอยเต๋า (Admin)
            </h3>
            <p className="text-xs text-slate-300">
              ใส่รหัส Admin PIN เพื่อเปิดปุ่มทดลองทอยเต๋าเดินรอบกระดานฟรีไม่หักโควตาก้าวเดิน
            </p>
            <input
              type="password"
              inputMode="numeric"
              value={adminPinInput}
              onChange={(e) => setAdminPinInput(e.target.value)}
              placeholder="รหัส Admin PIN"
              className="w-full rounded-xl bg-slate-900 border-2 border-purple-400 px-3 py-2 text-center font-black text-base text-amber-200 outline-none"
            />
            {adminPinError && (
              <p className="text-xs font-bold text-rose-400 text-center">{adminPinError}</p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAdminPinModalOpen(false)}
                className="py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-bold cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => {
                  if (adminPinInput.trim() === '9999') {
                    setAdminUnlocked(true);
                    setAdminPinModalOpen(false);
                    showToast('🧪 เปิดโหมด Admin Test Roll แล้ว!', 'กดปุ่ม Test Roll ทดสอบเดินรอบกระดานได้เลย');
                  } else {
                    setAdminPinError('รหัส Admin PIN ไม่ถูกต้อง');
                  }
                }}
                className="py-2 rounded-xl bg-amber-300 text-slate-950 text-xs font-black cursor-pointer"
              >
                ปลดล็อก
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
