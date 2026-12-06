// Wild Willows — stations (shared definitions)
//
// Every biome has a station: an existing, basic building the caretaker finds
// already standing when the biome opens, and grows over three tiers. The meadow's
// is the Meadow Ecology Center, in the rows the meadow grew south. (The home is
// not a station: it keeps its own four tracks in server/home.ts.)
//
// This module is the one description of what each station IS at each tier: the
// interior floor plan, the things inside it to use, and what the next tier costs.
// Both halves of the game read it, the way src/homePlan.ts is read: the server
// charges and gates upgrades from it (UpgradeStation), the client draws the
// interior and the station menu from it. Where each station stands outside, and
// its footprint at each tier, is geometry and lives in src/structures.ts.
//
// TIER 1 IS NEVER STORED. `player.stations[biome]` is written only when a tier is
// bought, so a missing entry means Tier 1 for any open biome. Every save that had
// a biome open before stations existed therefore has its station at Tier 1 with
// no migration — the same rule the home's named abilities follow.
//
// The words (names, what each tier looks like, what each fixture is) live in the
// catalogs under panels.stations.*, so they translate like everything else.
//
// PURE MODULE — no database, no Phaser.

import type { PlanDef } from './homePlan';
import { STATION_BIOMES, isStationBiome, type StationBiome, type StationTier } from './structures';

export { STATION_BIOMES, isStationBiome, type StationBiome, type StationTier };

/** Something inside a station to walk up to and use. Placed relative to one room
 *  of the tier's plan, in that room's floor tiles, so it stays put when a later
 *  tier adds rooms around it. */
export interface FixtureDef {
	id: string;
	/** Room id within the tier's plan. */
	room: string;
	dx: number;
	dy: number;
	/** Habitat-object sprite it is drawn with (`obj-` texture prefix). */
	shape: string;
	/** What using it does: open a lesson (Phase 6 onward), or one of the station's
	 *  own functions (the observation board, …). */
	kind: 'lesson' | 'function';
}

/** What it takes to reach a tier. Read against the station's own biome. */
export interface TierGate {
	minHealth: number;
	/** Animals of this biome that have returned. */
	animals?: number;
}

export interface TierDef {
	tier: StationTier;
	plan: PlanDef;
	/** Everything inside at this tier, earlier tiers' fixtures included. */
	fixtures: FixtureDef[];
	/** Cost to buy THIS tier. Tier 1 is free and has none. */
	materials?: Record<string, number>;
	gate?: TierGate;
	/** Things the station builds for itself when this tier is bought, and keeps
	 *  at every tier after (so Tier 3 lists Tier 2's builds too). Each is a real
	 *  placement of a `stationMade` habitat object, written by UpgradeStation: a
	 *  chest inside, or a collector out in the yard. */
	builds?: StationBuild[];
}

export interface StationBuild {
	objectId: string;
	/** 'inside' stands in a room of the tier's plan; 'yard' stands on the station's
	 *  own grounds outside, on the tile stationYard() names (src/structures.ts). */
	where: 'inside' | 'yard';
	room?: string;
	dx?: number;
	dy?: number;
}

export interface StationDef {
	biome: StationBiome;
	/** Interior colors: plank floor and walls, as the room painter reads them. */
	paint: { floor: string; wall: string; accent: string; rug: string };
	tiers: [TierDef, TierDef, TierDef];
}

/**
 * The stations that are built and drawn. A station not listed here would keep
 * its definition and its reserved grounds but not appear in the world, nor be
 * entered or upgraded: the switch a station that is not ready yet sits behind.
 */
export const LIVE_STATIONS: readonly StationBiome[] = ['meadow', 'forest', 'wetland', 'desert', 'alpine', 'coastal'];

export const isLiveStation = (biome: string): biome is StationBiome =>
	(LIVE_STATIONS as readonly string[]).includes(biome);

const T2_GATE: TierGate = { minHealth: 45 };
const T3_GATE: TierGate = { minHealth: 75, animals: 15 };

const fx = (
	id: string,
	room: string,
	dx: number,
	dy: number,
	shape: string,
	kind: FixtureDef['kind'] = 'lesson',
): FixtureDef => ({ id, room, dx, dy, shape, kind });

