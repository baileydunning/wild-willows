// Wild Willows — stations (shared definitions)
//
// Each of the five biomes past the meadow has a station: an existing, basic
// building the caretaker finds already standing when the biome opens, and grows
// over three tiers. (The meadow's is the home, which keeps its own four tracks in
// server/home.ts and is deliberately not a tiered station.)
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
}

export interface StationDef {
	biome: StationBiome;
	/** Interior colors: plank floor and walls, as the room painter reads them. */
	paint: { floor: string; wall: string; accent: string; rug: string };
	tiers: [TierDef, TierDef, TierDef];
}

/**
 * The stations that are built and drawn. A station not listed here keeps its
 * definition and its reserved grounds but does not appear in the world and
 * cannot be entered or upgraded yet; Phase 4 of the update adds the other four.
 */
export const LIVE_STATIONS: readonly StationBiome[] = ['forest'];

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
	// The other four stations keep a plain plan until their phase fills them in.
	wetland: placeholder(
		'wetland',
		{ reeds: 18, clay: 10, fiber: 10 },
		{ mud: 16, reeds: 20, 'clean-water': 10, branches: 12 },
	),
	desert: placeholder('desert', { stones: 18, clay: 12, sand: 16 }, { sand: 24, clay: 16, geode: 6, branches: 10 }),
	alpine: placeholder(
		'alpine',
		{ stones: 22, moss: 10, branches: 12 },
		{ stones: 28, 'quartz-crystal': 6, obsidian: 6, moss: 12 },
	),
	coastal: placeholder(
		'coastal',
		{ driftwood: 20, shells: 12, sand: 12 },
		{ driftwood: 26, 'sea-glass': 10, shells: 16, kelp: 10 },
	),
};

function placeholder(biome: StationBiome, t2: Record<string, number>, t3: Record<string, number>): StationDef {
	return {
		biome,
		paint: { floor: '#b9a07a', wall: '#6d5a42', accent: '#9ab07a', rug: '#7f9a62' },
		tiers: [
			{ tier: 1, plan: oneRoom(8, 6), fixtures: [] },
			{ tier: 2, plan: oneRoom(12, 7), fixtures: [], materials: t2, gate: T2_GATE },
			{ tier: 3, plan: oneRoom(14, 9), fixtures: [], materials: t3, gate: T3_GATE },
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
