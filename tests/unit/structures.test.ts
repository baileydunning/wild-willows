import { describe, it, expect } from 'vitest';
import {
	PLACES,
	SCENERY_WATER,
	SPECIMENS,
	STATION_BIOMES,
	STATION_SITES,
	STATION_TIERS,
	isSceneryWater,
	onReservedTile,
	onStationGrounds,
	placeById,
	specimenById,
	stationBlocksAt,
	stationSiteOf,
	type TileRect,
} from '../../src/structures';
import narrativeEn from '../../src/i18n/en/narrative.json';
import narrativeEs from '../../src/i18n/es/narrative.json';
import {
	TILE,
	canPlaceAt,
	computeNodeLayout,
	dimsOf,
	keepClear,
	nearGate,
	type PlaceContext,
} from '../../src/game/worldRules';
import biomesData from '../../data/biomes.json';
import type { BiomeDef } from '../../src/types';

// The real definitions, not a stand-in: what this file protects is that the
// station sites fit the grids the game actually ships.
const biomes = biomesData.records as unknown as BiomeDef[];

const tiles = (r: TileRect) => {
	const out: { x: number; y: number }[] = [];
	for (let x = r.x0; x <= r.x1; x++) for (let y = r.y0; y <= r.y1; y++) out.push({ x, y });
	return out;
};
const inside = (inner: TileRect, outer: TileRect) =>
	inner.x0 >= outer.x0 && inner.x1 <= outer.x1 && inner.y0 >= outer.y0 && inner.y1 <= outer.y1;

describe('biome sizes after the expansion', () => {
	it('every biome has 44x26 of land, the meadow being the reference', () => {
		for (const b of biomes) {
			const d = dimsOf(b.id, biomes);
			expect(d.landRight, b.id).toBe(44);
			expect(d.baseRows, b.id).toBe(26);
		}
	});

	it('Pelican Shore keeps its 10 ocean columns beyond the land', () => {
		const d = dimsOf('coastal', biomes);
		expect(d.cols).toBe(54);
		expect(d.cols - d.landRight).toBe(10);
	});

	it('Graywind Heights keeps its mountain band above the playable rows', () => {
		const d = dimsOf('alpine', biomes);
		expect(d.playTop).toBe(8);
		expect(d.rows).toBe(34);
	});
});

describe('station sites', () => {
	it('exist for exactly the five biomes past the meadow', () => {
		expect([...STATION_BIOMES].sort()).toEqual(['alpine', 'coastal', 'desert', 'forest', 'wetland']);
		expect(stationSiteOf('meadow')).toBeNull();
		expect(stationSiteOf('home')).toBeNull();
		expect(stationSiteOf('tent-forest')).toBeNull();
	});

	it.each(STATION_BIOMES)('%s: grounds sit wholly in land added by the expansion', (area) => {
		const d = dimsOf(area, biomes);
		const g = STATION_SITES[area].grounds;
		// Columns 0..29 were the whole biome before; nothing a save holds can be
		// standing east of them.
		expect(g.x0).toBeGreaterThanOrEqual(30);
		expect(g.x1).toBeLessThanOrEqual(d.landRight - 2);
		expect(g.y0).toBeGreaterThanOrEqual(d.playTop + 1);
		expect(g.y1).toBeLessThanOrEqual(d.rows - 2);
	});

	it.each(STATION_BIOMES)('%s: grounds stay clear of the trail gates', (area) => {
		const d = dimsOf(area, biomes);
		for (const t of tiles(STATION_SITES[area].grounds)) {
			expect(nearGate(t.x, t.y, d), `${area} ${t.x},${t.y}`).toBe(false);
			expect(Math.abs(t.y - d.gateY)).toBeGreaterThan(2);
		}
	});

	it.each(STATION_BIOMES)('%s: each tier grows out of the one before, inside the grounds', (area) => {
		const s = STATION_SITES[area];
		for (const tier of STATION_TIERS) expect(inside(s.footprint[tier], s.grounds)).toBe(true);
		expect(inside(s.footprint[1], s.footprint[2])).toBe(true);
		expect(inside(s.footprint[2], s.footprint[3])).toBe(true);
	});

	it.each(STATION_BIOMES)('%s: the door is on the grounds and below every tier', (area) => {
		const s = STATION_SITES[area];
		expect(onStationGrounds(area, s.door.x, s.door.y)).toBe(true);
		for (const tier of STATION_TIERS) expect(s.door.y).toBeGreaterThan(s.footprint[tier].y1);
	});
});

