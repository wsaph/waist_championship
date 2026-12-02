import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function resolveTsCandidate(absBase) {
  for (const c of [absBase, `${absBase}.ts`, `${absBase}.tsx`, `${absBase}.js`, path.join(absBase, 'index.ts')]) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return pathToFileURL(c).href;
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    const parentUrl = context.parentURL || '';
    const isWorkspace = parentUrl.startsWith('file:') && !parentUrl.includes('/node_modules/');
    if (isWorkspace && specifier.startsWith('@/')) {
      const sub = specifier.slice(2);
      const base =
        sub.startsWith('engine/') || sub.startsWith('network/') || sub.startsWith('store/') || sub.startsWith('types/')
          ? path.join(repoRoot, 'src', sub)
          : path.join(repoRoot, sub);
      const target = resolveTsCandidate(base);
      if (target) return nextResolve(target, context);
    }
    if (isWorkspace && (specifier.startsWith('./') || specifier.startsWith('../'))) {
      const target = resolveTsCandidate(path.resolve(path.dirname(fileURLToPath(parentUrl)), specifier));
      if (target) return nextResolve(target, context);
    }
    return nextResolve(specifier, context);
  },
});

const {
  HOKKAIDO_SAPPORO_COORDS,
  fetchHokkaidoHybridWeather,
  getBangkokDayPhase,
  getHokkaidoLightingPreset,
  getHokkaidoTimeLabelJst,
  mapHokkaidoWmoWeather,
} = await import('../lib/hokkaido_weather.ts');
const { resolveIslandWeatherTargets } = await import('../festivals/schedule.ts');
const { resolveIslandLightingTarget } = await import('../src/engine/scene/scene_manager.ts');

test('getBangkokDayPhase resolves dawn, day, dusk, and night strictly in Thailand time (UTC+7)', () => {
  assert.equal(getBangkokDayPhase(Date.parse('2026-12-15T06:30:00+07:00')), 'dawn');
  assert.equal(getBangkokDayPhase(Date.parse('2026-12-15T12:15:00+07:00')), 'day');
  assert.equal(getBangkokDayPhase(Date.parse('2026-12-15T17:45:00+07:00')), 'dusk');
  assert.equal(getBangkokDayPhase(Date.parse('2026-12-15T20:00:00+07:00')), 'night');
  assert.equal(getBangkokDayPhase(Date.parse('2026-12-15T02:10:00+07:00')), 'night');
});

test('mapHokkaidoWmoWeather classifies Hokkaido snowfall, blizzard, diamond dust, and cold rain', () => {
  // Light snow in daytime
  const lightSnow = mapHokkaidoWmoWeather(71, 'day', -3, 12, 0.2);
  assert.equal(lightSnow.condition, 'snow');
  assert.equal(lightSnow.emoji, '❄️');

  // Heavy snow code -> blizzard
  const heavySnow = mapHokkaidoWmoWeather(75, 'dusk', -6, 15, 0.8);
  assert.equal(heavySnow.condition, 'blizzard');
  assert.equal(heavySnow.emoji, '🌨️');

  // Light snow + strong Hokkaido gale (>= 28 km/h) -> blizzard
  const windySnow = mapHokkaidoWmoWeather(71, 'night', -4, 32, 0.1);
  assert.equal(windySnow.condition, 'blizzard');

  // Freezing drizzle at <= 1°C -> treated as snow
  const freezingPrecip = mapHokkaidoWmoWeather(61, 'day', 0, 10, 0);
  assert.equal(freezingPrecip.condition, 'snow');

  // Above-freezing rain -> rain
  const coldRain = mapHokkaidoWmoWeather(61, 'day', 6, 10, 0);
  assert.equal(coldRain.condition, 'rain');

  // Sub-zero clear daytime -> Diamond Dust clear
  const subZeroClear = mapHokkaidoWmoWeather(0, 'day', -5, 6, 0);
  assert.equal(subZeroClear.condition, 'clear');
  assert.equal(subZeroClear.emoji, '✨');
});

test('fetchHokkaidoHybridWeather combines Sapporo Open-Meteo metrics with Thailand clock phase', async () => {
  // 18:15 Thailand time = dusk in Thailand (even though Sapporo is 20:15 night!)
  const thaiDuskMs = Date.parse('2026-12-20T18:15:00+07:00');
  let requestedUrl = '';

  const fakeFetch = async (url) => {
    requestedUrl = String(url);
    return {
      ok: true,
      json: async () => ({
        current: {
          temperature_2m: -4.2,
          weather_code: 71,
          snowfall: 0.25,
          wind_speed_10m: 14.4,
        },
      }),
    };
  };

  const snap = await fetchHokkaidoHybridWeather(thaiDuskMs, fakeFetch);
  assert.ok(requestedUrl.includes(String(HOKKAIDO_SAPPORO_COORDS.latitude)));
  assert.ok(requestedUrl.includes(String(HOKKAIDO_SAPPORO_COORDS.longitude)));
  assert.ok(snap);
  assert.equal(snap.dayPhase, 'dusk');
  assert.equal(snap.isDay, true);
  assert.equal(snap.temp, -4);
  assert.equal(snap.windKmh, 14);
  assert.equal(snap.condition, 'snow');
});

