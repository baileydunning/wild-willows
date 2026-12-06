import { describe, it, expect } from 'vitest';
import {
	LIVE_STATIONS,
	MAX_STATION_TIER,
	STATIONS,
	STATION_BIOMES,
	fixturesAddedAt,
	gateMet,
	stationArea,
	stationAreaBiome,
	stationTier,
	tierDef,
} from '../../src/stations';
import { isFloorTile, isOpening, layoutOf } from '../../src/homePlan';
import { AREA_ORDER, OUT_H, OUT_W, dimsOf, isIndoorArea, spawnFor } from '../../src/game/worldRules';
import { arrivalKind } from '../../src/game/interactions';
import { STATION_SITES } from '../../src/structures';
import biomesData from '../../data/biomes.json';
import narrativeEn from '../../src/i18n/en/panels.json';
import narrativeEs from '../../src/i18n/es/panels.json';
import type { BiomeDef } from '../../src/types';

const biomes = biomesData.records as unknown as BiomeDef[];

describe('stationTier', () => {
	it('is 0 while the biome is locked, whatever was bought', () => {
		expect(stationTier({ unlockedBiomes: ['meadow'], stations: { forest: 3 } }, 'forest')).toBe(0);
	});
	it('is 1 for an open biome with nothing bought — Tier 1 is never stored', () => {
		expect(stationTier({ unlockedBiomes: ['meadow', 'forest'] }, 'forest')).toBe(1);
		expect(stationTier({ unlockedBiomes: ['meadow', 'forest'], stations: {} }, 'forest')).toBe(1);
	});
	it('reads what was bought, clamped to 1..3', () => {
		const open = ['meadow', 'forest'];
		expect(stationTier({ unlockedBiomes: open, stations: { forest: 2 } }, 'forest')).toBe(2);
		expect(stationTier({ unlockedBiomes: open, stations: { forest: 9 } }, 'forest')).toBe(3);
	});
	it('is 1 for the meadow from the start, and 0 for anything that is not a station biome', () => {
		expect(stationTier({ unlockedBiomes: ['meadow'] }, 'meadow')).toBe(1);
		expect(stationTier({ unlockedBiomes: ['meadow'] }, 'home')).toBe(0);
	});
});

describe('gates and costs', () => {
	it('every station has free Tier 1, then priced and gated Tiers 2 and 3', () => {
		for (const b of STATION_BIOMES) {
			const [t1, t2, t3] = STATIONS[b].tiers;
			expect(t1.materials).toBeUndefined();
			expect(t1.gate).toBeUndefined();
			expect(Object.keys(t2.materials || {}).length).toBeGreaterThan(0);
			expect(Object.keys(t3.materials || {}).length).toBeGreaterThan(0);
			expect(t2.gate?.minHealth).toBe(45);
			expect(t3.gate).toEqual({ minHealth: 75, animals: 15 });
		}
	});

	it('every material a station asks for is a real resource', async () => {
		const resources = (await import('../../data/resources.json')).default.records.map((r: any) => r.id);
		for (const b of STATION_BIOMES)
			for (const t of STATIONS[b].tiers)
				for (const id of Object.keys(t.materials || {})) expect(resources, `${b} T${t.tier} ${id}`).toContain(id);
	});

	it('gateMet reads health and, from Tier 3, animals', () => {
		const t3 = tierDef('forest', 3).gate;
		expect(gateMet(t3, { health: 80, returnedCount: 15 })).toBe(true);
		expect(gateMet(t3, { health: 80, returnedCount: 14 })).toBe(false);
		expect(gateMet(t3, { health: 74, returnedCount: 25 })).toBe(false);
		expect(gateMet(undefined, null)).toBe(true);
	});
});

