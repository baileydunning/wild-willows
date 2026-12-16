// Wild Willows — station grounds and world structures (shared geometry)
//
// The one description of the fixed things that stand in a biome's new east
// zone: each area's station and the ground reserved around it. Read by both
// halves of the game, the same way src/homePlan.ts is: the server refuses to
// build or shape on reserved ground (PlaceObject, MoveObject, Terraform), and
// the client keeps its placement ghost, gather-node scatter and collision in
// step with it (src/game/worldRules.ts, src/game/WorldScene.ts). Two copies of
// a footprint is two footprints, so this is imported rather than mirrored.
//
// THE GROUNDS ARE RESERVED FROM DAY ONE, AT THEIR FULLEST. A station grows over
// three tiers, and its grounds are sized for the largest one. If the ground
// were only reserved as each tier was bought, an upgrade could land on a path,
// a planter or a pond the player had put there in the meantime — and the only
// honest answers to that are to refuse the upgrade or to move the player's
// work, both worse than never letting anything go there. So nothing is placed,
// planted, dug or flooded on station grounds at any tier, and gather nodes
// keep clear of them.
//
// PATHS ARE THE ONE EXCEPTION. A path is ground rather than a thing standing on
// it, and the reason to build one here is to walk up to the station's door,
// which at Tier 1 sits inside where the Tier 3 building will be. So a path may
// go anywhere on the grounds except under the building as it stands now, its
// sign and the yard tile the station builds on. When an upgrade grows the
// building over a path, the path is lifted and handed back to the caretaker
// (UpgradeStation, server/endpoints-game.ts), which is the honest answer for a
// thing that costs a handful of gravel. See placementReservedAt below.
//
// The five smaller biomes grew eastward to Willow Meadow's 44 columns (see
// data/biomes.json and the decision log in ARCHITECTURE.md), and their stations
// sit east of column 30, on land no save could have built on before. The
// meadow's station came later, on the west side of a meadow saves have been
// building in all along, so the save repair moves anything standing on its
// grounds to the nearest free tile (clearMeadowStationGrounds, server/worlds.ts).
//
// PURE MODULE — no imports from the game, no database, no Phaser.

/** A tile rectangle, inclusive on all four sides. Same shape as homePlan's. */
export interface TileRect {
	x0: number;
	y0: number;
	x1: number;
	y1: number;
}

/** The areas that have a station. The meadow's is the Meadow Ecology Center; the
 *  home is something else, with its own geometry (CAMP in worldRules.ts). */
export const STATION_BIOMES = ['meadow', 'forest', 'wetland', 'desert', 'alpine', 'coastal'] as const;
export type StationBiome = (typeof STATION_BIOMES)[number];

export const STATION_TIERS = [1, 2, 3] as const;
export type StationTier = (typeof STATION_TIERS)[number];

export interface StationSite {
	/** Everything reserved: the Tier 3 footprint plus a ring of yard around it.
	 *  Nothing is placed, planted or shaped in here, and nodes avoid it. */
	grounds: TileRect;
	/** The solid part of the building at each tier — what the caretaker walks
	 *  around. Always inside `grounds`, and each tier contains the one before,
	 *  so an upgrade only ever grows the building outward over its own yard. */
	footprint: Record<StationTier, TileRect>;
	/** The tile just outside the door, where the caretaker lands stepping out
	 *  and where the "step inside" prompt is anchored. Inside `grounds`, below
	 *  every footprint, so the door is never covered by a later tier. */
	door: { x: number; y: number };
}

/**
 * Where each station stands.
 *
 * The rows are chosen to stay well clear of each area's trail-gate row (the
 * middle of the playable band: y ≈ 12.8, or 20.8 in Graywind Heights, whose
 * playable rows start below its 8-row mountain band) and the columns stay inside
 * the land — Pelican Shore's 44 land columns end at 43, the ocean beyond.
 */
export const STATION_SITES: Record<StationBiome, StationSite> = {
	// On the west side, below the trail-gate row, well away from the camp.
	meadow: site(2, 16, 9, 22),
	// On a rise in the north-east, looking south over a clearing.
	forest: site(34, 3, 41, 9),
	// North of the new marsh, so its boardwalk can run south toward the water.
	wetland: site(33, 4, 40, 10),
	// Beside a sandstone outcrop, for shade.
	desert: site(35, 4, 42, 10),
	// Just under the range, backed by it.
	alpine: site(35, 9, 42, 15),
	// On a low bluff near the north end of the beach.
	coastal: site(35, 3, 42, 9),
};

