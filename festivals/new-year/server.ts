import type { Client } from '@libsql/client';
import { turso } from '@/lib/turso_client';
import {
  DEFAULT_NEW_YEAR_CONTROL_STATE,
  FACEBOOK_ALLOWED_LIVE_HOSTS,
  NEW_YEAR_FESTIVAL_ID,
  NEW_YEAR_LIVE_SCREEN_COUNT,
  createEmptyLiveScreens,
  mapRowToNewYearWish,
  parseFacebookLiveUrl,
  parseLiveStreamSource,
  parseYoutubeVideoId,
  sanitizeLiveScreenTitle,
  sanitizeNewYearControlState,
  sanitizeNewYearWishPayload,
  type NewYearControlState,
  type NewYearLiveScreenSlot,
  type NewYearLiveScreenSlotIndex,
  type NewYearWishItem,
} from './catalog';

/**
 * SSRF-safe resolver for Facebook short/share links (`fb.watch/...`, `facebook.com/share/v/...`).
 * Follows at most 3 redirects strictly within `FACEBOOK_ALLOWED_LIVE_HOSTS` over HTTPS.
 */
async function resolveFacebookShareUrl(rawUrl: string): Promise<string> {
  const canonical = parseFacebookLiveUrl(rawUrl);
  if (!canonical) return '';

  let parsed: URL;
  try {
    parsed = new URL(canonical);
  } catch {
    return canonical;
  }
  const needsResolve =
    parsed.hostname.toLowerCase() === 'fb.watch' ||
    /\/share\/[vr]\//i.test(parsed.pathname);
  if (!needsResolve) return canonical;

  let currentUrl = canonical;
  for (let hop = 0; hop < 3; hop++) {
    try {
      const res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(2500),
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; WaistArenaBot/1.0)',
          Accept: 'text/html',
        },
      });
      if (res.status < 300 || res.status >= 400) break;
      const loc = res.headers.get('location');
      if (!loc) break;
      const nextUrl = new URL(loc, currentUrl);
      if (
        nextUrl.protocol !== 'https:' ||
        !FACEBOOK_ALLOWED_LIVE_HOSTS.has(nextUrl.hostname.toLowerCase()) ||
        nextUrl.pathname.toLowerCase().startsWith('/login')
      ) {
        break;
      }
      currentUrl = nextUrl.toString();
      const validated = parseFacebookLiveUrl(currentUrl);
      if (validated && !/\/share\/[vr]\//i.test(nextUrl.pathname) && nextUrl.hostname !== 'fb.watch') {
        return validated;
      }
    } catch {
      break;
    }
  }
  return parseFacebookLiveUrl(currentUrl) || canonical;
}
import { ensureNewYearSchema } from './schema';

export { ensureNewYearSchema };

const ensuredClients = new WeakSet<Client>();

async function ensureReady(db: Client): Promise<void> {
  if (ensuredClients.has(db)) return;
  await ensureNewYearSchema(db, async (sql) => {
    try {
      await db.execute(sql);
    } catch {
      // ignore idempotent index/alter error
    }
  });
  ensuredClients.add(db);
}

export async function readNewYearControlState(
  db: Client = turso
): Promise<NewYearControlState> {
  await ensureReady(db);
  const res = await db.execute(
    `SELECT world_override, show_override, show_override_anchor_ms, island_youtube_id, concert_youtube_id, midnight_youtube_id, live_youtube_id, live_youtube_title, live_screens_json, updated_at
     FROM ny_festival_control WHERE id = 1 LIMIT 1`
  );
  if (res.rows.length === 0) {
    return {
      ...DEFAULT_NEW_YEAR_CONTROL_STATE,
      liveScreens: createEmptyLiveScreens(),
    };
  }
  const r = res.rows[0];
  let parsedLiveScreens: unknown = undefined;
  if (typeof r.live_screens_json === 'string' && r.live_screens_json.trim()) {
    try {
      const jsonVal = JSON.parse(r.live_screens_json);
      if (Array.isArray(jsonVal) && jsonVal.length > 0) {
        parsedLiveScreens = jsonVal;
      }
    } catch {
      parsedLiveScreens = undefined;
    }
  }
  return sanitizeNewYearControlState({
    worldOverride: r.world_override,
    showOverride: r.show_override,
    showOverrideAnchorMs: r.show_override_anchor_ms,
    islandYoutubeId: r.island_youtube_id,
    concertYoutubeId: r.concert_youtube_id,
    midnightYoutubeId: r.midnight_youtube_id,
    liveYoutubeId: r.live_youtube_id,
    liveYoutubeTitle: r.live_youtube_title,
    liveScreens: parsedLiveScreens,
    updatedAt: r.updated_at,
  });
}

