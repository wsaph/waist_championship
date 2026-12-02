'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { TYCOON_FEATURE_ENABLED } from '@/lib/tycoon_config';
import { GoldCoinIcon } from '@/src/components/ui/gold_coin_icon';

export const QUICK_SYNC_STORAGE_KEY = 'waist_quick_sync_key';
const EXISTING_ARENA_USER_ID_KEY = 'waist_user_id';

interface QuickUserStatus {
  syncKey: string;
  seasonId: number;
  syncDate: string;
  todaySyncedSteps: number;
  stepCount: number;
  stepTarget: number;
  user: {
    id: number;
    name: string;
    emoji: string;
    points: number;
    colorHex: string;
  };
}

interface SyncSuccessSummary {
  diff: number;
  todaySyncedSteps: number;
  stepCount: number;
  stepTarget: number;
  progressPct: number;
  earnedPoints: number;
  points: number;
  roast: string;
  alreadySynced: boolean;
}

interface TycoonMiniStatus {
  diceTotal: number;
  claimableDiceNow: number;
}

const THAI_DIGITS = '๐๑๒๓๔๕๖๗๘๙';

function sanitizeDigits(raw: string): string {
  let out = raw;
  for (let i = 0; i < 10; i++) {
    out = out.replaceAll(THAI_DIGITS[i], String(i));
  }
  return out.replace(/[^0-9]/g, '');
}