/**
 * One site from its grounds. The building is centered across the grounds and
 * stands at their back (north), with the door on the south face and a row of
 * yard in front of it, so every site has the same shape and only its position
 * needs choosing. Tier 1 is a 2x2 lookout or shelter, Tier 2 is 4x3, Tier 3 is
 * 6x4.
 */
function site(x0: number, y0: number, x1: number, y1: number): StationSite {
	const cx = Math.floor((x0 + x1) / 2);
	const top = y0 + 1;
	const fp = (w: number, h: number): TileRect => ({
		x0: cx - Math.floor((w - 1) / 2),
		y0: top,
		x1: cx - Math.floor((w - 1) / 2) + w - 1,
		y1: top + h - 1,
	});
	const t3 = fp(6, 4);
	return {
		grounds: { x0, y0, x1, y1 },
		footprint: { 1: fp(2, 2), 2: fp(4, 3), 3: t3 },
		door: { x: cx, y: t3.y1 + 1 },
	};
}

/**
 * The door of a station as it stands at `tier`: in the middle of the building's
 * south face, so a small Tier 1 lookout has its door (and its sign) right in
 * front of it rather than out where the Tier 3 building's front will be.
 */
export function stationDoor(biome: StationBiome, tier: number): { x: number; y: number } {
	const s = STATION_SITES[biome];
	const fp = s.footprint[Math.min(3, Math.max(1, Math.round(tier))) as 1 | 2 | 3];
	return { x: s.door.x, y: fp.y1 + 1 };
}

/** True if `area` is one of the areas with a station. */
export const isStationBiome = (area: string): area is StationBiome =>
	(STATION_BIOMES as readonly string[]).includes(area);

/** The station site of an area, or null for the meadow, interiors and anything else. */
export function stationSiteOf(area: string): StationSite | null {
	return isStationBiome(area) ? STATION_SITES[area] : null;
}

const inRect = (r: TileRect, tx: number, ty: number): boolean => tx >= r.x0 && tx <= r.x1 && ty >= r.y0 && ty <= r.y1;

/**
 * True if (tx, ty) is station ground in `area` — reserved at every tier.
 *
 * The question PlaceObject, MoveObject and Terraform ask on the server, and the
 * placement ghost and node scatter ask on the client. Whole tiles only.
 */
export function onStationGrounds(area: string, tx: number, ty: number): boolean {
	const s = stationSiteOf(area);
	return !!s && inRect(s.grounds, tx, ty);
}

/**
 * True if a point in WORLD PIXELS falls on the solid part of the station at
 * `tier` — the collision question, asked about the caretaker's feet. A tier of
 * 0 means the area is not open yet and nothing stands there.
 */
export function stationBlocksAt(area: string, tier: number, px: number, py: number, tile = 32): boolean {
	const s = stationSiteOf(area);
	if (!s || tier < 1) return false;
	const fp = s.footprint[Math.min(3, Math.max(1, Math.floor(tier))) as StationTier];
	return inRect(fp, Math.floor(px / tile), Math.floor(py / tile));
}

// ------------------------------------------------------------------ sources
//
// The references the station lessons cite (src/lessons.ts).

export interface Source {
	name: string;
	url: string;
}

export const NPS: Source = { name: 'National Park Service', url: 'https://www.nps.gov/' };
export const USFS: Source = { name: 'USDA Forest Service', url: 'https://www.fs.usda.gov/' };
export const FWS: Source = { name: 'U.S. Fish & Wildlife Service', url: 'https://www.fws.gov/' };
export const CORNELL: Source = {
	name: 'Cornell Lab of Ornithology, All About Birds',
	url: 'https://www.allaboutbirds.org/',
};
export const NOAA: Source = { name: 'NOAA Ocean Service', url: 'https://oceanservice.noaa.gov/' };
export const BLM: Source = { name: 'Bureau of Land Management', url: 'https://www.blm.gov/' };