// ---------------------------------------------------------- Old Hollow Forest
// The Wildlife Observatory: a plank lookout that becomes a timber tower and then
// a research building with a rooftop deck.
const OBSERVATORY_T1 = [fx('track-plate', 'main', 1, 1, 'logtable'), fx('forest-layers', 'main', 5, 1, 'stand')];
const OBSERVATORY_T2 = [
	...OBSERVATORY_T1,
	fx('food-web-table', 'main', 3, 3, 'table'),
	fx('decomposition-shelf', 'main', 6, 4, 'mushroomshelf'),
	fx('observation-board', 'records', 2, 0, 'findsboard', 'function'),
	fx('clue-cards', 'records', 1, 2, 'bookshelf'),
];
const OBSERVATORY_T3 = [
	...OBSERVATORY_T2,
	fx('research-desk', 'research', 1, 1, 'table'),
	fx('night-scope', 'research', 4, 1, 'telescope'),
	fx('caching-diorama', 'research', 2, 3, 'acorncache'),
];

/** A plan with a single room. */
const oneRoom = (w: number, h: number): PlanDef => ({ inner: { w, h } });

export const STATIONS: Record<StationBiome, StationDef> = {
	// The Meadow Ecology Center: a small cedar field hut, then a cedar nature center under
	// a living roof, then the center with solar panels and a glass greenhouse.
	meadow: station(
		'meadow',
		{ floor: '#c8a170', wall: '#7a4a36', accent: '#e0b54a', rug: '#9cae5a' },
		['seeds', 'Seed Room'],
		['greenhouse', 'Greenhouse'],
		{
			t1: [fx('pollinator-board', 'main', 1, 1, 'pressedflowers'), fx('seed-table', 'main', 5, 1, 'logtable')],
			t2: [
				fx('soil-core', 'main', 3, 3, 'sandgarden'),
				fx('grassland-food-web', 'main', 6, 4, 'findsboard'),
				fx('bee-hotel', 'seeds', 2, 0, 'insecthotel'),
			],
			t3: [
				fx('monarch-map', 'greenhouse', 1, 1, 'paperbutterflies'),
				fx('fire-model', 'greenhouse', 4, 1, 'table'),
				fx('burrow-diorama', 'greenhouse', 2, 3, 'marshterrarium'),
			],
			m2: { branches: 18, fiber: 14, wildflowers: 10 },
			m3: { stones: 20, branches: 16, fiber: 16, seeds: 14 },
		},
	),
	forest: {
		biome: 'forest',
		paint: { floor: '#b48a5a', wall: '#5c4630', accent: '#7aa05a', rug: '#6f8f4e' },
		tiers: [
			{ tier: 1, plan: oneRoom(8, 6), fixtures: OBSERVATORY_T1 },
			{
				tier: 2,
				plan: {
					inner: { w: 15, h: 7 },
					rooms: [
						{ id: 'main', name: 'Lookout', x: 0, y: 0, w: 9, h: 7 },
						{ id: 'records', name: 'Records Room', x: 10, y: 0, w: 5, h: 5 },
					],
					doors: [{ x: 9, y: 2 }],
				},
				fixtures: OBSERVATORY_T2,
				materials: { branches: 20, bark: 12, stones: 8 },
				gate: T2_GATE,
			},
			{
				tier: 3,
				plan: {
					inner: { w: 16, h: 12 },
					rooms: [
						{ id: 'main', name: 'Lookout', x: 0, y: 0, w: 9, h: 8 },
						{ id: 'records', name: 'Records Room', x: 10, y: 0, w: 6, h: 5 },
						{ id: 'research', name: 'Research Wing', x: 10, y: 6, w: 6, h: 6 },
					],
					doors: [
						{ x: 9, y: 2 },
						{ x: 9, y: 7 },
					],
				},
				fixtures: OBSERVATORY_T3,
				materials: { bark: 20, pinecones: 12, moss: 10, clay: 8 },
				gate: T3_GATE,
			},
		],
	},
	wetland: station(
		'wetland',
		{ floor: '#a8946a', wall: '#55604a', accent: '#6aa884', rug: '#5d8f74' },
		['lab', 'Lab'],
		['court', 'Boardwalk Room'],
		{
			t1: [fx('sample-jars', 'main', 1, 1, 'bottlerack'), fx('reed-bed-model', 'main', 5, 1, 'marshterrarium')],
			t2: [
				fx('water-bench', 'main', 3, 3, 'table'),
				fx('pond-web', 'main', 6, 4, 'logtable'),
				fx('water-monitor', 'lab', 2, 0, 'pebblefountain', 'function'),
			],
			t3: [
				fx('water-cycle-model', 'court', 1, 1, 'aquarium'),
				fx('filtration-experiment', 'court', 4, 1, 'potrow'),
				fx('habitat-compare', 'court', 2, 3, 'stand'),
			],
			m2: { reeds: 18, clay: 10, fiber: 10 },
			m3: { mud: 16, reeds: 20, 'clean-water': 10, branches: 12 },
		},
	),
	desert: station(
		'desert',
		{ floor: '#d8b98a', wall: '#9a6a44', accent: '#e08a3c', rug: '#c9763a' },
		['lab', 'Storeroom'],
		['wing', 'Field Room'],
		{
			t1: [fx('shade-thermometers', 'main', 1, 1, 'sundial'), fx('adaptation-shelf', 'main', 5, 1, 'cactuspot')],
			t2: [
				fx('erosion-tray', 'main', 3, 3, 'sandgarden'),
				fx('who-uses-what', 'main', 6, 4, 'clayurn'),
				fx('shade-survey', 'lab', 2, 0, 'starchart', 'function'),
			],
			t3: [
				fx('pollination-puzzle', 'wing', 1, 1, 'pressedflowers'),
				fx('camouflage-board', 'wing', 4, 1, 'fossilplaque'),
				fx('disturbance-model', 'wing', 2, 3, 'table'),
				fx('seed-library', 'wing', 4, 4, 'bookshelf', 'function'),
			],
			m2: { stones: 18, clay: 12, sand: 16 },
			m3: { sand: 24, clay: 16, geode: 6, branches: 10 },
		},
	),
	alpine: station(
		'alpine',
		{ floor: '#a99a84', wall: '#6f6a62', accent: '#a6ad93', rug: '#8a9478' },
		['gear', 'Gear Room'],
		['upper', 'Upper Room'],
		{
			t1: [fx('elevation-model', 'main', 1, 1, 'summitmap'), fx('refuge-logbook', 'main', 5, 1, 'stand')],
			t2: [fx('microclimate-station', 'main', 3, 3, 'windchime'), fx('snowpack-core', 'main', 6, 4, 'snowglobe')],
			t3: [
				fx('bands-diorama', 'upper', 1, 1, 'table'),
				fx('survival-specimens', 'upper', 4, 1, 'geodeslice'),
				fx('warming-model', 'upper', 2, 3, 'logtable'),
			],
			m2: { stones: 22, moss: 10, branches: 12 },
			m3: { stones: 28, 'quartz-crystal': 6, obsidian: 6, moss: 12 },
			// Tier 2's Gear Room: a built-in chest, linked like every other.
			b2: [{ objectId: 'gear-lockers', where: 'inside', room: 'gear', dx: 2, dy: 2 }],
			// Tier 3's Meltwater Cistern, out in the station's yard.
			b3: [{ objectId: 'meltwater-cistern', where: 'yard' }],
		},
	),
	coastal: station(
		'coastal',
		{ floor: '#cdb98e', wall: '#6e7f86', accent: '#e8d9a8', rug: '#7fa3ad' },
		['lab', 'Lab'],
		['marine', 'Marine Room'],
		{
			t1: [fx('shell-table', 'main', 1, 1, 'driftwoodshelf'), fx('wrack-line-board', 'main', 5, 1, 'netdrape')],
			t2: [
				fx('tide-model', 'main', 3, 3, 'birdbath'),
				fx('shorebird-scope', 'main', 6, 4, 'telescope'),
				fx('offshore-deck', 'lab', 2, 0, 'modelboat', 'function'),
			],
			t3: [
				fx('touch-table', 'marine', 1, 1, 'aquarium'),
				fx('migration-map', 'marine', 4, 1, 'shellgarland'),
				fx('dune-to-sea-model', 'marine', 2, 3, 'sandgarden'),
			],
			m2: { driftwood: 20, shells: 12, sand: 12 },
			m3: { driftwood: 26, 'sea-glass': 10, shells: 16, kelp: 10 },
			// Tier 3's Wrack Rack, out in the yard: kelp after a storm.
			b3: [{ objectId: 'wrack-rack', where: 'yard' }],
		},
	),
};

