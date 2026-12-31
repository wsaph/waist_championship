import type { Client } from '@libsql/client';
import { turso } from '@/lib/turso_client';
import {
  DEFAULT_NEW_YEAR_CONTROL_STATE,
  NEW_YEAR_FESTIVAL_ID,
  mapRowToNewYearWish,
  parseYoutubeVideoId,
  sanitizeNewYearControlState,
  sanitizeNewYearWishPayload,
  type NewYearControlState,
  type NewYearWishItem,
} from './catalog';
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
    `SELECT world_override, show_override, show_override_anchor_ms, island_youtube_id, concert_youtube_id, midnight_youtube_id, live_youtube_id, live_youtube_title, updated_at
     FROM ny_festival_control WHERE id = 1 LIMIT 1`
  );
  if (res.rows.length === 0) {
    return { ...DEFAULT_NEW_YEAR_CONTROL_STATE };
  }
  const r = res.rows[0];
  return sanitizeNewYearControlState({
    worldOverride: r.world_override,
    showOverride: r.show_override,
    showOverrideAnchorMs: r.show_override_anchor_ms,
    islandYoutubeId: r.island_youtube_id,
    concertYoutubeId: r.concert_youtube_id,
    midnightYoutubeId: r.midnight_youtube_id,
    liveYoutubeId: r.live_youtube_id,
    liveYoutubeTitle: r.live_youtube_title,
    updatedAt: r.updated_at,
  });
}

export async function writeNewYearControlState(
  next: NewYearControlState,
  db: Client = turso
): Promise<NewYearControlState> {
  await ensureReady(db);
  const clean = sanitizeNewYearControlState(next);
  await db.execute({
    sql: `
      INSERT INTO ny_festival_control (
        id, world_override, show_override, show_override_anchor_ms, island_youtube_id, concert_youtube_id, midnight_youtube_id, live_youtube_id, live_youtube_title, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        world_override = excluded.world_override,
        show_override = excluded.show_override,
        show_override_anchor_ms = excluded.show_override_anchor_ms,
        island_youtube_id = excluded.island_youtube_id,
        concert_youtube_id = excluded.concert_youtube_id,
        midnight_youtube_id = excluded.midnight_youtube_id,
        live_youtube_id = excluded.live_youtube_id,
        live_youtube_title = excluded.live_youtube_title,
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

      let nextLiveYoutubeId = current.liveYoutubeId;
      if ('liveYoutubeId' in obj) {
        const rawLiveYt = String(obj.liveYoutubeId ?? '').trim();
        if (!rawLiveYt) {
          nextLiveYoutubeId = '';
        } else {
          const parsedLive = parseYoutubeVideoId(rawLiveYt);
          if (!parsedLive) {
            return Response.json(
              { ok: false, error: 'ลิงก์หรือ YouTube Live ID ไม่ถูกต้อง (รองรับ youtube.com/live/..., watch?v=..., youtu.be/...)' },
              { status: 400 }
            );
          }
          nextLiveYoutubeId = parsedLive;
        }
      }

      let nextLiveYoutubeTitle = current.liveYoutubeTitle;
      if ('liveYoutubeTitle' in obj) {
        nextLiveYoutubeTitle = String(obj.liveYoutubeTitle ?? '')
          .replace(/[<>]/g, '')
          .trim()
          .slice(0, 60);
      }

      const saved = await writeNewYearControlState(
        {
          worldOverride: nextWorld,
          showOverride: nextShow,
          showOverrideAnchorMs: nextAnchor,
          islandYoutubeId: nextIslandYoutubeId,
          concertYoutubeId: nextYoutubeId,
          midnightYoutubeId: nextMidnightYoutubeId,
          liveYoutubeId: nextLiveYoutubeId,
          liveYoutubeTitle: nextLiveYoutubeTitle,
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