describe('onStationGrounds and stationBlocksAt', () => {
	it('answers per tile, per area', () => {
		const g = STATION_SITES.forest.grounds;
		expect(onStationGrounds('forest', g.x0, g.y0)).toBe(true);
		expect(onStationGrounds('forest', g.x1, g.y1)).toBe(true);
		expect(onStationGrounds('forest', g.x0 - 1, g.y0)).toBe(false);
		// the same tile in an area whose station stands somewhere else
		expect(onStationGrounds('meadow', g.x0, g.y0)).toBe(false);
	});

	it('blocks only the footprint of the tier that is standing', () => {
		const s = STATION_SITES.desert;
		const t1 = s.footprint[1];
		const t3 = s.footprint[3];
		const px = (x: number) => x * TILE + TILE / 2;
		expect(stationBlocksAt('desert', 1, px(t1.x0), px(t1.y0))).toBe(true);
		// a corner the Tier 3 building covers but Tier 1 does not
		expect(stationBlocksAt('desert', 1, px(t3.x0), px(t3.y1))).toBe(false);
		expect(stationBlocksAt('desert', 3, px(t3.x0), px(t3.y1))).toBe(true);
		// a locked area has nothing standing in it
		expect(stationBlocksAt('desert', 0, px(t1.x0), px(t1.y0))).toBe(false);
	});
});

describe('the rules that read the grounds', () => {
	it.each(STATION_BIOMES)('%s: nothing can be placed or shaped on the grounds', (area) => {
		const ctx: PlaceContext = {
			area,
			indoors: false,
			dims: dimsOf(area, biomes),
			room: null,
			homeSpace: 1,
			activeObjectId: 'willow',
			activeDef: {},
			occupantIdAt: () => undefined,
			isWater: () => false,
		};
		for (const t of tiles(STATION_SITES[area].grounds)) {
			expect(canPlaceAt(t.x, t.y, ctx)).toBe(false);
			expect(canPlaceAt(t.x, t.y, ctx, true)).toBe(false);
		}
		// ...while the land just west of the grounds is still open
		const g = STATION_SITES[area].grounds;
		expect(canPlaceAt(g.x0 - 2, g.y1, ctx)).toBe(true);
	});

	it.each(STATION_BIOMES)('%s: no gather node ever spawns on the grounds', (area) => {
		const def = biomes.find((b) => b.id === area)!;
		for (let seed = 0; seed < 25; seed++) {
			const nodes = computeNodeLayout({
				area,
				dims: dimsOf(area, biomes),
				resources: def.resources || [],
				nodeSeed: `w_test${seed}-${area}-nodes`,
				occupied: new Set(),
				weatherResourceId: 'rainwater',
				weatherSeed: `w_test${seed}:${area}:wx:rain`,
			});
			for (const n of nodes) expect(onStationGrounds(area, n.tx, n.ty), `${area} ${n.id}`).toBe(false);
		}
	});

	it('keepClear covers the meadow camp and the station grounds, nothing else', () => {
		const g = STATION_SITES.coastal.grounds;
		expect(keepClear('coastal', g.x0, g.y0)).toBe(true);
		expect(keepClear('meadow', 21, 4)).toBe(true);
		expect(keepClear('coastal', 5, 5)).toBe(false);
	});
});

// ---------------------------------------------------------- places, specimens

type Spot = { id: string; area: string; x: number; y: number };
const spots: Spot[] = [...PLACES, ...SPECIMENS];