async function compressScreenshotClient(
  file: File
): Promise<{ dataUrl: string; mimeType: string } | null> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode_failed'));
      el.src = objectUrl;
    });
    const maxDim = 1440;
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (!width || !height) return null;
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return { dataUrl: canvas.toDataURL('image/jpeg', 0.85), mimeType: 'image/jpeg' };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export default function QuickStepsPage() {
  const [initializing, setInitializing] = useState(true);
  const [profile, setProfile] = useState<QuickUserStatus | null>(null);
  const [authTab, setAuthTab] = useState<'name_pin' | 'sync_key'>('name_pin');
  const [loginName, setLoginName] = useState('');
  const [loginPin, setLoginPin] = useState('');
  const [loginKeyInput, setLoginKeyInput] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const [stepInput, setStepInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [lastResult, setLastResult] = useState<SyncSuccessSummary | null>(null);

  const [ocrScanning, setOcrScanning] = useState(false);
  const [ocrPreviewUrl, setOcrPreviewUrl] = useState('');
  const [ocrMeta, setOcrMeta] = useState<{ steps: number; appName: string } | null>(null);

  const [tycoonInfo, setTycoonInfo] = useState<TycoonMiniStatus | null>(null);
  const [claimingDice, setClaimingDice] = useState(false);
  const [diceToast, setDiceToast] = useState('');
  const [copiedQuickUrl, setCopiedQuickUrl] = useState(false);
  const [showPinShortcutGuide, setShowPinShortcutGuide] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stepInputRef = useRef<HTMLInputElement | null>(null);

  const fetchTycoonMini = useCallback(async (uid: number) => {
    if (!TYCOON_FEATURE_ENABLED || !uid || uid <= 0) return;
    try {
      const res = await fetch('/api/tycoon', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (!Array.isArray(data.players)) return;
      const me = data.players.find((p: { userId?: number }) => Number(p.userId) === uid);
      if (me) {
        setTycoonInfo({
          diceTotal: Number(me.diceQuota ?? 0) + Number(me.bonusRolls ?? 0),
          claimableDiceNow: Number(me.claimableDiceNow ?? 0),
        });
      }
    } catch {
      // ignore optional tycoon status error
    }
  }, []);

  const applyProfileFromApi = useCallback(
    (data: Record<string, unknown>, fallbackKey?: string) => {
      const userObj = (data.user || {}) as Record<string, unknown>;
      const resolvedKey = String(data.syncKey || fallbackKey || '').trim();
      const nextProfile: QuickUserStatus = {
        syncKey: resolvedKey,
        seasonId: Number(data.seasonId || 1),
        syncDate: String(data.syncDate || ''),
        todaySyncedSteps: Math.max(0, Number(data.todaySyncedSteps ?? 0)),
        stepCount: Math.max(0, Number(data.stepCount ?? 0)),
        stepTarget: Math.max(1000, Number(data.stepTarget ?? 300000)),
        user: {
          id: Number(userObj.id || 0),
          name: String(userObj.name || 'นักวิ่ง'),
          emoji: String(userObj.emoji || '👟'),
          points: Number(userObj.points ?? 0),
          colorHex: String(userObj.colorHex || '#34d399'),
        },
      };
      setProfile(nextProfile);
      if (resolvedKey.startsWith('wc_')) {
        try {
          localStorage.setItem(QUICK_SYNC_STORAGE_KEY, resolvedKey);
        } catch {
          // ignore storage restrictions
        }
        if (typeof window !== 'undefined' && !window.location.search.includes('key=')) {
          window.history.replaceState(
            {},
            '',
            `/steps?key=${encodeURIComponent(resolvedKey)}`
          );
        }
      }
      if (nextProfile.user.id > 0) {
        void fetchTycoonMini(nextProfile.user.id);
      }
    },
    [fetchTycoonMini]
  );

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      setInitializing(true);
      try {
        const params = new URLSearchParams(window.location.search);
        const urlKey = (params.get('key') || params.get('syncKey') || '').trim();
        const urlSteps = sanitizeDigits(params.get('steps') || '');
        if (urlSteps) {
          setStepInput(urlSteps);
        }

        const storedKey = (() => {
          try {
            return (localStorage.getItem(QUICK_SYNC_STORAGE_KEY) || '').trim();
          } catch {
            return '';
          }
        })();

        const candidateKey = urlKey || storedKey;
        if (candidateKey.startsWith('wc_')) {
          const res = await fetch(
            `/api/health-sync?key=${encodeURIComponent(candidateKey)}`,
            { cache: 'no-store' }
          );
          if (res.ok) {
            const data = await res.json();
            if (!cancelled && data?.success) {
              applyProfileFromApi(data, candidateKey);
              setInitializing(false);
              return;
            }
          }
          if (urlKey) {
            setAuthError('รหัสลิงก์ซิงก์ก้าวไม่ถูกต้อง หรือถูกสุ่มเปลี่ยนใหม่แล้ว กรุณาเชื่อมบัญชีใหม่อีกครั้ง');
          }
        }

        // Read-only fallback to existing logged-in browser userId (never touches active 3D tab lock!)
        const existingUid = (() => {
          try {
            return Number(localStorage.getItem(EXISTING_ARENA_USER_ID_KEY) || 0);
          } catch {
            return 0;
          }
        })();

        if (existingUid > 0) {
          const res = await fetch(
            `/api/health-sync?userId=${existingUid}&viewerId=${existingUid}`,
            { cache: 'no-store' }
          );
          if (res.ok) {
            const data = await res.json();
            if (!cancelled && data?.success) {
              applyProfileFromApi(data);
              setInitializing(false);
              return;
            }
          }
        }
      } catch {
        // show manual link form
      } finally {
        if (!cancelled) {
          setInitializing(false);
        }
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [applyProfileFromApi]);

  useEffect(() => {
    if (!initializing && profile && stepInputRef.current) {
      stepInputRef.current.focus();
    }
  }, [initializing, profile]);

  const handleConnectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      if (authTab === 'sync_key') {
        let cleanKey = loginKeyInput.trim();
        // Also support pasting full URL like https://.../steps?key=wc_xxx
        if (cleanKey.includes('key=')) {
          try {
            const u = new URL(cleanKey);
            cleanKey = (u.searchParams.get('key') || cleanKey).trim();
          } catch {
            const m = cleanKey.match(/wc_[a-zA-Z0-9]+/);
            if (m) cleanKey = m[0];
          }
        }
        if (!cleanKey.startsWith('wc_')) {
          setAuthError('รหัส Sync Key ต้องขึ้นต้นด้วย wc_... (หรือวางลิงก์ด่วนทั้งบรรทัดได้เลย)');
          return;
        }
        const res = await fetch(`/api/health-sync?key=${encodeURIComponent(cleanKey)}`, {
          cache: 'no-store',
        });
        const data = await res.json();
        if (!res.ok || !data?.success) {
          setAuthError(data?.error || 'ไม่พบรหัส Sync Key นี้ในระบบ');
          return;
        }
        applyProfileFromApi(data, cleanKey);
      } else {
        const cleanName = loginName.trim();
        const cleanPin = loginPin.trim();
        if (!cleanName || !cleanPin) {
          setAuthError('กรุณากรอกชื่อตัวละครและรหัส PIN 4 หลัก');
          return;
        }
        const res = await fetch(
          `/api/health-sync?name=${encodeURIComponent(cleanName)}&pinCode=${encodeURIComponent(cleanPin)}`,
          { cache: 'no-store' }
        );
        const data = await res.json();
        if (!res.ok || !data?.success) {
          setAuthError(data?.error || 'ชื่อตัวละครหรือรหัส PIN ไม่ถูกต้อง');
          return;
        }
        applyProfileFromApi(data);
      }
    } catch {
      setAuthError('เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleDisconnectAccount = () => {
    try {
      localStorage.removeItem(QUICK_SYNC_STORAGE_KEY);
    } catch {
      // ignore
    }
    setProfile(null);
    setLastResult(null);
    setOcrMeta(null);
    setOcrPreviewUrl('');
    setStepInput('');
    setSubmitError('');
    if (typeof window !== 'undefined' && window.location.search) {
      window.history.replaceState({}, '', '/steps');
    }
  };

  const handleStepSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || submitting || ocrScanning) return;
    const cleanDigits = sanitizeDigits(stepInput);
    if (!cleanDigits) {
      setSubmitError('กรุณาพิมพ์ยอดก้าวเดินของวันนี้');
      return;
    }
    const stepsNum = Math.round(Number(cleanDigits));
    if (!Number.isFinite(stepsNum) || stepsNum < 0 || stepsNum > 300000) {
      setSubmitError('ยอดก้าวเดินต้องอยู่ระหว่าง 0 – 300,000 ก้าว');
      return;
    }

    setSubmitting(true);
    setSubmitError('');
    setDiceToast('');
    try {
      const isOcrSource = Boolean(ocrMeta && ocrMeta.steps === stepsNum);
      const res = await fetch('/api/health-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          syncKey: profile.syncKey,
          steps: stepsNum,
          seasonId: profile.seasonId,
          source: isOcrSource ? 'ocr_screenshot' : 'quick_url',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setSubmitError(data?.error || 'บันทึกก้าวเดินไม่สำเร็จ');
        return;
      }

      const nextToday = Number(data.todaySyncedSteps ?? stepsNum);
      const nextTotal = Number(data.stepCount ?? profile.stepCount);
      const nextTarget = Number(data.stepTarget ?? profile.stepTarget);
      const nextPoints = Number(data.points ?? profile.user.points);

      setProfile((prev) =>
        prev
          ? {
              ...prev,
              todaySyncedSteps: nextToday,
              stepCount: nextTotal,
              stepTarget: nextTarget,
              user: { ...prev.user, points: nextPoints },
            }
          : prev
      );

      setLastResult({
        diff: Number(data.diff ?? 0),
        todaySyncedSteps: nextToday,
        stepCount: nextTotal,
        stepTarget: nextTarget,
        progressPct: Number(data.progressPct ?? 0),
        earnedPoints: Number(data.earnedPoints ?? 0),
        points: nextPoints,
        roast: String(data.roast || data.message || 'บันทึกสำเร็จ!'),
        alreadySynced: Boolean(data.alreadySynced),
      });

      // Notify any open 3D island tab in the same browser immediately
      try {
        const bc = new BroadcastChannel('waist-arena-live');
        bc.postMessage({
          event: 'arena_sync',
          payload: {
            reason: 'weight_logged',
            actorId: profile.user.id,
            actorName: profile.user.name,
            actorEmoji: profile.user.emoji,
            detail: `ซิงก์ก้าวเดิน +${Number(data.diff ?? 0).toLocaleString()} ก้าว!`,
            ts: Date.now(),
          },
        });
        bc.close();
      } catch {
        // ignore if BroadcastChannel unsupported
      }

      void fetchTycoonMini(profile.user.id);
    } catch {
      setSubmitError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองอีกครั้ง');
    } finally {
      setSubmitting(false);
    }
  };

  const handleScreenshotSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !profile) return;

    setSubmitError('');
    setOcrScanning(true);
    setOcrMeta(null);
    setLastResult(null);

    try {
      const compressed = await compressScreenshotClient(file);
      let res: Response;
      if (compressed) {
        setOcrPreviewUrl(compressed.dataUrl);
        res = await fetch('/api/health-sync/ocr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: compressed.dataUrl,
            mimeType: compressed.mimeType,
            fileName: file.name,
            syncKey: profile.syncKey,
            seasonId: profile.seasonId,
          }),
        });
      } else {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('syncKey', profile.syncKey);
        fd.append('seasonId', String(profile.seasonId));
        res = await fetch('/api/health-sync/ocr', {
          method: 'POST',
          body: fd,
        });
      }
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setSubmitError(data?.error || 'AI อ่านตัวเลขก้าวจากรูปภาพไม่สำเร็จ กรุณาพิมพ์ตัวเลขเอง');
        return;
      }
      const detected = Math.round(Number(data.steps || 0));
      setStepInput(String(detected));
      setOcrMeta({
        steps: detected,
        appName: typeof data.appName === 'string' ? data.appName : '',
      });
    } catch {
      setSubmitError('เชื่อมต่อระบบ AI อ่านรูปภาพไม่สำเร็จ กรุณาพิมพ์ตัวเลขเองได้เลยครับ');
    } finally {
      setOcrScanning(false);
    }
  };

  const handleClaimStepDice = async () => {
    if (!profile || claimingDice) return;
    setClaimingDice(true);
    setDiceToast('');
    try {
      const res = await fetch('/api/tycoon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'claim_step_dice',
          userId: profile.user.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDiceToast(data?.error || 'ยังไม่มีสิทธิ์รับลูกเต๋าเพิ่ม');
        return;
      }
      setDiceToast(data?.message || '🎲 รับลูกเต๋าจากก้าวเดินเรียบร้อย!');
      try {
        const bc = new BroadcastChannel('waist-tycoon-local');
        bc.postMessage({ ts: Date.now() });
        bc.close();
      } catch {
        // ignore
      }
      await fetchTycoonMini(profile.user.id);
    } catch {
      setDiceToast('เชื่อมต่อกระดานเกมเศรษฐีไม่สำเร็จ');
    } finally {
      setClaimingDice(false);
    }
  };

  const handleCopyPersonalQuickLink = async () => {
    if (!profile?.syncKey || typeof window === 'undefined') return;
    const url = `${window.location.origin}/steps?key=${encodeURIComponent(profile.syncKey)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedQuickUrl(true);
      setTimeout(() => setCopiedQuickUrl(false), 2400);
    } catch {
      // fallback ignore
    }
  };

  const applyQuickChip = (mode: 'add' | 'set', amount: number) => {
    setLastResult(null);
    setOcrMeta(null);
    if (mode === 'set') {
      setStepInput(String(amount));
      return;
    }
    const base =
      stepInput.trim() !== ''
        ? Math.round(Number(sanitizeDigits(stepInput) || '0'))
        : profile?.todaySyncedSteps ?? 0;
    setStepInput(String(Math.min(300000, base + amount)));
  };

  const typedNum =
    stepInput.trim() !== '' ? Math.round(Number(sanitizeDigits(stepInput) || '0')) : null;
  const syncedToday = profile?.todaySyncedSteps ?? 0;
  const liveDelta = typedNum !== null ? Math.max(0, typedNum - syncedToday) : null;
  const seasonPct = profile
    ? Math.min(100, Math.round((profile.stepCount / Math.max(1, profile.stepTarget)) * 1000) / 10)
    : 0;

  return (
    <main className="min-h-dvh bg-gradient-to-b from-slate-950 via-slate-900 to-emerald-950 text-amber-50 px-3.5 py-4 sm:py-7 flex flex-col items-center justify-start selection:bg-emerald-400 selection:text-slate-950">
      <div className="w-full max-w-md space-y-3.5">
        {/* Top Compact Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 to-lime-300 border-2 border-black shadow-[2px_2px_0_#000] flex items-center justify-center text-lg shrink-0">
              ⚡
            </span>
            <div className="min-w-0">
              <h1 className="font-[family-name:var(--font-kanit)] font-black text-base sm:text-lg text-amber-300 leading-tight truncate">
                กรอกก้าวด่วน (โหมดไร้ 3D)
              </h1>
              <p className="text-[11px] text-emerald-200/80 font-bold truncate">
                เปิดปุ๊บพิมพ์ปั๊บ ไม่ต้องรอโหลดฉากเกาะ 3D
              </p>
            </div>
          </div>

          <Link
            href="/"
            prefetch={false}
            className="shrink-0 bg-slate-800 hover:bg-slate-700 text-amber-200 border-2 border-amber-400/50 rounded-xl px-2.5 py-1.5 text-xs font-extrabold shadow-[2px_2px_0_#000] transition"
          >
            🏝️ เข้าเกาะ 3D
          </Link>
        </div>

        {initializing ? (
          <div className="bg-slate-900/90 border-2 border-emerald-500/40 rounded-2xl p-6 text-center space-y-2 shadow-xl">
            <div className="text-3xl animate-bounce">👟</div>
            <div className="text-sm font-extrabold text-emerald-300">
              กำลังเชื่อมข้อมูลก้าวเดินของคุณ...
            </div>
          </div>
        ) : !profile ? (
          /* ==================== ONE-TIME ACCOUNT LINK CARD ==================== */
          <div className="bg-slate-900/95 border-2 border-amber-400/70 rounded-2xl p-4 space-y-3.5 shadow-[0_6px_0_#000]">
            <div>
              <h2 className="font-[family-name:var(--font-kanit)] font-extrabold text-base text-amber-300">
                🔗 เชื่อมตัวละครของคุณ (ทำครั้งเดียวจำตลอด)
              </h2>
              <p className="text-xs text-amber-100/75 mt-0.5 leading-relaxed">
                เชื่อมเสร็จแล้วกดปักหมุดหน้านี้ไว้บนจอมือถือ ครั้งต่อไปเปิดมาพิมพ์เลขก้าวได้ใน 1 วินาที!
              </p>
            </div>

            <div className="grid grid-cols-2 gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('name_pin');
                  setAuthError('');
                }}
                className={`py-2 px-2 rounded-lg text-xs font-extrabold cursor-pointer transition ${
                  authTab === 'name_pin'
                    ? 'bg-emerald-400 text-slate-950 shadow-[0_2px_0_#000]'
                    : 'text-amber-100/75'
                }`}
              >
                👤 ชื่อตัวละคร + PIN
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('sync_key');
                  setAuthError('');
                }}
                className={`py-2 px-2 rounded-lg text-xs font-extrabold cursor-pointer transition ${
                  authTab === 'sync_key'
                    ? 'bg-sky-400 text-slate-950 shadow-[0_2px_0_#000]'
                    : 'text-sky-200/80'
                }`}
              >
                🔑 รหัส Sync Key
              </button>
            </div>

            <form onSubmit={handleConnectSubmit} className="space-y-3">
              {authTab === 'name_pin' ? (
                <>
                  <div>
                    <label className="block text-xs font-extrabold text-amber-200 mb-1">
                      ชื่อตัวละครในเกม
                    </label>
                    <input
                      type="text"
                      required
                      value={loginName}
                      onChange={(e) => setLoginName(e.target.value)}
                      placeholder="พิมพ์ชื่อตัวละครของคุณ"
                      className="w-full bg-slate-950 text-white placeholder:text-slate-500 border-2 border-slate-700 focus:border-emerald-400 rounded-xl px-3 py-2.5 text-sm font-bold outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-amber-200 mb-1">
                      รหัส PIN (ค่าเริ่มต้นคือ 1234 หากไม่ได้เปลี่ยน)
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      required
                      value={loginPin}
                      onChange={(e) => setLoginPin(e.target.value)}
                      placeholder="••••"
                      className="w-full bg-slate-950 text-emerald-300 placeholder:text-slate-600 border-2 border-slate-700 focus:border-emerald-400 rounded-xl px-3 py-2.5 text-center text-lg font-extrabold tracking-widest outline-none"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-xs font-extrabold text-sky-200 mb-1">
                    วางรหัส Sync Key (wc_...) หรือลิงก์ด่วนของคุณ
                  </label>
                  <input
                    type="text"
                    required
                    value={loginKeyInput}
                    onChange={(e) => setLoginKeyInput(e.target.value)}
                    placeholder="wc_xxxxxxxxxxxxxxxxxxxxxxxx"
                    className="w-full bg-slate-950 text-sky-300 placeholder:text-slate-600 border-2 border-slate-700 focus:border-sky-400 rounded-xl px-3 py-2.5 font-mono text-xs outline-none"
                  />
                </div>
              )}

              {authError && (
                <div className="bg-rose-600/90 border border-amber-300 rounded-xl p-2.5 text-xs font-bold text-white text-center">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full bg-gradient-to-r from-lime-400 to-emerald-400 text-slate-950 border-2 border-black shadow-[0_4px_0_#000] active:translate-y-0.5 rounded-xl py-3 font-[family-name:var(--font-kanit)] font-black text-base cursor-pointer disabled:opacity-60"
              >
                {authLoading ? 'กำลังเชื่อมต่อ...' : '🚀 เชื่อมตัวละครเพื่อกรอกก้าวเลย!'}
              </button>
            </form>
          </div>
        ) : (
          /* ==================== CONNECTED ULTRA-FAST STEP FORM ==================== */
          <>
            {/* Player Summary Card */}
            <div className="bg-slate-900/95 border-2 border-amber-400/70 rounded-2xl p-3.5 space-y-2.5 shadow-[0_4px_0_#000]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-10 h-10 rounded-xl border-2 border-black shadow-[2px_2px_0_#000] flex items-center justify-center text-xl shrink-0"
                    style={{ backgroundColor: profile.user.colorHex || '#34d399' }}
                  >
                    {profile.user.emoji}
                  </span>
                  <div className="min-w-0">
                    <div className="font-[family-name:var(--font-kanit)] font-black text-base text-white truncate">
                      {profile.user.name}
                    </div>
                    <div className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-300">
                      <GoldCoinIcon size={14} />
                      <span>
                        {profile.user.points.toLocaleString()} เหรียญ
                        {tycoonInfo ? ` • 🎲 ลูกเต๋า ${tycoonInfo.diceTotal}` : ''}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyPersonalQuickLink}
                    className="bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-400/40 rounded-lg px-2 py-1 text-[11px] font-extrabold cursor-pointer"
                    title="คัดลอกลิงก์หน้าด่วนส่วนตัว"
                  >
                    {copiedQuickUrl ? '✅ คัดลอกแล้ว' : '🔗 ลิงก์ด่วน'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDisconnectAccount}
                    className="bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-bold cursor-pointer transition"
                  >
                    สลับ
                  </button>
                </div>
              </div>

              {/* Season Progress Bar */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-extrabold">
                  <span className="text-amber-100/80">สะสมซีซั่นนี้</span>
                  <span className="text-emerald-300">
                    {profile.stepCount.toLocaleString()} / {profile.stepTarget.toLocaleString()} ก้าว ({seasonPct}%)
                  </span>
                </div>
                <div className="h-2.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                  <div
                    className="h-full bg-gradient-to-r from-lime-400 via-emerald-400 to-cyan-400 transition-all duration-500"
                    style={{ width: `${Math.min(100, Math.max(2, seasonPct))}%` }}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-1.5 text-xs">
                <span className="text-amber-100/80 font-bold">ยอดก้าวที่บันทึกแล้ววันนี้</span>
                <span className="font-black text-emerald-300 text-sm">
                  {syncedToday.toLocaleString()} ก้าว
                </span>
              </div>
            </div>

            {/* Step Input & Quick Chips Form */}
            <form
              onSubmit={handleStepSave}
              className="bg-slate-900/95 border-2 border-emerald-400/75 rounded-2xl p-4 space-y-3 shadow-[0_6px_0_#000]"
            >
              <div className="flex items-center justify-between">
                <label
                  htmlFor="quick-step-input"
                  className="font-[family-name:var(--font-kanit)] font-extrabold text-sm text-amber-200"
                >
                  👟 พิมพ์ยอดก้าวรวมของวันนี้
                </label>
                {stepInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setStepInput('');
                      setOcrMeta(null);
                      stepInputRef.current?.focus();
                    }}
                    className="text-[11px] font-bold text-slate-400 hover:text-rose-300 cursor-pointer"
                  >
                    ล้างตัวเลข
                  </button>
                )}
              </div>

              <input
                id="quick-step-input"
                ref={stepInputRef}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                value={stepInput}
                onChange={(e) => {
                  const clean = sanitizeDigits(e.target.value);
                  setStepInput(clean);
                  if (ocrMeta && Number(clean) !== ocrMeta.steps) {
                    setOcrMeta(null);
                  }
                }}
                placeholder={syncedToday > 0 ? `เช่น ${(syncedToday + 1500).toLocaleString()}` : 'เช่น 8500'}
                className="w-full bg-slate-950 text-emerald-300 placeholder:text-slate-600 border-2 border-emerald-400 focus:ring-2 focus:ring-emerald-300 rounded-2xl px-4 py-3.5 font-[family-name:var(--font-kanit)] font-black text-center text-3xl tracking-tight outline-none"
              />

              {/* Live Delta Helper */}
              <div className="text-center text-xs min-h-[18px]">
                {typedNum !== null ? (
                  liveDelta && liveDelta > 0 ? (
                    <span className="text-emerald-300 font-extrabold">
                      ✨ ระบบจะบวกเพิ่มให้เฉพาะส่วนต่าง +{liveDelta.toLocaleString()} ก้าว (ไม่เบิ้ลของเดิม)
                    </span>
                  ) : (
                    <span className="text-amber-200 font-bold">
                      ℹ️ ยอดนี้ไม่เกินที่บันทึกไว้แล้ววันนี้ ({syncedToday.toLocaleString()} ก้าว)
                    </span>
                  )
                ) : (
                  <span className="text-amber-100/65">
                    ดูตัวเลขก้าววันนี้จากแอปสุขภาพแล้วพิมพ์ได้เลย ส่งซ้ำวันละหลายรอบได้
                  </span>
                )}
              </div>

              {/* Quick Tap Chips for One-Handed Mobile Entry */}
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 pt-0.5">
                {[
                  { label: '+500', mode: 'add' as const, val: 500 },
                  { label: '+1,000', mode: 'add' as const, val: 1000 },
                  { label: '+2,000', mode: 'add' as const, val: 2000 },
                  { label: '6,000', mode: 'set' as const, val: 6000 },
                  { label: '8,000', mode: 'set' as const, val: 8000 },
                  { label: '10,000', mode: 'set' as const, val: 10000 },
                ].map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => applyQuickChip(chip.mode, chip.val)}
                    className={`rounded-xl py-1.5 px-1 text-xs font-extrabold border cursor-pointer active:scale-95 transition ${
                      chip.mode === 'add'
                        ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40 hover:bg-emerald-900'
                        : 'bg-slate-800 text-amber-200 border-slate-700 hover:bg-slate-700'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              {submitError && (
                <div className="bg-rose-600/95 border-2 border-amber-300 rounded-xl p-2.5 text-xs font-bold text-white text-center">
                  {submitError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || ocrScanning}
                className="w-full bg-gradient-to-r from-lime-400 via-emerald-400 to-teal-300 text-slate-950 border-2 border-black shadow-[0_4px_0_#000] active:translate-y-0.5 rounded-2xl py-3.5 px-4 font-[family-name:var(--font-kanit)] font-black text-lg cursor-pointer disabled:opacity-60 transition"
              >
                {submitting
                  ? '⏳ กำลังบันทึกก้าว...'
                  : liveDelta && liveDelta > 0
                    ? `👟 บันทึกก้าววันนี้ (+${liveDelta.toLocaleString()} ก้าว)`
                    : '👟 บันทึกก้าวเดินเลย!'}
              </button>

              {/* Divider */}
              <div className="relative py-0.5">
                <div className="border-t border-slate-800" />
                <span className="absolute left-1/2 -translate-x-1/2 -top-2 bg-slate-900 px-2 text-[10.5px] font-bold text-slate-400">
                  หรือขี้เกียจพิมพ์ตัวเลข
                </span>
              </div>

              {/* AI Screenshot OCR Upload */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleScreenshotSelected}
                className="hidden"
              />
              <button
                type="button"
                disabled={ocrScanning || submitting}
                onClick={() => fileInputRef.current?.click()}
                className="w-full bg-slate-800 hover:bg-slate-750 text-cyan-200 border-2 border-cyan-400/50 rounded-xl py-2.5 px-3 flex items-center justify-center gap-2 text-xs sm:text-sm font-extrabold cursor-pointer disabled:opacity-60 transition"
              >
                <span className="text-base">{ocrScanning ? '🤖' : '📸'}</span>
                <span>
                  {ocrScanning
                    ? 'AI กำลังอ่านเลขก้าวจากรูปแคปหน้าจอ...'
                    : 'แนบรูปแคปจอแอปสุขภาพ (Samsung / Fit / Garmin)'}
                </span>
              </button>

              {ocrMeta && (
                <div className="bg-emerald-950/75 border border-emerald-400/60 rounded-xl p-2.5 flex items-center gap-2.5">
                  {ocrPreviewUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={ocrPreviewUrl}
                      alt="Health screenshot"
                      className="w-10 h-13 object-cover rounded-lg border border-emerald-300/60 shrink-0"
                    />
                  )}
                  <div className="text-xs leading-snug">
                    <div className="font-extrabold text-emerald-300">
                      ✅ AI อ่านได้ {ocrMeta.steps.toLocaleString()} ก้าว
                      {ocrMeta.appName ? ` (${ocrMeta.appName})` : ''}
                    </div>
                    <div className="text-[11px] text-amber-200 font-bold">
                      กรอกลงช่องด้านบนให้แล้ว กดปุ่มสีเขียวเพื่อยืนยันบันทึกได้เลย!
                    </div>
                  </div>
                </div>
              )}
            </form>

            {/* Instant Celebration Card After Saving */}
            {lastResult && (
              <div className="bg-gradient-to-br from-emerald-900/95 to-slate-900 border-2 border-lime-400 rounded-2xl p-3.5 space-y-2 shadow-[0_4px_0_#000]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-[family-name:var(--font-kanit)] font-black text-base text-lime-300">
                    {lastResult.diff > 0
                      ? `🎉 บวกเพิ่ม +${lastResult.diff.toLocaleString()} ก้าวสำเร็จ!`
                      : '✅ ยอดก้าววันนี้เป็นปัจจุบันแล้ว'}
                  </span>
                  {lastResult.earnedPoints > 0 && (
                    <span className="inline-flex items-center gap-1 bg-amber-400 text-slate-950 font-black text-xs px-2.5 py-0.5 rounded-full border border-black">
                      <span>+{lastResult.earnedPoints}</span>
                      <GoldCoinIcon size={13} />
                    </span>
                  )}
                </div>
                <p className="text-xs text-amber-100/90 leading-relaxed">{lastResult.roast}</p>
              </div>
            )}

            {/* Claimable Step-to-Dice Quick Action (Zero 3D!) */}
            {tycoonInfo && tycoonInfo.claimableDiceNow > 0 && (
              <div className="bg-gradient-to-r from-amber-500/20 via-orange-500/20 to-amber-500/20 border-2 border-amber-400 rounded-2xl p-3 flex items-center justify-between gap-2.5 shadow-[0_3px_0_#000]">
                <div className="min-w-0">
                  <div className="text-xs font-black text-amber-300">
                    🎲 แลกลูกเต๋าเกมเศรษฐีได้ +{tycoonInfo.claimableDiceNow} ลูก!
                  </div>
                  <div className="text-[11px] text-amber-100/80">
                    กดรับเก็บไว้ก่อนได้เลย แล้วค่อยเข้าเกาะไปทอยเมื่อว่าง
                  </div>
                </div>
                <button
                  type="button"
                  disabled={claimingDice}
                  onClick={handleClaimStepDice}
                  className="shrink-0 bg-amber-400 hover:bg-amber-300 text-slate-950 border-2 border-black shadow-[0_2px_0_#000] rounded-xl px-3 py-2 text-xs font-black cursor-pointer disabled:opacity-60"
                >
                  {claimingDice ? 'กำลังรับ...' : `รับ +${tycoonInfo.claimableDiceNow} 🎲`}
                </button>
              </div>
            )}

            {diceToast && (
              <div className="bg-amber-950/80 border border-amber-400/60 rounded-xl p-2 text-center text-xs font-extrabold text-amber-200">
                {diceToast}
              </div>
            )}

            {/* Add-to-Home-Screen Shortcut Tip for Android / iOS */}
            <div className="bg-slate-900/75 border border-slate-800 rounded-2xl p-3 text-xs space-y-2">
              <button
                type="button"
                onClick={() => setShowPinShortcutGuide((v) => !v)}
                className="w-full flex items-center justify-between font-extrabold text-amber-200/90 cursor-pointer text-left"
              >
                <span>📌 วิธีปักหมุดเป็นแอปทางลัดบนหน้าจอมือถือ (เปิดใน 0.2 วิ)</span>
                <span className="text-slate-400">{showPinShortcutGuide ? '▲' : '▼'}</span>
              </button>

              {showPinShortcutGuide && (
                <div className="space-y-1.5 pt-1 text-[11px] text-amber-100/80 leading-relaxed border-t border-slate-800">
                  <div className="bg-slate-950/80 rounded-xl p-2.5">
                    <span className="font-black text-emerald-300">🤖 Android (Chrome):</span> กดปุ่ม{' '}
                    <b>🔗 ลิงก์ด่วน</b> ด้านบนเพื่อเปิด URL ส่วนตัว → แตะเมนู <b>⋮ (มุมขวาบน)</b> → เลือก{' '}
                    <b>“เพิ่มลงในหน้าจอหลัก (Add to Home screen)”</b>
                  </div>
                  <div className="bg-slate-950/80 rounded-xl p-2.5">
                    <span className="font-black text-sky-300">🍎 iPhone (Safari):</span> แตะปุ่ม{' '}
                    <b>แชร์ (Share ⬆️)</b> ด้านล่าง → เลือก <b>“เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)”</b>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