export async function writeNewYearControlState(
  next: NewYearControlState,
  db: Client = turso
): Promise<NewYearControlState> {
  await ensureReady(db);
  const clean = sanitizeNewYearControlState(next);
  const liveScreensJson = JSON.stringify(clean.liveScreens);
  await db.execute({
    sql: `
      INSERT INTO ny_festival_control (
        id, world_override, show_override, show_override_anchor_ms, island_youtube_id, concert_youtube_id, midnight_youtube_id, live_youtube_id, live_youtube_title, live_screens_json, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        world_override = excluded.world_override,
        show_override = excluded.show_override,
        show_override_anchor_ms = excluded.show_override_anchor_ms,
        island_youtube_id = excluded.island_youtube_id,
        concert_youtube_id = excluded.concert_youtube_id,
        midnight_youtube_id = excluded.midnight_youtube_id,
        live_youtube_id = excluded.live_youtube_id,
        live_youtube_title = excluded.live_youtube_title,
        live_screens_json = excluded.live_screens_json,
        updated_at = excluded.updated_at
    `,
    args: [
      clean.worldOverride,
      clean.showOverride,
      clean.showOverrideAnchorMs,
      clean.islandYoutubeId,
      clean.concertYoutubeId,
      clean.midnightYoutubeId,
      clean.liveYoutubeId,
      clean.liveYoutubeTitle,
      liveScreensJson,
      clean.updatedAt,
    ],
  });
  return clean;
}

export async function listRecentNewYearWishes(
  db: Client = turso,
  limit = 60
): Promise<NewYearWishItem[]> {
  await ensureReady(db);
  const safeLimit = Math.max(1, Math.min(120, Math.trunc(limit)));
  const res = await db.execute({
    sql: `
      SELECT id, user_id, user_name, user_emoji, wish_text, firework_style, color_hex, created_at
      FROM ny_wishes
      ORDER BY created_at DESC, id DESC
      LIMIT ?
    `,
    args: [safeLimit],
  });
  return res.rows.map((r) => mapRowToNewYearWish(r as unknown as Record<string, unknown>));
}