describe('interiors', () => {
	it.each(STATION_BIOMES)('%s: every tier fits the interior grid and leaves the exit clear', (b) => {
		for (let tier = 1; tier <= MAX_STATION_TIER; tier++) {
			const plan = tierDef(b, tier).plan;
			const layout = layoutOf(plan, OUT_W, OUT_H);
			expect(layout.x0, `T${tier}`).toBeGreaterThanOrEqual(1);
			expect(layout.y0, `T${tier}`).toBeGreaterThanOrEqual(1);
			expect(layout.x1, `T${tier}`).toBeLessThanOrEqual(OUT_W - 2);
			expect(layout.y1 + 1, `T${tier}`).toBeLessThanOrEqual(OUT_H - 1);
		}
	});

	it.each(STATION_BIOMES)('%s: every fixture stands on floor, off doorways and off the exit', (b) => {
		for (let tier = 1; tier <= MAX_STATION_TIER; tier++) {
			const td = tierDef(b, tier);
			const layout = layoutOf(td.plan, OUT_W, OUT_H);
			const seen = new Set<string>();
			for (const f of td.fixtures) {
				const room = layout.rooms.find((r) => r.id === f.room);
				expect(room, `${f.id} room ${f.room} at T${tier}`).toBeTruthy();
				const x = room!.x0 + f.dx;
				const y = room!.y0 + f.dy;
				expect(isFloorTile(layout, x, y), `${f.id} on floor at T${tier}`).toBe(true);
				expect(isOpening(layout, x, y), `${f.id} off doorways`).toBe(false);
				expect(x === layout.doorX && y === layout.doorY, `${f.id} off the exit`).toBe(false);
				expect(seen.has(`${x},${y}`), `${f.id} has a tile to itself`).toBe(false);
				seen.add(`${x},${y}`);
			}
		}
	});

	it('each tier keeps every fixture the tier before had', () => {
		for (const b of STATION_BIOMES)
			for (let tier = 2; tier <= MAX_STATION_TIER; tier++) {
				const now = new Set(tierDef(b, tier).fixtures.map((f) => f.id));
				for (const f of tierDef(b, tier - 1).fixtures) expect(now.has(f.id), `${b} T${tier} keeps ${f.id}`).toBe(true);
			}
	});

	it('fixturesAddedAt lists only what is new at that tier', () => {
		const added = fixturesAddedAt('forest', 2).map((f) => f.id);
		expect(added).toContain('observation-board');
		expect(added).not.toContain('track-plate');
	});

	it('station areas are interiors, and round-trip with their biome', () => {
		expect(stationArea('forest')).toBe('station-forest');
		expect(stationAreaBiome('station-forest')).toBe('forest');
		expect(stationAreaBiome('station-meadow')).toBe('meadow');
		expect(stationAreaBiome('station-home')).toBeNull();
		expect(stationAreaBiome('forest')).toBeNull();
		expect(isIndoorArea('station-forest')).toBe(true);
	});
});

describe('stepping out of a station', () => {
	it('lands on the doorstep, below the door', () => {
		expect(arrivalKind('forest', 'station-forest', AREA_ORDER)).toBe('station-door');
		const p = spawnFor('station-door', dimsOf('forest', biomes), { x: 0, y: 0 }, null, 'forest');
		const door = STATION_SITES.forest.door;
		expect(Math.floor(p.x)).toBe(door.x);
		expect(p.y).toBeGreaterThan(door.y);
	});
});

describe('text', () => {
	it('every live station, tier and fixture has words in English and Spanish', () => {
		for (const cat of [narrativeEn as any, narrativeEs as any]) {
			for (const b of LIVE_STATIONS) {
				expect(cat.stations[b].name).toBeTruthy();
				for (const tier of ['1', '2', '3']) expect(cat.stations[b].tiers[tier], `${b} T${tier}`).toBeTruthy();
				for (const t of STATIONS[b].tiers)
					for (const f of t.fixtures) {
						expect(cat.stations.fixtures[f.id]?.name, f.id).toBeTruthy();
						expect(cat.stations.fixtures[f.id]?.blurb, f.id).toBeTruthy();
					}
			}
		}
	});
});