// ------------------------------------------------------------ scenery terrain
//
// Water laid down with the new zones: Rushwater's marsh, the tarn in Graywind
// Heights, a tidepool on Pelican Shore. Written as TerrainTile rows flagged
// `scenery` (seedSceneryTerrain on the server, at unlock and in the save repair),
// so the world draws and walks them like any other water. They count toward
// nothing: not health, not water gates, not any animal's water need.

const rows = (spec: Record<number, [number, number]>): { x: number; y: number }[] => {
	const out: { x: number; y: number }[] = [];
	for (const [y, [x0, x1]] of Object.entries(spec)) for (let x = x0; x <= x1; x++) out.push({ x, y: Number(y) });
	return out;
};

export const SCENERY_WATER: Partial<Record<StationBiome, { x: number; y: number }[]>> = {
	// A marsh south of the station, irregular so it reads as water that was
	// always there rather than a dug rectangle.
	wetland: rows({ 16: [36, 40], 17: [35, 41], 18: [35, 41], 19: [35, 41], 20: [36, 40], 21: [37, 39] }),
	// A small tarn in a hollow on the lower slope.
	alpine: rows({ 28: [33, 35], 29: [33, 35], 30: [34, 34] }),
	// Water held in the rocks above the tideline.
	coastal: rows({ 22: [40, 41], 23: [40, 41] }),
};

/** True if (tx, ty) is scenery water in `area`. */
export function isSceneryWater(area: string, tx: number, ty: number): boolean {
	const cells = isStationBiome(area) ? SCENERY_WATER[area] : undefined;
	return !!cells && cells.some((c) => c.x === tx && c.y === ty);
}

/**
 * True if nothing may be placed, planted, dug or flooded at (tx, ty) in `area`
 * because the world itself already has something there: station grounds.
 *
 * The one question the server's PlaceObject, MoveObject and Terraform ask, and
 * the client's placement ghost and node scatter ask too. Scenery water is not
 * part of it: it is terrain, and terrain already answers for itself (water only
 * takes bridges, and Terraform refuses `scenery` tiles).
 */
export function onReservedTile(area: string, tx: number, ty: number): boolean {
	return onStationGrounds(area, tx, ty);
}

/** The shapes that are paths: walked on, never stood on. Shared with the path
 *  art (src/game/sprites/objects/paths.ts) and the server's placement rules. */
export const PATH_SHAPES: ReadonlySet<string> = new Set([
	'path',
	'gravel',
	'planks',
	'flagstone',
	'mossy',
	'seaglasspath',
]);

/** The sign that stands beside the door at `tier` (WorldScene.drawStation). */
export function stationSign(biome: StationBiome, tier: number): { x: number; y: number } {
	const door = stationDoor(biome, tier);
	return { x: door.x + 2, y: door.y };
}

/**
 * True if a placement of this shape may NOT go at (tx, ty) in `area` with the
 * station at `tier`. Everything is refused on station grounds except a path,
 * which is refused only under the building as it stands, on its sign and on
 * the yard tile the station builds on. PlaceObject and MoveObject ask this; the
 * placement ghost asks it too. Shaping the ground (Terraform) still asks
 * onReservedTile: no beds or ponds anywhere on the grounds.
 */
export function placementReservedAt(
	area: string,
	tx: number,
	ty: number,
	shape: string | undefined,
	tier: number,
): boolean {
	if (!onStationGrounds(area, tx, ty)) return false;
	if (!shape || !PATH_SHAPES.has(shape)) return true;
	const biome = area as StationBiome;
	const t = Math.min(3, Math.max(1, Math.floor(tier || 1))) as StationTier;
	if (inRect(STATION_SITES[biome].footprint[t], tx, ty)) return true;
	const sign = stationSign(biome, t);
	if (sign.x === tx && sign.y === ty) return true;
	const yard = stationYard(biome);
	return yard.x === tx && yard.y === ty;
}

/**
 * The tile in a station's yard where it builds something of its own (the
 * Meltwater Cistern, the Wrack Rack): the east end of the grounds, level with
 * the door. On the grounds, so nothing the player builds can be there, and off
 * every footprint, so a later tier never covers it.
 */
export function stationYard(biome: StationBiome): { x: number; y: number } {
	const s = STATION_SITES[biome];
	return { x: s.grounds.x1, y: s.door.y };
}
