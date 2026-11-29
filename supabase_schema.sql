-- ============================================================================
-- 3D Fitness Tycoon Board Game (เกมเศรษฐีสายสุขภาพ 3D) — Supabase Schema
-- ============================================================================
-- Supports 20-30+ asynchronous turn-based players converting daily steps into
-- dice rolls on a 40-tile 2.5D/3D Thailand isometric board.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.tycoon_players (
  user_id BIGINT PRIMARY KEY,
  cash BIGINT NOT NULL DEFAULT 10000,
  current_tile INTEGER NOT NULL DEFAULT 0 CHECK (current_tile >= 0 AND current_tile < 40),
  dice_quota INTEGER NOT NULL DEFAULT 2 CHECK (dice_quota >= 0),
  bonus_rolls INTEGER NOT NULL DEFAULT 0 CHECK (bonus_rolls >= 0),
  total_steps_used BIGINT NOT NULL DEFAULT 0,
  daily_claimed_date TEXT NOT NULL DEFAULT '',
  daily_claimed_count INTEGER NOT NULL DEFAULT 0,
  skip_turns INTEGER NOT NULL DEFAULT 0,
  is_bankrupt_locked BOOLEAN NOT NULL DEFAULT FALSE,
  bankrupt_Lock_date TEXT NOT NULL DEFAULT '',
  pending_action TEXT NOT NULL DEFAULT 'none',
  held_cards JSONB NOT NULL DEFAULT '[]'::jsonb,
  net_worth BIGINT NOT NULL DEFAULT 10000,
  last_roll_json TEXT NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tycoon_tiles (
  tile_index INTEGER PRIMARY KEY CHECK (tile_index >= 0 AND tile_index < 40),
  owner_id BIGINT NULL REFERENCES public.tycoon_players(user_id) ON DELETE SET NULL,
  building_level INTEGER NOT NULL DEFAULT 0 CHECK (building_level >= 0 AND building_level <= 3),
  is_festival BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tycoon_events (
  id BIGSERIAL PRIMARY KEY,
  actor_id BIGINT NOT NULL,
  actor_name TEXT NOT NULL DEFAULT '',
  actor_emoji TEXT NOT NULL DEFAULT '🎲',
  event_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tycoon_players_net_worth
  ON public.tycoon_players (net_worth DESC, cash DESC);

CREATE INDEX IF NOT EXISTS idx_tycoon_tiles_owner
  ON public.tycoon_tiles (owner_id);

-- Seed all 40 board tiles idempotently
INSERT INTO public.tycoon_tiles (tile_index, owner_id, building_level, is_festival)
SELECT gs, NULL, 0, FALSE
FROM generate_series(0, 39) AS gs
ON CONFLICT (tile_index) DO NOTHING;

-- Enable Row-Level Read & Supabase Realtime Publication
ALTER TABLE public.tycoon_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tycoon_tiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tycoon_events ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'tycoon_players' AND policyname = 'Public read tycoon_players'
  ) THEN
    CREATE POLICY "Public read tycoon_players" ON public.tycoon_players FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'tycoon_tiles' AND policyname = 'Public read tycoon_tiles'
  ) THEN
    CREATE POLICY "Public read tycoon_tiles" ON public.tycoon_tiles FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'tycoon_events' AND policyname = 'Public read tycoon_events'
  ) THEN
    CREATE POLICY "Public read tycoon_events" ON public.tycoon_events FOR SELECT USING (true);
  END IF;
END $$;

ALTER PUBLICATION supabase_realtime ADD TABLE public.tycoon_players;
ALTER PUBLICATION supabase_realtime ADD TABLE public.tycoon_tiles;
ALTER PUBLICATION supabase_realtime ADD TABLE public.tycoon_events;
