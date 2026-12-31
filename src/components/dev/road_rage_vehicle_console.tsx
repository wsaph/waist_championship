'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ROAD_RAGE_PINNED_SPEECH_MS,
  ROAD_RAGE_QUICK_INSULT_PRESETS,
  ROAD_RAGE_VEHICLE_CATALOG,
  computeRoadRageChatDurationSec,
  getRoadRageVehicleMeta,
  isRoadRageSpeechPinned,
  type RoadRageCounterKind,
  type RoadRageDriveStyle,
  type RoadRageForcedAction,
  type RoadRageTargetMode,
  type RoadRageVehicleModelId,
  type RoadRageVehiclePuppetState,
} from '@/lib/road_rage_vehicle';
import { isOnlinePeerActive, type OnlinePeerInfo } from '@/network/online_presence';
import type { DevConsoleParticipant } from '@/src/components/dev/normal_island_console';

export type VehicleSpeechDurationPreset = 'auto' | '8' | '15' | 'pin';

export interface VehicleChatMessage {
  id: string;
  sender: 'driver' | 'passenger' | 'counter' | 'system';
  actorName?: string;
  counterKind?: RoadRageCounterKind;
  text: string;
  at: string;
  createdAtMs: number;
  expiresAtMs?: number;
  speechId?: number;
  pinned?: boolean;
  status?: 'sending' | 'sent' | 'error';
  ackStatus?: 'island' | 'owner';
  tts?: boolean;
}

export interface RoadRageVehiclePatch {
  speechText?: string;
  clearSpeech?: boolean;
  durationSec?: number;
  pinSpeech?: boolean;
  speakAloud?: boolean;
  forcedAction?: RoadRageForcedAction;
  vehicleModel?: RoadRageVehicleModelId;
  driverName?: string;
  targetMode?: RoadRageTargetMode;
  targetUserId?: number | null;
  driveStyle?: RoadRageDriveStyle;
  scheduleOverride?: 'force_on' | 'force_off';
}

export interface RoadRageVehicleConsoleProps {
  vehicleState: RoadRageVehiclePuppetState;
  isVehicleLive: boolean;
  busyAction: boolean;
  resolvedTarget: DevConsoleParticipant | null;
  participants: DevConsoleParticipant[];
  onlinePeers: Record<number, OnlinePeerInfo>;
  nowTick: number;
  messages: VehicleChatMessage[];
  passengerLiveText: string;
  onSendCommand: (
    patch: RoadRageVehiclePatch,
    options?: { systemLabel?: string; optimisticId?: string; silentBusy?: boolean }
  ) => Promise<boolean>;
  onSendSpeechText: (
    text: string,
    ttsEnabled: boolean,
    preset: VehicleSpeechDurationPreset
  ) => Promise<boolean>;
}

const DURATION_PRESETS: ReadonlyArray<{
  id: VehicleSpeechDurationPreset;
  label: string;
  shortLabel: string;
}> = [
  { id: 'auto', label: 'อัตโนมัติ (3.5–5.5 วิ)', shortLabel: 'Auto 4-5 วิ' },
  { id: '8', label: 'ค้าง 8 วิ', shortLabel: '8 วิ' },
  { id: '15', label: 'ค้าง 15 วิ', shortLabel: '15 วิ' },
  { id: 'pin', label: 'ค้างไว้จนกว่าจะส่งใหม่หรือกดดับ', shortLabel: '📌 ค้างไว้' },
];

const QUICK_RAGE_ACTIONS: ReadonlyArray<{
  act: RoadRageForcedAction;
  emoji: string;
  label: string;
  pillText: string;
}> = [
  { act: 'lean_rage', emoji: '🪟', label: 'โผล่ด่า', pillText: '🪟 สั่งเฮียโผล่หน้าออกนอกรถด่ากราด!' },
  { act: 'smoke_blast', emoji: '💨', label: 'พ่นควัน', pillText: '💨 เบิ้ลท่อพ่นควันดำท่วมเกาะ!' },
  { act: 'donut_drift', emoji: '🏎️', label: 'ดริฟต์', pillText: '🏎️ ดริฟต์วนรอบเป้าหมายควันคลุ้ง!' },
];