test('resolveIslandWeatherTargets computes snow, blizzard fog, diamond dust, and festival overrides', () => {
  const blizzardTargets = resolveIslandWeatherTargets({
    temp: -7,
    windKmh: 35,
    snowfallCm: 0.9,
    isDay: true,
    dayPhase: 'day',
    condition: 'blizzard',
    label: 'พายุหิมะฮอกไกโด',
    emoji: '🌨️',
  });
  assert.equal(blizzardTargets.isSnowing, true);
  assert.equal(blizzardTargets.isBlizzard, true);
  assert.equal(blizzardTargets.isRaining, false);
  assert.ok(blizzardTargets.fogDensity > 0.007);

  const diamondDustTargets = resolveIslandWeatherTargets({
    temp: -3,
    windKmh: 5,
    snowfallCm: 0,
    isDay: true,
    dayPhase: 'day',
    condition: 'clear',
    label: 'ฟ้าใสหนาวจัด (Diamond Dust)',
    emoji: '✨',
  });
  assert.equal(diamondDustTargets.isDiamondDust, true);
  assert.equal(diamondDustTargets.isSnowing, false);

  const festOverride = resolveIslandWeatherTargets(null, {
    skyHex: 0x08122e,
    lightHex: 0xfef3c7,
    hemiIntensity: 0.68,
    dirIntensity: 0.88,
    isRaining: false,
    showNightSky: true,
  });
  assert.equal(festOverride.showNight, true);
  assert.equal(festOverride.isSnowing, false);
});

test('Hokkaido JST Stylized Lighting Presets & Weather Modifier (-20% Key Light, +0.0008 Fog without graying snow)', () => {
  // JST clock windows: day 08:00-14:30 | golden 05:30-08:00 & 14:30-17:00 | cozy_night 17:00-05:30
  assert.equal(getHokkaidoLightingPreset(Date.parse('2026-12-15T06:15:00+09:00')), 'golden');
  assert.equal(getHokkaidoLightingPreset(Date.parse('2026-12-15T11:30:00+09:00')), 'day');
  assert.equal(getHokkaidoLightingPreset(Date.parse('2026-12-15T15:45:00+09:00')), 'golden');
  assert.equal(getHokkaidoLightingPreset(Date.parse('2026-12-15T19:00:00+09:00')), 'cozy_night');
  assert.equal(getHokkaidoLightingPreset(Date.parse('2026-12-15T03:00:00+09:00')), 'cozy_night');
  assert.equal(getHokkaidoTimeLabelJst(Date.parse('2026-12-15T15:45:00+09:00')), '15:45');

  // Clear daytime preset
  const clearDay = resolveIslandLightingTarget({
    weather: { condition: 'clear', snowfallCm: 0 },
    overrideMode: 'auto',
    nowMs: Date.parse('2026-12-15T11:00:00+09:00'),
  });
  assert.equal(clearDay.id, 'day');
  assert.equal(clearDay.keyIntensity, 1.45);
  assert.equal(clearDay.fogDensity, 0.003);
  assert.equal(clearDay.hemiIntensity, 1.15);
  assert.equal(clearDay.weatherModifierApplied, false);

  // Heavy snow / cloudy Weather Modifier -> -20% Key Light & +0.0008 Fog, Hemi untouched
  const blizzardDay = resolveIslandLightingTarget({
    weather: { condition: 'blizzard', snowfallCm: 0.8 },
    overrideMode: 'auto',
    nowMs: Date.parse('2026-12-15T11:00:00+09:00'),
  });
  assert.equal(blizzardDay.id, 'day');
  assert.equal(blizzardDay.weatherModifierApplied, true);
  assert.ok(Math.abs(blizzardDay.keyIntensity - 1.45 * 0.8) < 1e-4);
  assert.ok(Math.abs(blizzardDay.fogDensity - (0.003 + 0.0008)) < 1e-5);
  assert.equal(blizzardDay.hemiIntensity, 1.15, 'Hemi intensity must stay luminous so snow never turns gray');

  // Manual override supersedes JST night clock while still honoring Hokkaido weather modifier
  const forcedGoldenCloudy = resolveIslandLightingTarget({
    weather: { condition: 'cloudy', snowfallCm: 0 },
    overrideMode: 'golden',
    nowMs: Date.parse('2026-12-15T22:00:00+09:00'),
  });
  assert.equal(forcedGoldenCloudy.id, 'golden');
  assert.ok(Math.abs(forcedGoldenCloudy.keyIntensity - 1.7 * 0.8) < 1e-4);
  assert.ok(Math.abs(forcedGoldenCloudy.fogDensity - (0.0032 + 0.0008)) < 1e-5);
  assert.equal(forcedGoldenCloudy.emissiveIntensity, 1.25);
});