describe('places and specimens', () => {
	it('have unique ids, and every station area has some of each', () => {
		const ids = spots.map((s) => s.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const area of STATION_BIOMES) {
			expect(PLACES.filter((p) => p.area === area).length, area).toBeGreaterThanOrEqual(6);
			expect(SPECIMENS.filter((s) => s.area === area).length, area).toBe(5);
		}
		expect(placeById('nurse-log')?.area).toBe('forest');
		expect(specimenById('owl-pellet')?.area).toBe('forest');
	});

	it.each(spots)('$id sits in new land, off the grounds, the gates and the water', (s) => {
		const d = dimsOf(s.area, biomes);
		expect(s.x).toBeGreaterThanOrEqual(30);
		expect(s.x).toBeLessThanOrEqual(d.landRight - 2);
		expect(s.y).toBeGreaterThanOrEqual(d.playTop + 1);
		expect(s.y).toBeLessThanOrEqual(d.rows - 2);
		expect(onStationGrounds(s.area, s.x, s.y)).toBe(false);
		expect(nearGate(s.x, s.y, d)).toBe(false);
		expect(isSceneryWater(s.area, s.x, s.y)).toBe(false);
	});

	it('never share a tile', () => {
		const keys = spots.map((s) => `${s.area}:${s.x},${s.y}`);
		expect(new Set(keys).size).toBe(keys.length);
	});

	it('every one has a name and a note in English and Spanish', () => {
		const en = narrativeEn as any;
		const es = narrativeEs as any;
		for (const p of PLACES) {
			for (const cat of [en, es]) {
				expect(cat.places?.[p.id]?.name, p.id).toBeTruthy();
				expect(cat.places?.[p.id]?.text, p.id).toBeTruthy();
			}
		}
		for (const s of SPECIMENS) {
			for (const cat of [en, es]) {
				expect(cat.specimens?.[s.id]?.name, s.id).toBeTruthy();
				expect(cat.specimens?.[s.id]?.text, s.id).toBeTruthy();
			}
		}
		// and nothing in the catalogs that the data no longer has
		expect(Object.keys(en.places).sort()).toEqual(PLACES.map((p) => p.id).sort());
		expect(Object.keys(en.specimens).sort()).toEqual(SPECIMENS.map((s) => s.id).sort());
	});

	it('every one names a source with a link', () => {
		for (const s of [...PLACES, ...SPECIMENS]) {
			expect(s.source.name, s.id).toBeTruthy();
			expect(s.source.url, s.id).toMatch(/^https:\/\//);
		}
	});

	it('solid places and specimens are reserved; walk-on places are not', () => {
		for (const p of PLACES) expect(onReservedTile(p.area, p.x, p.y), p.id).toBe(p.solid);
		for (const s of SPECIMENS) expect(onReservedTile(s.area, s.x, s.y), s.id).toBe(true);
	});

	it('scenery water stays clear of the grounds and the gates', () => {
		for (const [area, cells] of Object.entries(SCENERY_WATER)) {
			const d = dimsOf(area, biomes);
			for (const c of cells!) {
				expect(onStationGrounds(area, c.x, c.y)).toBe(false);
				expect(nearGate(c.x, c.y, d)).toBe(false);
				expect(c.x).toBeGreaterThanOrEqual(30);
			}
		}
	});
});

describe('everything can be walked up to from the west gate', () => {
	// A breadth-first walk over the tiles a caretaker can stand on: inside the
	// land, not scenery water, not a solid place, not a Tier 3 station footprint
	// (the largest it will ever be). Anything to find has to be standing-distance
	// from one of those tiles, and every station door has to be one.
	it.each(STATION_BIOMES)('%s', (area) => {
		const d = dimsOf(area, biomes);
		const t3 = STATION_SITES[area].footprint[3];
		const blocked = (x: number, y: number) =>
			x < 1 ||
			x > d.landRight - 2 ||
			y < d.playTop + 1 ||
			y > d.rows - 2 ||
			isSceneryWater(area, x, y) ||
			PLACES.some((p) => p.area === area && p.solid && p.x === x && p.y === y) ||
			(x >= t3.x0 && x <= t3.x1 && y >= t3.y0 && y <= t3.y1);
		const start = { x: 2, y: Math.round(d.gateY) };
		const seen = new Set([`${start.x},${start.y}`]);
		const queue = [start];
		while (queue.length) {
			const c = queue.shift()!;
			for (const [dx, dy] of [
				[1, 0],
				[-1, 0],
				[0, 1],
				[0, -1],
			]) {
				const n = { x: c.x + dx, y: c.y + dy };
				const k = `${n.x},${n.y}`;
				if (seen.has(k) || blocked(n.x, n.y)) continue;
				seen.add(k);
				queue.push(n);
			}
		}
		const standable = (x: number, y: number) => seen.has(`${x},${y}`);
		const besideStandable = (x: number, y: number) => {
			for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (standable(x + dx, y + dy)) return true;
			return false;
		};
		for (const s of spots.filter((sp) => sp.area === area)) expect(besideStandable(s.x, s.y), s.id).toBe(true);
		const door = STATION_SITES[area].door;
		expect(standable(door.x, door.y), 'station door').toBe(true);
	});
});