const VEHICLE_PRANK_ACTIONS: ReadonlyArray<{
  act: RoadRageForcedAction;
  emoji: string;
  label: string;
  sub: string;
  pillText: string;
}> = [
  {
    act: 'horn_highbeam',
    emoji: '📯',
    label: 'แตรสามช่า + ไฟสูง',
    sub: 'บีบแตรสามช่าลั่น + กระพริบไฟสูง 3D',
    pillText: '📯 สั่งบีบแตรสามช่า + สาดไฟสูงรัวๆ!',
  },
  {
    act: 'tailgate_chase',
    emoji: '🚨',
    label: 'จี้ตูดไล่บี้',
    sub: 'ขับตามติดท้ายคนใกล้สุด บีบแตรไล่ไม่หยุด',
    pillText: '🚨 เปิดโหมดขับจี้ตูดไล่บี้!',
  },
  {
    act: 'high_beam_flash',
    emoji: '🔦',
    label: 'สาดไฟสูงแสบตา (จอ)',
    sub: 'ยิงไฟสูงซีนอนแสบตาใส่จอเป้าหมาย 5 วิ',
    pillText: '🔦 สาดไฟสูงซีนอนบังจอเป้าหมาย!',
  },
  {
    act: 'black_smoke_screen',
    emoji: '🖤',
    label: 'ควันดำบังจอ (จอ)',
    sub: 'พ่นควันดำเต็มจอเป้าหมาย ต้องกดปัด 3 ที',
    pillText: '🖤 พ่นควันดำบังหน้าจอเป้าหมาย!',
  },
  {
    act: 'hijack_cam',
    emoji: '📸',
    label: 'แย่งกล้องดูหน้าด่า (จอ)',
    sub: 'ดึงกล้องเป้าหมายมาซูมหน้าเฮีย 4.5 วิ',
    pillText: '📸 แย่งกล้องเป้าหมายมาซูมหน้าเฮียซิ่ง!',
  },
];

const DRIVE_STYLES: ReadonlyArray<{
  id: RoadRageDriveStyle;
  emoji: string;
  label: string;
}> = [
  { id: 'patrol', emoji: '🛣️', label: 'ตระเวนอิสระ' },
  { id: 'tailgate', emoji: '🚨', label: 'ไล่จี้ตูด' },
  { id: 'park_ambush', emoji: '🅿️', label: 'จอดดักรอ' },
];