/**
 * One station from its pieces. Every station shares the Observatory's growth:
 * one room at Tier 1; a second, smaller room through a doorway at Tier 2; a
 * third, a wing below the second, at Tier 3. Only the rooms' names and what
 * stands in them differ, so a station is defined by its fixtures.
 */
function station(
	biome: StationBiome,
	paint: StationDef['paint'],
	side: [string, string],
	wing: [string, string],
	p: {
		t1: FixtureDef[];
		t2: FixtureDef[];
		t3: FixtureDef[];
		m2: Record<string, number>;
		m3: Record<string, number>;
		b2?: StationBuild[];
		b3?: StationBuild[];
	},
): StationDef {
	const t1 = p.t1;
	const t2 = [...t1, ...p.t2];
	const t3 = [...t2, ...p.t3];
	return {
		biome,
		paint,
		tiers: [
			{ tier: 1, plan: oneRoom(8, 6), fixtures: t1 },
			{
				tier: 2,
				plan: {
					inner: { w: 15, h: 7 },
					rooms: [
						{ id: 'main', name: 'Main Room', x: 0, y: 0, w: 9, h: 7 },
						{ id: side[0], name: side[1], x: 10, y: 0, w: 5, h: 5 },
					],
					doors: [{ x: 9, y: 2 }],
				},
				fixtures: t2,
				materials: p.m2,
				gate: T2_GATE,
				builds: p.b2,
			},
			{
				tier: 3,
				plan: {
					inner: { w: 16, h: 12 },
					rooms: [
						{ id: 'main', name: 'Main Room', x: 0, y: 0, w: 9, h: 8 },
						{ id: side[0], name: side[1], x: 10, y: 0, w: 6, h: 5 },
						{ id: wing[0], name: wing[1], x: 10, y: 6, w: 6, h: 6 },
					],
					doors: [
						{ x: 9, y: 2 },
						{ x: 9, y: 7 },
					],
				},
				fixtures: t3,
				materials: p.m3,
				gate: T3_GATE,
				builds: [...(p.b2 || []), ...(p.b3 || [])],
			},
		],
	};
}

