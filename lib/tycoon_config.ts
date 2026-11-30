/**
 * Feature flag controlling visibility of the 3D Fitness Tycoon (เกมเศรษฐี) board & UI.
 *
 * Set `NEXT_PUBLIC_ENABLE_TYCOON=true` (or flip the fallback below to `true`) once
 * the board game mechanics and balancing are ready for players.
 */
export const TYCOON_FEATURE_ENABLED =
  process.env.NEXT_PUBLIC_ENABLE_TYCOON === 'true';
