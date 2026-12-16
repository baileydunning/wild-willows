// The fixed scenes the renderer benchmark (src/bench.ts) and the visual tests
// (tests/e2e/visual.spec.ts) run on, kept free of Phaser and the DOM so the
// Playwright specs can import them in Node.

import { stationArea } from './stations';

export type BenchPhase = 'dawn' | 'day' | 'dusk' | 'night';

export interface BenchScene {
	id: string;
	/** Area to stand in: a biome id or a station area. */
	area: string;
	/** Biome to populate first (with BENCH_SEED). Stations are left as they are. */
	populate?: string;
	weather: string;
	season: string;
	time: BenchPhase;
}

/** Fixed populate seed: every run builds the same scene. Change it and every
 *  stored screenshot has to be regenerated. */
export const BENCH_SEED = 'phaser-bench-1';

export const BENCH_SCENES: BenchScene[] = [
	// Bright, busy, everything on screen: the plain cost of the scene.
	{ id: 'meadow-day', area: 'meadow', populate: 'meadow', weather: 'clear', season: 'summer', time: 'day' },
	// The night tint and its light mask (the RenderTexture + BitmapMask path).
	{ id: 'meadow-night', area: 'meadow', populate: 'meadow', weather: 'clear', season: 'summer', time: 'night' },
	// The rain emitter and weather overlay.
	{ id: 'meadow-rain', area: 'meadow', populate: 'meadow', weather: 'rain', season: 'spring', time: 'day' },
	// Snow emitter AND the light mask at once: the heaviest outdoor case.
	{ id: 'meadow-snow-night', area: 'meadow', populate: 'meadow', weather: 'snow', season: 'winter', time: 'night' },
	// Fog overlay at dusk, when the sky glow and light tween are both mid-change.
	{ id: 'meadow-fog-dusk', area: 'meadow', populate: 'meadow', weather: 'fog', season: 'autumn', time: 'dusk' },
	// An interior: walls, furniture, a different camera bound.
	{ id: 'station-meadow', area: stationArea('meadow'), weather: 'clear', season: 'summer', time: 'day' },
];

export const BENCH_STORAGE_KEY = 'ww-bench-last';

/** File name for a result: phaser version, label, date. */
export function benchFileName(r: { phaser: string; label?: string; when: string }): string {
	const label = (r.label || 'device').replace(/[^a-z0-9-]+/gi, '-').toLowerCase();
	return `bench-phaser-${r.phaser}-${label}-${r.when.slice(0, 10)}.json`;
}