export function RoadRageVehicleConsole({
  vehicleState,
  isVehicleLive,
  busyAction,
  resolvedTarget,
  participants,
  onlinePeers,
  nowTick,
  messages,
  passengerLiveText,
  onSendCommand,
  onSendSpeechText,
}: RoadRageVehicleConsoleProps) {
  const [speechInput, setSpeechInput] = useState('');
  const [durationPreset, setDurationPreset] = useState<VehicleSpeechDurationPreset>('auto');
  const [speakAloud, setSpeakAloud] = useState(false);
  const [prankMenuOpen, setPrankMenuOpen] = useState(false);
  const [garageExpanded, setGarageExpanded] = useState(true);
  const [driverNameDraft, setDriverNameDraft] = useState(vehicleState.driverName);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDriverNameDraft(vehicleState.driverName);
  }, [vehicleState.driverName]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, passengerLiveText]);

  const activeVehicleMeta = useMemo(
    () => getRoadRageVehicleMeta(vehicleState.vehicleModel),
    [vehicleState.vehicleModel]
  );

  const latestDriverMsgId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].sender === 'driver' && messages[i].status !== 'error') {
        return messages[i].id;
      }
    }
    return null;
  }, [messages]);

  const targetSelectValue =
    vehicleState.targetMode === 'user' && vehicleState.targetUserId
      ? `user:${vehicleState.targetUserId}`
      : vehicleState.targetMode;

  const handleTargetChange = (val: string) => {
    if (val === 'auto') {
      void onSendCommand(
        { targetMode: 'auto', targetUserId: null },
        { systemLabel: '🎯 เป้าหมายรถ: อัตโนมัติ (แยกจากแมวสามสี)' }
      );
    } else if (val === 'rank1') {
      void onSendCommand(
        { targetMode: 'rank1', targetUserId: null },
        { systemLabel: '👑 เป้าหมายรถ: แชมป์อันดับ #1' }
      );
    } else if (val === 'roam') {
      void onSendCommand(
        { targetMode: 'roam', targetUserId: null },
        { systemLabel: '🛣️ โหมดวิ่งเดี่ยว: เฮียขับป่วนเองไม่รับผู้โดยสาร' }
      );
    } else if (val.startsWith('user:')) {
      const uid = Number(val.slice(5));
      if (uid > 0) {
        const pl = participants.find((p) => p.id === uid);
        void onSendCommand(
          { targetMode: 'user', targetUserId: uid },
          { systemLabel: `🚗 จับ ${pl?.name || uid} ขึ้นรถเฮียซิ่งแล้ว!` }
        );
      }
    }
  };

  const handleSpeakSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = speechInput.trim();
    if (!text) return;
    setSpeechInput('');
    inputRef.current?.focus();
    await onSendSpeechText(text, speakAloud, durationPreset);
  };

  const handleSaveDriverName = () => {
    const trimmed = driverNameDraft.trim().slice(0, 32);
    if (!trimmed || trimmed === vehicleState.driverName) return;
    void onSendCommand(
      { driverName: trimmed },
      { systemLabel: `🪪 เปลี่ยนชื่อคนขับเป็น "${trimmed}"` }
    );
  };

  const isVanishedNow =
    vehicleState.forcedAction === 'nitro_vanish' && vehicleState.forcedActionUntil > nowTick;
  const isAnyPrankActive = VEHICLE_PRANK_ACTIONS.some(
    (p) => vehicleState.forcedAction === p.act && vehicleState.forcedActionUntil > nowTick
  );

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Compact Collapsible Garage, Target & Drive Mode Panel */}
      <div className="shrink-0 border-b border-slate-800 bg-slate-900/75 px-3 py-2 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-black text-orange-300 min-w-0">
            <span>{activeVehicleMeta.emoji}</span>
            <span className="truncate">{activeVehicleMeta.label}</span>
            <span className="text-[10.5px] font-bold text-slate-400 truncate">
              · {vehicleState.targetMode === 'roam' ? 'วิ่งเดี่ยว' : `รับ ${resolvedTarget?.name || 'อัตโนมัติ'}`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setGarageExpanded((v) => !v)}
            className="rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-0.5 text-[10.5px] font-bold text-slate-300 cursor-pointer shrink-0"
          >
            {garageExpanded ? 'ซ่อนอู่รถ ▲' : 'เปิดอู่รถ ▼'}
          </button>
        </div>

        {garageExpanded && (
          <div className="space-y-2 pt-0.5">
            {/* 5 Switchable Vehicles */}
            <div className="grid grid-cols-5 gap-1">
              {ROAD_RAGE_VEHICLE_CATALOG.map((car) => {
                const selected = vehicleState.vehicleModel === car.id;
                return (
                  <button
                    key={car.id}
                    type="button"
                    disabled={busyAction}
                    title={`${car.label} — ${car.tagline}`}
                    onClick={() =>
                      void onSendCommand(
                        { vehicleModel: car.id },
                        { systemLabel: `${car.emoji} เปลี่ยนรถเป็น ${car.label}!` }
                      )
                    }
                    className={`rounded-xl border px-1 py-1.5 text-center cursor-pointer transition-all active:scale-95 disabled:opacity-50 ${
                      selected
                        ? 'bg-orange-500/25 border-orange-400 text-orange-100 shadow-sm'
                        : 'bg-slate-950/90 hover:bg-slate-800 border-slate-800 text-slate-300'
                    }`}
                  >
                    <div className="text-base leading-none">{car.emoji}</div>
                    <div className="text-[10px] font-bold truncate mt-1">{car.shortLabel}</div>
                  </button>
                );
              })}
            </div>

            {/* Target Rider + Drive Style + Driver Name */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <select
                value={targetSelectValue}
                disabled={busyAction}
                aria-label="เลือกเป้าหมายที่รถซิ่งไปเกาะติด"
                onChange={(e) => handleTargetChange(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-[11.5px] text-white outline-none focus:border-orange-400"
              >
                <option value="auto">🎯 อัตโนมัติ (แยกคนจากแมวสามสี)</option>
                <option value="rank1">👑 เกาะแชมป์อันดับ #1</option>
                <option value="roam">🛣️ วิ่งเดี่ยวไม่รับผู้โดยสาร</option>
                {participants.map((p, idx) => {
                  const isOnline = isOnlinePeerActive(onlinePeers[p.id], nowTick);
                  return (
                    <option key={p.id} value={`user:${p.id}`}>
                      {isOnline ? '🟢 ' : ''}👤 #{idx + 1} {p.emoji || '🐾'} {p.name}
                      {isOnline ? ' (ออนไลน์)' : ''}
                    </option>
                  );
                })}
              </select>

              <div className="grid grid-cols-3 gap-1">
                {DRIVE_STYLES.map((st) => {
                  const selected = vehicleState.driveStyle === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      disabled={busyAction}
                      onClick={() =>
                        void onSendCommand(
                          { driveStyle: st.id },
                          { systemLabel: `${st.emoji} เปลี่ยนสไตล์ขับ: ${st.label}` }
                        )
                      }
                      className={`rounded-xl border px-1.5 py-1.5 text-[10.5px] font-bold cursor-pointer transition-colors disabled:opacity-50 ${
                        selected
                          ? 'bg-red-500/25 border-red-400 text-red-100'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {st.emoji} {st.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Editable Driver Name */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-400 shrink-0">🪪 ชื่อคนขับ:</span>
              <input
                type="text"
                maxLength={32}
                value={driverNameDraft}
                onChange={(e) => setDriverNameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSaveDriverName();
                  }
                }}
                className="flex-1 min-w-0 rounded-lg bg-slate-950 border border-slate-700 focus:border-orange-400 px-2.5 py-1 text-xs text-white outline-none"
              />
              <button
                type="button"
                disabled={
                  busyAction ||
                  !driverNameDraft.trim() ||
                  driverNameDraft.trim() === vehicleState.driverName
                }
                onClick={handleSaveDriverName}
                className="rounded-lg bg-orange-500/25 hover:bg-orange-500/35 border border-orange-400/60 px-2.5 py-1 text-[11px] font-black text-orange-200 cursor-pointer disabled:opacity-35 shrink-0"
              >
                บันทึก
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Scrollable 2-Way Road-Rage Chat & Live Counter-Taunt Feed */}
      <section className="flex-1 overflow-y-auto px-3.5 py-3.5 space-y-2.5">
        {messages.length === 0 && !passengerLiveText && (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 text-slate-400 gap-2">
            <div className="text-4xl">🚗🤬</div>
            <div className="text-sm font-bold text-orange-200">
              คุมเสียงและอารมณ์ของ {vehicleState.driverName} ได้สดๆ เลย!
            </div>
            <p className="text-xs text-slate-500 max-w-xs">
              พิมพ์คำด่าให้เฮียโผล่หน้าตะโกนใส่เกาะ หรือรออ่านเวลาคนบนเกาะกดด่าสวนกลับ / กวนตีน / ฟ้องพี่รปภ. แบบเรียลไทม์
            </p>
            {!isVehicleLive && (
              <span className="rounded-full bg-rose-500/20 border border-rose-400/50 px-3 py-1 text-[11px] font-bold text-rose-200">
                ⛔ ตอนนี้รถซิ่งปิดอยู่ กดปุ่มเปิดด้านบนขวาได้เลย
              </span>
            )}
          </div>
        )}

        {messages.map((msg) => {
          if (msg.sender === 'system') {
            return (
              <div key={msg.id} className="flex justify-center">
                <span className="rounded-full bg-slate-900 border border-slate-800 px-3 py-1 text-[11px] text-slate-400">
                  {msg.text} · {msg.at}
                </span>
              </div>
            );
          }

          if (msg.sender === 'counter') {
            const badgeTone =
              msg.counterKind === 'call_guard'
                ? 'border-sky-400/60 bg-sky-950/80 text-sky-100'
                : msg.counterKind === 'mock'
                  ? 'border-amber-400/60 bg-amber-950/80 text-amber-100'
                  : 'border-red-400/60 bg-red-950/80 text-red-100';
            const badgeIcon =
              msg.counterKind === 'call_guard'
                ? '🚨 ฟ้องพี่รปภ.!'
                : msg.counterKind === 'mock'
                  ? '🤪 กวนตีนใส่'
                  : '🤬 ด่าสวนกลับ!';
            return (
              <div key={msg.id} className="flex items-end gap-2 max-w-[88%]">
                <div className="w-7 h-7 rounded-full bg-red-900/70 border border-red-400/70 flex items-center justify-center text-xs shrink-0">
                  ⚡
                </div>
                <div className="space-y-0.5">
                  <div className={`rounded-2xl rounded-bl-sm border px-3.5 py-2 text-sm break-words ${badgeTone}`}>
                    <div className="text-[10px] font-black uppercase tracking-wide opacity-80 mb-0.5">
                      {badgeIcon} · {msg.actorName || 'ผู้เล่นบนเกาะ'}
                    </div>
                    <div>{msg.text}</div>
                  </div>
                  <div className="text-[10px] text-slate-500 pl-1">
                    โต้กลับบนเกาะ · {msg.at}
                  </div>
                </div>
              </div>
            );
          }

          if (msg.sender === 'passenger') {
            return (
              <div key={msg.id} className="flex items-end gap-2 max-w-[85%]">
                <div className="w-7 h-7 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-xs shrink-0">
                  {resolvedTarget?.emoji || '🧑'}
                </div>
                <div className="space-y-0.5">
                  <div className="rounded-2xl rounded-bl-sm bg-slate-800 border border-slate-700/80 px-3.5 py-2 text-sm text-slate-100 break-words">
                    {msg.text}
                  </div>
                  <div className="text-[10px] text-slate-500 pl-1">
                    {resolvedTarget?.name || 'ผู้โดยสาร'} · {msg.at}
                  </div>
                </div>
              </div>
            );
          }

          const isLatestDriverMsg = msg.id === latestDriverMsgId;
          const isClearedByState =
            msg.status === 'sent' &&
            (!vehicleState.speechText || vehicleState.speechExpiresAt === 0);
          const matchesServerSpeech =
            msg.status === 'sending' ||
            !msg.speechId ||
            vehicleState.speechId === msg.speechId;
          const isPinnedMsg =
            Boolean(msg.pinned) ||
            (msg.expiresAtMs
              ? isRoadRageSpeechPinned(
                  { speechText: msg.text, speechExpiresAt: msg.expiresAtMs },
                  nowTick
                )
              : false);
          const remainSec =
            msg.expiresAtMs && msg.expiresAtMs > nowTick
              ? Math.ceil((msg.expiresAtMs - nowTick) / 1000)
              : 0;
          const isActiveOnIsland =
            isLatestDriverMsg &&
            matchesServerSpeech &&
            !isClearedByState &&
            msg.status !== 'error' &&
            (isPinnedMsg || remainSec > 0);

          return (
            <div key={msg.id} className="flex justify-end">
              <div className="max-w-[88%] flex flex-col items-end space-y-1">
                <div
                  className={`rounded-2xl rounded-br-sm px-3.5 py-2 text-sm break-words shadow-sm ${
                    msg.status === 'error'
                      ? 'bg-rose-900/70 border border-rose-500/60 text-rose-100'
                      : 'bg-gradient-to-br from-orange-500 to-red-600 text-white font-bold'
                  }`}
                >
                  {msg.text}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5 text-[10.5px] text-slate-500 pr-1">
                  {msg.tts && <span title="อ่านออกเสียง TTS">🔊</span>}
                  {msg.status === 'sending' && (
                    <span className="text-amber-300 font-bold">⏳ กำลังส่ง...</span>
                  )}
                  {msg.status === 'error' && (
                    <span className="text-rose-400 font-bold">❌ ส่งไม่สำเร็จ</span>
                  )}

                  {msg.status !== 'sending' && msg.status !== 'error' && (
                    isActiveOnIsland ? (
                      <>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/40 px-2 py-0.5 text-emerald-300 font-bold">
                          <span>🟢</span>
                          <span>{isPinnedMsg ? 'ค้างแสดงอยู่' : `กำลังโชว์ ${remainSec} วิ`}</span>
                        </span>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() =>
                            void onSendCommand(
                              { clearSpeech: true },
                              { systemLabel: '🧹 ดับฟองคำด่าบนรถแล้ว' }
                            )
                          }
                          className="inline-flex items-center gap-0.5 rounded-full bg-slate-800 hover:bg-rose-500/25 border border-slate-700 hover:border-rose-400/60 px-2 py-0.5 text-slate-300 hover:text-rose-200 font-bold cursor-pointer transition-colors disabled:opacity-50"
                        >
                          🧹 ดับเลย
                        </button>
                      </>
                    ) : (
                      <span className="text-slate-400 font-semibold">⚫ ดับแล้ว</span>
                    )
                  )}

                  {msg.ackStatus === 'owner' ? (
                    <span className="text-emerald-400 font-bold">· ✓✓ เป้าหมายเห็นแล้ว</span>
                  ) : msg.ackStatus === 'island' ? (
                    <span className="text-cyan-400 font-semibold">· ✓ ขึ้นจอแล้ว</span>
                  ) : null}

                  <span>{msg.at}</span>
                </div>
              </div>
            </div>
          );
        })}

        {passengerLiveText && (
          <div className="flex items-end gap-2 max-w-[85%] opacity-85">
            <div className="w-7 h-7 rounded-full bg-slate-800 border border-orange-400/50 flex items-center justify-center text-xs shrink-0">
              {resolvedTarget?.emoji || '🧑'}
            </div>
            <div className="space-y-0.5">
              <div className="rounded-2xl rounded-bl-sm bg-slate-800/80 border border-dashed border-orange-400/50 px-3.5 py-2 text-sm text-slate-200 break-words">
                {passengerLiveText}
              </div>
              <div className="text-[10px] text-orange-300/80 pl-1">ผู้โดยสารกำลังพิมพ์บนเกาะ...</div>
            </div>
          </div>
        )}

        <div ref={chatEndRef} />
      </section>

      {/* Quick Action Strip (5 Pills + Collapsible 😈 ป่วน Popover) */}
      <div className="relative shrink-0 px-2.5 pt-2 pb-1.5 border-t border-slate-800/80 bg-slate-900/60">
        {prankMenuOpen && (
          <div className="mb-2 rounded-2xl border border-orange-400/50 bg-slate-900/95 p-2.5 shadow-2xl space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-black text-orange-300">
                😈 เลือกท่าป่วนสายซิ่ง & แกล้งจอเป้าหมาย
              </span>
              <button
                type="button"
                onClick={() => setPrankMenuOpen(false)}
                className="text-xs font-bold text-slate-400 hover:text-white cursor-pointer px-1.5"
                aria-label="ปิดเมนูป่วนรถ"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {VEHICLE_PRANK_ACTIONS.map((prank) => {
                const isActive =
                  vehicleState.forcedAction === prank.act &&
                  vehicleState.forcedActionUntil > nowTick;
                return (
                  <button
                    key={prank.act}
                    type="button"
                    disabled={busyAction}
                    onClick={() => {
                      setPrankMenuOpen(false);
                      void onSendCommand(
                        { forcedAction: prank.act },
                        { systemLabel: prank.pillText }
                      );
                    }}
                    className={`rounded-xl border px-2.5 py-2 text-left cursor-pointer transition-all active:scale-[0.98] disabled:opacity-50 ${
                      isActive
                        ? 'bg-orange-500/25 border-orange-400 text-orange-100'
                        : 'bg-slate-950/90 hover:bg-slate-800 border-slate-800 hover:border-orange-400/50 text-slate-100'
                    }`}
                  >
                    <div className="text-xs font-black flex items-center gap-1">
                      <span>{prank.emoji}</span>
                      <span className="truncate">{prank.label}</span>
                    </div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">{prank.sub}</div>
                  </button>
                );
              })}
            </div>

            {/* Quick Spicy Preset Insults */}
            <div className="space-y-1 pt-1 border-t border-slate-800">
              <div className="text-[10px] font-bold text-slate-400 px-1">
                🔥 กดด่าด่วน (ส่งทันที):
              </div>
              <div className="flex flex-wrap gap-1">
                {ROAD_RAGE_QUICK_INSULT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setPrankMenuOpen(false);
                      void onSendSpeechText(preset, speakAloud, durationPreset);
                    }}
                    className="rounded-full bg-slate-950 hover:bg-red-500/20 border border-slate-700 hover:border-red-400/60 px-2.5 py-1 text-[10.5px] text-amber-100 cursor-pointer truncate max-w-full"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-5 gap-1">
          {QUICK_RAGE_ACTIONS.map((btn) => {
            const isActive =
              vehicleState.forcedAction === btn.act && vehicleState.forcedActionUntil > nowTick;
            return (
              <button
                key={btn.act}
                type="button"
                disabled={busyAction}
                onClick={() =>
                  void onSendCommand({ forcedAction: btn.act }, { systemLabel: btn.pillText })
                }
                className={`rounded-full active:scale-95 border px-1.5 py-1.5 text-[11px] font-bold flex items-center justify-center gap-0.5 cursor-pointer transition-all disabled:opacity-50 ${
                  isActive
                    ? 'bg-orange-500/25 border-orange-400 text-orange-200'
                    : 'bg-slate-800/90 hover:bg-slate-700 border-slate-700/80 text-slate-100'
                }`}
              >
                <span>{btn.emoji}</span>
                <span className="truncate">{btn.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            disabled={busyAction}
            onClick={() =>
              void onSendCommand(
                { forcedAction: isVanishedNow ? 'return' : 'nitro_vanish' },
                {
                  systemLabel: isVanishedNow
                    ? '🚗 เรียกเฮียซิ่งวาร์ปกลับมาบนเกาะ!'
                    : '🚀 เปิดไนตรัสซิ่งหนีหาย (ทิ้งป้ายด่าไว้)!',
                }
              )
            }
            className={`rounded-full active:scale-95 border px-1.5 py-1.5 text-[11px] font-bold flex items-center justify-center gap-0.5 cursor-pointer transition-all disabled:opacity-50 ${
              isVanishedNow
                ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                : 'bg-slate-800/90 hover:bg-slate-700 border-slate-700/80 text-slate-100'
            }`}
          >
            <span>{isVanishedNow ? '🚗' : '🚀'}</span>
            <span className="truncate">{isVanishedNow ? 'กลับมา' : 'ซิ่งหนี'}</span>
          </button>

          <button
            type="button"
            onClick={() => setPrankMenuOpen((v) => !v)}
            className={`rounded-full active:scale-95 border px-1.5 py-1.5 text-[11px] font-bold flex items-center justify-center gap-0.5 cursor-pointer transition-all ${
              prankMenuOpen || isAnyPrankActive
                ? 'bg-red-500/25 border-red-400 text-red-200'
                : 'bg-slate-800/90 hover:bg-slate-700 border-slate-700/80 text-slate-100'
            }`}
          >
            <span>😈</span>
            <span className="truncate">ป่วน</span>
          </button>
        </div>
      </div>

      {/* Speech Duration Selector + Input Bar */}
      <div className="shrink-0 bg-slate-900 border-t border-slate-800 px-3 pt-2 pb-2.5 space-y-2">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[10.5px] font-bold text-slate-400 shrink-0">⏱️ ค้างคำด่า:</span>
          <div className="flex items-center gap-1 overflow-x-auto">
            {DURATION_PRESETS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                title={opt.label}
                onClick={() => setDurationPreset(opt.id)}
                className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold cursor-pointer transition-colors whitespace-nowrap ${
                  durationPreset === opt.id
                    ? 'bg-orange-500/25 border-orange-400 text-orange-200'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.shortLabel}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSpeakSubmit} className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSpeakAloud((v) => !v)}
            title={speakAloud ? 'ปิดเสียงอ่านเฮียซิ่ง (TTS)' : 'เปิดเสียงอ่านเฮียซิ่ง (TTS)'}
            className={`w-9 h-9 rounded-full border flex items-center justify-center text-base shrink-0 cursor-pointer transition-colors ${
              speakAloud
                ? 'bg-orange-500/25 border-orange-400 text-orange-200'
                : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200'
            }`}
          >
            {speakAloud ? '🔊' : '🔇'}
          </button>

          <input
            ref={inputRef}
            type="text"
            maxLength={140}
            value={speechInput}
            onChange={(e) => setSpeechInput(e.target.value)}
            placeholder={`พิมพ์ให้ ${vehicleState.driverName} โผล่หน้าด่า...`}
            className="flex-1 min-w-0 rounded-full bg-slate-950 border border-slate-700 focus:border-orange-400 px-4 py-2 text-sm text-white placeholder:text-slate-500 outline-none"
          />

          <button
            type="submit"
            disabled={!speechInput.trim()}
            aria-label="ส่งคำด่า"
            className="w-9 h-9 rounded-full bg-gradient-to-br from-orange-500 to-red-600 hover:brightness-110 text-white font-black flex items-center justify-center text-sm shrink-0 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-all"
          >
            ➤
          </button>
        </form>
      </div>
    </div>
  );
}

export function computeOptimisticVehicleSpeechDurationMs(
  text: string,
  preset: VehicleSpeechDurationPreset
): number {
  if (preset === 'pin') return ROAD_RAGE_PINNED_SPEECH_MS;
  const explicitSec = preset === '8' ? 8 : preset === '15' ? 15 : undefined;
  return (explicitSec ?? computeRoadRageChatDurationSec(text)) * 1000;
}