export async function createNewYearWishRecord(
  body: Record<string, unknown>,
  db: Client = turso
): Promise<NewYearWishItem> {
  await ensureReady(db);
  const sanitized = sanitizeNewYearWishPayload(body);
  if (!sanitized.wishText) {
    throw new Error('กรุณาพิมพ์คำอวยพรปีใหม่ก่อนส่งนะ 🎆');
  }

  let { userName, userEmoji } = sanitized;
  if (sanitized.uid) {
    try {
      const userRes = await db.execute({
        sql: 'SELECT name, avatar_emoji FROM users WHERE id = ?',
        args: [sanitized.uid],
      });
      if (userRes.rows.length > 0) {
        const u = userRes.rows[0];
        userName = String(u.name || userName);
        userEmoji = String(u.avatar_emoji || userEmoji);
      }
    } catch {
      // Standalone test DBs without users table still work smoothly
    }
  }

  const createdAt = Date.now();
  const insertRes = await db.execute({
    sql: `
      INSERT INTO ny_wishes (
        user_id, user_name, user_emoji, wish_text, firework_style, color_hex, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
    args: [
      sanitized.uid,
      userName,
      userEmoji,
      sanitized.wishText,
      sanitized.fireworkStyle,
      sanitized.colorHex,
      createdAt,
    ],
  });

  const id = Number(insertRes.lastInsertRowid || createdAt);
  return {
    id,
    userId: sanitized.uid,
    userName,
    userEmoji,
    wishText: sanitized.wishText,
    fireworkStyle: sanitized.fireworkStyle,
    colorHex: sanitized.colorHex,
    createdAt,
  };
}

export async function handleGetNewYear(db: Client = turso): Promise<Response> {
  try {
    const [wishes, control] = await Promise.all([
      listRecentNewYearWishes(db),
      readNewYearControlState(db),
    ]);
    return Response.json(
      { ok: true, wishes, control, serverNowMs: Date.now() },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('GET /api/festivals/new_year error:', error);
    return Response.json(
      { ok: false, wishes: [], control: DEFAULT_NEW_YEAR_CONTROL_STATE, serverNowMs: Date.now() },
      { status: 500, headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  }
}

export async function handlePostNewYear(
  req: Request,
  db: Client = turso
): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false, error: 'รูปแบบข้อมูลไม่ถูกต้อง' }, { status: 400 });
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return Response.json({ ok: false, error: 'ข้อมูลไม่ถูกต้อง' }, { status: 400 });
  }

  const obj = body as Record<string, unknown>;
  const action = String(obj.action ?? 'submit_wish');

  if (action === 'admin_control') {
    try {
      const current = await readNewYearControlState(db);
      const now = Date.now();

      const nextWorld =
        obj.worldOverride === 'auto' ||
        obj.worldOverride === 'force_on' ||
        obj.worldOverride === 'force_off'
          ? obj.worldOverride
          : current.worldOverride;

      let nextShow = current.showOverride;
      let nextAnchor = current.showOverrideAnchorMs;
      if (
        obj.showOverride === 'auto' ||
        obj.showOverride === 'countdown_10s' ||
        obj.showOverride === 'fireworks_now'
      ) {
        nextShow = obj.showOverride;
        nextAnchor = obj.showOverride === 'auto' ? 0 : now;
      }

      let nextIslandYoutubeId = current.islandYoutubeId;
      if ('islandYoutubeId' in obj) {
        const rawIslYt = String(obj.islandYoutubeId ?? '').trim();
        if (!rawIslYt) {
          nextIslandYoutubeId = '';
        } else {
          const parsedIsl = parseYoutubeVideoId(rawIslYt);
          if (!parsedIsl) {
            return Response.json(
              { ok: false, error: 'ลิงก์หรือ YouTube Video ID (เพลงเกาะปกติ) ไม่ถูกต้อง' },
              { status: 400 }
            );
          }
          nextIslandYoutubeId = parsedIsl;
        }
      }

      let nextYoutubeId = current.concertYoutubeId;
      if ('concertYoutubeId' in obj) {
        const rawYt = String(obj.concertYoutubeId ?? '').trim();
        if (!rawYt) {
          nextYoutubeId = '';
        } else {
          const parsed = parseYoutubeVideoId(rawYt);
          if (!parsed) {
            return Response.json(
              { ok: false, error: 'ลิงก์หรือ YouTube Video ID (ก่อนเที่ยงคืน) ไม่ถูกต้อง' },
              { status: 400 }
            );
          }
          nextYoutubeId = parsed;
        }
      }

      let nextMidnightYoutubeId = current.midnightYoutubeId;
      if ('midnightYoutubeId' in obj) {
        const rawMidYt = String(obj.midnightYoutubeId ?? '').trim();
        if (!rawMidYt) {
          nextMidnightYoutubeId = '';
        } else {
          const parsedMid = parseYoutubeVideoId(rawMidYt);
          if (!parsedMid) {
            return Response.json(
              { ok: false, error: 'ลิงก์หรือ YouTube Video ID (ช่วงขึ้นปีใหม่ 00:00) ไม่ถูกต้อง' },
              { status: 400 }
            );
          }
          nextMidnightYoutubeId = parsedMid;
        }
      }

      const nextLiveScreens: NewYearLiveScreenSlot[] = current.liveScreens.map((s) => ({ ...s }));

      if ('liveScreens' in obj) {
        if (!Array.isArray(obj.liveScreens)) {
          return Response.json(
            { ok: false, error: 'รูปแบบรายการจอไลฟ์ไม่ถูกต้อง' },
            { status: 400 }
          );
        }
        for (const rawEntry of obj.liveScreens) {
          if (!rawEntry || typeof rawEntry !== 'object') continue;
          const entry = rawEntry as Record<string, unknown>;
          const slotNum = Number(entry.slot);
          if (
            !Number.isInteger(slotNum) ||
            slotNum < 0 ||
            slotNum >= NEW_YEAR_LIVE_SCREEN_COUNT
          ) {
            return Response.json(
              { ok: false, error: 'หมายเลขจอไลฟ์ต้องเป็น 0–7 เท่านั้น' },
              { status: 400 }
            );
          }
          const slotIdx = slotNum as NewYearLiveScreenSlotIndex;
          const rawVid = String(entry.videoId ?? '').trim();
          const cleanTitle = sanitizeLiveScreenTitle(entry.title);
          if (!rawVid) {
            nextLiveScreens[slotIdx] = {
              slot: slotIdx,
              provider: 'youtube',
              videoId: '',
              title: '',
            };
          } else {
            const parsed = parseLiveStreamSource(rawVid);
            if (!parsed) {
              return Response.json(
                {
                  ok: false,
                  error: `จอที่ ${slotIdx + 1}: ลิงก์ไม่ถูกต้อง (รองรับ YouTube Live และ Facebook Live สาธารณะแบบ https:// เท่านั้น)`,
                },
                { status: 400 }
              );
            }
            const finalVideoId =
              parsed.provider === 'facebook'
                ? await resolveFacebookShareUrl(parsed.videoId)
                : parsed.videoId;
            nextLiveScreens[slotIdx] = {
              slot: slotIdx,
              provider: parsed.provider,
              videoId: finalVideoId || parsed.videoId,
              title: cleanTitle,
            };
          }
        }
      } else if ('liveYoutubeId' in obj || 'liveYoutubeTitle' in obj) {
        // Legacy single-screen patch: updates Slot 0 (จอ 1 ล่าง · ซ้ายติดเวที)
        let slot0VideoId = nextLiveScreens[0].videoId;
        let slot0Provider = nextLiveScreens[0].provider;
        if ('liveYoutubeId' in obj) {
          const rawLiveYt = String(obj.liveYoutubeId ?? '').trim();
          if (!rawLiveYt) {
            slot0VideoId = '';
            slot0Provider = 'youtube';
          } else {
            const parsedLive = parseLiveStreamSource(rawLiveYt);
            if (!parsedLive) {
              return Response.json(
                {
                  ok: false,
                  error:
                    'ลิงก์หรือ YouTube/Facebook Live ไม่ถูกต้อง (รองรับ youtube.com/live/..., watch?v=..., youtu.be/..., facebook.com/.../videos/...)',
                },
                { status: 400 }
              );
            }
            slot0Provider = parsedLive.provider;
            slot0VideoId =
              parsedLive.provider === 'facebook'
                ? await resolveFacebookShareUrl(parsedLive.videoId)
                : parsedLive.videoId;
          }
        }
        const slot0Title =
          'liveYoutubeTitle' in obj
            ? sanitizeLiveScreenTitle(obj.liveYoutubeTitle)
            : nextLiveScreens[0].title;
        nextLiveScreens[0] = {
          slot: 0,
          provider: slot0VideoId ? slot0Provider : 'youtube',
          videoId: slot0VideoId,
          title: slot0VideoId ? slot0Title : '',
        };
      }

      const firstActiveYt = nextLiveScreens.find(
        (s) => s.videoId.length > 0 && s.provider === 'youtube'
      );
      const firstActiveAny = nextLiveScreens.find((s) => s.videoId.length > 0);
      const saved = await writeNewYearControlState(
        {
          worldOverride: nextWorld,
          showOverride: nextShow,
          showOverrideAnchorMs: nextAnchor,
          islandYoutubeId: nextIslandYoutubeId,
          concertYoutubeId: nextYoutubeId,
          midnightYoutubeId: nextMidnightYoutubeId,
          liveYoutubeId: firstActiveYt ? firstActiveYt.videoId : '',
          liveYoutubeTitle: (firstActiveYt ?? firstActiveAny)?.title ?? '',
          liveScreens: nextLiveScreens,
          updatedAt: now,
        },
        db
      );

      return Response.json(
        { ok: true, control: saved, serverNowMs: now },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    } catch (error) {
      console.error('POST /api/festivals/new_year admin_control error:', error);
      return Response.json(
        { ok: false, error: 'บันทึกการตั้งค่าเทศกาลปีใหม่ไม่สำเร็จ' },
        { status: 500 }
      );
    }
  }

  // Default action: submit_wish
  try {
    const wish = await createNewYearWishRecord(obj, db);
    return Response.json(
      { ok: true, success: true, wish, serverNowMs: Date.now() },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'ส่งคำอวยพรไม่สำเร็จ';
    return Response.json({ ok: false, error: msg }, { status: 400 });
  }
}

export const newYearServerHandler = {
  festivalId: NEW_YEAR_FESTIVAL_ID,
  handleGet: (_req: Request) => handleGetNewYear(),
  handlePost: (req: Request) => handlePostNewYear(req),
};