export const MAX_STATION_TIER = 3;

/**
 * A station's current tier for this save: what was bought, or 1 once its biome
 * is open, or 0 while it is still locked.
 *
 * `player` is the shape both halves hold: the server's row and the client's
 * snapshot both carry `stations` and `unlockedBiomes`.
 */
export function stationTier(
	player: { stations?: Partial<Record<string, number>>; unlockedBiomes?: string[] } | null | undefined,
	biome: string,
): number {
	if (!isStationBiome(biome)) return 0;
	if (!(player?.unlockedBiomes || []).includes(biome)) return 0;
	const bought = Number(player?.stations?.[biome]) || 0;
	return Math.min(MAX_STATION_TIER, Math.max(1, Math.floor(bought)));
}

/** The definition of one tier, clamped into 1..3. */
export function tierDef(biome: StationBiome, tier: number): TierDef {
	return STATIONS[biome].tiers[Math.min(MAX_STATION_TIER, Math.max(1, Math.floor(tier))) - 1];
}

/** The fixtures a tier ADDS — what the station menu previews as "Tier N adds". */
export function fixturesAddedAt(biome: StationBiome, tier: number): FixtureDef[] {
	const now = tierDef(biome, tier).fixtures;
	if (tier <= 1) return now;
	const before = new Set(tierDef(biome, tier - 1).fixtures.map((f) => f.id));
	return now.filter((f) => !before.has(f.id));
}

/**
 * Whether the next tier is within reach, and if not, what is missing — measured
 * against the station's own biome. Materials are a separate question (they are
 * spent from the basket and linked chests, which only the caller can see).
 */
export function gateMet(
	gate: TierGate | undefined,
	biome: { health?: number; returnedCount?: number } | null | undefined,
): boolean {
	if (!gate) return true;
	if ((biome?.health || 0) < gate.minHealth) return false;
	if (gate.animals && (biome?.returnedCount || 0) < gate.animals) return false;
	return true;
}

// -------------------------------------------------------------- interior areas

/** The station biome an interior area belongs to: `station-forest` → 'forest'. */
export function stationAreaBiome(area: string | null | undefined): StationBiome | null {
	const m = /^station-([a-z]+)$/.exec(String(area || ''));
	return m && isStationBiome(m[1]) ? m[1] : null;
}

/** The interior area id of a station. */
export const stationArea = (biome: StationBiome): string => `station-${biome}`;

// ---------------------------------------------------------------- Seed Library

/** Tier of the Desert Field Station whose Seed Library makes desert natives free of seed. */
export const SEED_LIBRARY_TIER = 3;

/**
 * What planting `def` in `area` costs this save.
 *
 * The plant's own cost, except in Redstone Scrubland once the Desert Field
 * Station has its Seed Library (Tier 3): a desert native grown from seed no
 * longer costs any seeds, because handing out native seed is what a seed
 * library is for. Everything else in the cost (sand, cactus fruit) still
 * applies. The server charges this (Plant) and refunds what was actually paid
 * when a planting is dug up; the client's plant menu quotes the same function.
 */
export function plantCostFor(
	def: { plantable?: boolean; plantCost?: Record<string, number> } | null | undefined,
	player: { stations?: Partial<Record<string, number>>; unlockedBiomes?: string[] } | null | undefined,
	area: string,
): Record<string, number> {
	const cost = { ...(def?.plantCost || {}) };
	if (area === 'desert' && def?.plantable && stationTier(player, 'desert') >= SEED_LIBRARY_TIER) delete cost.seeds;
	return cost;
}
