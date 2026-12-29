import type { FestivalClientAdapter } from '../types';
import {
  DEFAULT_NEW_YEAR_CONTROL_STATE,
  NEW_YEAR_API_BASE,
  NY_ADMIN_CONTROL_EVENT,
  NY_WISH_ADDED_EVENT,
  sanitizeNewYearControlState,
  type FireworkStyleId,
  type NewYearWishItem,
} from './catalog';

export interface NewYearWishLaunchInput {
  wishText: string;
  fireworkStyle: FireworkStyleId;
  colorHex: string;
}

export const newYearClientAdapter: FestivalClientAdapter<
  NewYearWishItem,
  NewYearWishLaunchInput
> = {
  initialItems: [],
  pollIntervalMs: 30_000,
  adminControlRealtimeEvent: NY_ADMIN_CONTROL_EVENT,

  getItemId(item) {
    return item.id;
  },

  async fetchItems() {
    try {
      const res = await fetch(NEW_YEAR_API_BASE, { cache: 'no-store' });
      if (!res.ok) return null;
      const d = await res.json();
      return Array.isArray(d?.wishes) ? (d.wishes as NewYearWishItem[]) : [];
    } catch {
      return null;
    }
  },

  async fetchAdminControl() {
    try {
      const res = await fetch(NEW_YEAR_API_BASE, { cache: 'no-store' });
      if (!res.ok) return null;
      const d = await res.json();
      const control = sanitizeNewYearControlState(d?.control ?? DEFAULT_NEW_YEAR_CONTROL_STATE);
      return {
        control,
        serverNowMs: typeof d?.serverNowMs === 'number' ? d.serverNowMs : undefined,
      };
    } catch {
      return null;
    }
  },

  countUserItems(items, userId) {
    if (!userId) return 0;
    return items.filter((w) => w.userId === userId).length;
  },

  async submitAction(input, ctx) {
    const res = await fetch(NEW_YEAR_API_BASE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'submit_wish',
        userId: ctx.currentUserId,
        userName: ctx.player.name,
        userEmoji: ctx.player.emoji,
        wishText: input.wishText,
        fireworkStyle: input.fireworkStyle,
        colorHex: input.colorHex,
      }),
    });
    const d = await res.json();
    if (!res.ok || !d?.ok || !d?.wish) {
      ctx.showToast('❌', 'ส่งคำอวยพรไม่สำเร็จ', d?.error || 'ลองใหม่อีกครั้งนะ');
      return;
    }
    const created = d.wish as NewYearWishItem;
    const deduped = [created, ...ctx.items.filter((w) => String(w.id) !== String(created.id))].slice(
      0,
      60
    );
    ctx.setItems(deduped);
    ctx.closeModal();
    ctx.broadcastRealtimeEvent(NY_WISH_ADDED_EVENT, { wish: created });
    ctx.showToast(
      '🎆',
      'ฝากคำอวยพรปีใหม่แล้ว!',
      `"${created.wishText}" จะถูกสุ่มยิงขึ้นเป็นพลุช่วง 00:00–00:30 น.!`
    );
  },

  onRealtimeEvent(event, payload, ctx) {
    if (event === NY_WISH_ADDED_EVENT && payload?.wish) {
      const incoming = payload.wish as NewYearWishItem;
      if (!ctx.items.some((w) => String(w.id) === String(incoming.id))) {
        ctx.setItems([incoming, ...ctx.items].slice(0, 60));
      }
    }
  },
};
