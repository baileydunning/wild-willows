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
// All of it sits east of column 30. The five smaller biomes grew eastward to
// Willow Meadow's 44 columns (see data/biomes.json and the decision log in
// ARCHITECTURE.md), so every tile a player could have built on before the
// expansion is west of every reserved tile here. Nothing in an existing save
// can be standing on station grounds.
//
// PURE MODULE — no imports from the game, no database, no Phaser.

/** A tile rectangle, inclusive on all four sides. Same shape as homePlan's. */
export interface TileRect {
	x0: number;
	y0: number;
	x1: number;
	y1: number;
}

/** The areas that have a station. The meadow's is the home, which keeps its own
 *  geometry (CAMP in worldRules.ts) and is deliberately not listed here. */
export const STATION_BIOMES = ['forest', 'wetland', 'desert', 'alpine', 'coastal'] as const;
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

/** True if `area` is one of the five areas with a station. */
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

// ------------------------------------------------------- places and specimens
//
// The things to find in the new east zones. Both are fixed points, the same in
// every save, and both are found once and kept (player.found, see the RecordFind
// endpoint on the server).
//
// A PLACE is a landmark worth stopping at: a nurse log, a beaver lodge, a
// tidepool. It is drawn with an existing habitat-object sprite (`shape`, under
// the `obj-` texture prefix), larger than a placed one, and the bigger ones are
// solid: the caretaker walks around them and nothing can be built on them.
//
// A SPECIMEN is something small on the ground: an owl pellet, a shed antler, a
// crab molt. Specimens are SKETCHED, never picked up. The caretaker draws it
// into the notebook and leaves it where it lay, which is what Leave No Trace
// asks of anyone in a preserve and, for most wild bird feathers in the United
// States, what the law asks too. So a specimen stays in the world after it is
// found; only its marker dims.
//
// Every tile here is east of column 30, off the station grounds and clear of the
// trail gates (tests/unit/structures.test.ts checks all of it, including that
// every one can be walked up to from the west gate).
//
// The words live in the catalogs (narrative.places.<id>.*, narrative.specimens.<id>.*)
// so they translate like every other line of prose; the source behind each one
// rides here beside its position.

export interface Source {
	name: string;
	url: string;
}

export interface PlaceDef {
	id: string;
	area: StationBiome;
	x: number;
	y: number;
	/** The habitat-object sprite it is drawn with. */
	shape: string;
	/** True if the caretaker walks around it and nothing may be built on its tile. */
	solid: boolean;
	/** Draw the sprite this many tiles east of the tile it is examined from. Only the
	 *  sea stack uses it: the rock stands offshore, the caretaker reads it from the beach. */
	drawDx?: number;
	source: Source;
}

export interface SpecimenDef {
	id: string;
	area: StationBiome;
	x: number;
	y: number;
	source: Source;
}

const NPS: Source = { name: 'National Park Service', url: 'https://www.nps.gov/' };
const USFS: Source = { name: 'USDA Forest Service', url: 'https://www.fs.usda.gov/' };
const FWS: Source = { name: 'U.S. Fish & Wildlife Service', url: 'https://www.fws.gov/' };
const CORNELL: Source = { name: 'Cornell Lab of Ornithology, All About Birds', url: 'https://www.allaboutbirds.org/' };
const NOAA: Source = { name: 'NOAA Ocean Service', url: 'https://oceanservice.noaa.gov/' };
const BLM: Source = { name: 'Bureau of Land Management', url: 'https://www.blm.gov/' };
const LNT: Source = { name: 'Leave No Trace Center for Outdoor Ethics', url: 'https://lnt.org/' };
const USGS: Source = { name: 'U.S. Geological Survey', url: 'https://www.usgs.gov/' };

export const PLACES: PlaceDef[] = [
	// Old Hollow Forest
	{ id: 'old-hemlocks', area: 'forest', x: 31, y: 8, shape: 'hemlockstand', solid: true, source: USFS },
	{ id: 'nurse-log', area: 'forest', x: 31, y: 16, shape: 'nurselog', solid: true, source: NPS },
	{ id: 'pileated-snag', area: 'forest', x: 38, y: 18, shape: 'pileatedsnag', solid: true, source: CORNELL },
	{ id: 'mushroom-stump', area: 'forest', x: 33, y: 21, shape: 'mushroomlog', solid: true, source: USFS },
	{ id: 'browse-line', area: 'forest', x: 36, y: 23, shape: 'browsethicket', solid: false, source: NPS },
	{ id: 'fern-seep', area: 'forest', x: 40, y: 22, shape: 'springseep', solid: false, source: USGS },
	// Rushwater Wetland
	{ id: 'beaver-lodge', area: 'wetland', x: 34, y: 18, shape: 'beaverpond', solid: true, source: NPS },
	{ id: 'heron-rookery', area: 'wetland', x: 42, y: 16, shape: 'heronrookery', solid: true, source: CORNELL },
	{ id: 'muskrat-pushup', area: 'wetland', x: 38, y: 22, shape: 'muskratden', solid: true, source: FWS },
	{ id: 'willow-carr', area: 'wetland', x: 31, y: 20, shape: 'overwaterthicket', solid: true, source: USFS },
	{ id: 'sedge-meadow', area: 'wetland', x: 31, y: 14, shape: 'sedgetussock', solid: false, source: FWS },
	{ id: 'flooded-snag', area: 'wetland', x: 42, y: 20, shape: 'floodedsnag', solid: true, source: CORNELL },
	// Redstone Scrubland
	{ id: 'balanced-rock', area: 'desert', x: 31, y: 6, shape: 'roostrock', solid: true, source: NPS },
	{ id: 'packrat-midden', area: 'desert', x: 33, y: 16, shape: 'brushpile', solid: true, source: USGS },
	{ id: 'harvester-mound', area: 'desert', x: 37, y: 14, shape: 'antmound', solid: true, source: NPS },
	{ id: 'creosote-ring', area: 'desert', x: 40, y: 19, shape: 'creosotemound', solid: true, source: BLM },
	{ id: 'dry-wash', area: 'desert', x: 34, y: 21, shape: 'gravelflat', solid: false, source: NPS },
	{ id: 'soil-crust', area: 'desert', x: 41, y: 23, shape: 'soilcrust', solid: false, source: NPS },
	// Graywind Heights (playable rows start at 8, below the mountain band)
	{ id: 'cairn', area: 'alpine', x: 31, y: 11, shape: 'cairnstack', solid: true, source: LNT },
	{ id: 'pika-haypile', area: 'alpine', x: 38, y: 25, shape: 'haypile', solid: true, source: NPS },
	{ id: 'talus-field', area: 'alpine', x: 41, y: 28, shape: 'talus', solid: false, source: NPS },
	{ id: 'krummholz', area: 'alpine', x: 31, y: 26, shape: 'krummholz', solid: true, source: USFS },
	{ id: 'tarn-shore', area: 'alpine', x: 36, y: 29, shape: 'lichenrock', solid: true, source: USGS },
	{ id: 'whitebark-pine', area: 'alpine', x: 42, y: 31, shape: 'whitebarkpine', solid: true, source: USFS },
	// Pelican Shore (land ends at column 43, the ocean beyond)
	{ id: 'tidepool', area: 'coastal', x: 42, y: 22, shape: 'barnaclerock', solid: true, source: NOAA },
	{ id: 'sea-stack', area: 'coastal', x: 42, y: 17, shape: 'offshoreislet', solid: false, drawDx: 5, source: USGS },
	{ id: 'plover-nesting', area: 'coastal', x: 36, y: 15, shape: 'ploverscrape', solid: false, source: FWS },
	{ id: 'wreck-timber', area: 'coastal', x: 33, y: 20, shape: 'driftwood', solid: true, source: NOAA },
	{ id: 'dune-crest', area: 'coastal', x: 31, y: 6, shape: 'dunemanzanita', solid: true, source: NPS },
	{ id: 'wrack-line', area: 'coastal', x: 39, y: 11, shape: 'debrisline', solid: false, source: NOAA },
];

export const SPECIMENS: SpecimenDef[] = [
	// Old Hollow Forest
	{ id: 'owl-pellet', area: 'forest', x: 35, y: 12, source: CORNELL },
	{ id: 'shed-antler', area: 'forest', x: 39, y: 20, source: NPS },
	{ id: 'snake-shed', area: 'forest', x: 32, y: 18, source: NPS },
	{ id: 'beetle-gallery', area: 'forest', x: 30, y: 11, source: USFS },
	{ id: 'buried-acorns', area: 'forest', x: 37, y: 15, source: CORNELL },
	// Rushwater Wetland
	{ id: 'dragonfly-shell', area: 'wetland', x: 35, y: 13, source: FWS },
	{ id: 'crayfish-molt', area: 'wetland', x: 41, y: 23, source: FWS },
	{ id: 'heron-feather', area: 'wetland', x: 30, y: 17, source: FWS },
	{ id: 'mussel-shell', area: 'wetland', x: 33, y: 22, source: FWS },
	{ id: 'beaver-stick', area: 'wetland', x: 32, y: 11, source: NPS },
	// Redstone Scrubland
	{ id: 'tortoise-scute', area: 'desert', x: 30, y: 12, source: FWS },
	{ id: 'quail-feather', area: 'desert', x: 38, y: 23, source: CORNELL },
	{ id: 'rattlesnake-shed', area: 'desert', x: 32, y: 9, source: NPS },
	{ id: 'tarantula-molt', area: 'desert', x: 36, y: 18, source: NPS },
	{ id: 'creosote-seed', area: 'desert', x: 39, y: 16, source: BLM },
	// Graywind Heights
	{ id: 'ptarmigan-feather', area: 'alpine', x: 33, y: 17, source: CORNELL },
	{ id: 'goat-wool', area: 'alpine', x: 39, y: 17, source: NPS },
	{ id: 'nutcracker-cone', area: 'alpine', x: 30, y: 30, source: CORNELL },
	{ id: 'hare-fur', area: 'alpine', x: 41, y: 24, source: FWS },
	{ id: 'ermine-tracks', area: 'alpine', x: 32, y: 22, source: NPS },
	// Pelican Shore
	{ id: 'sand-dollar', area: 'coastal', x: 37, y: 22, source: NOAA },
	{ id: 'moon-snail-collar', area: 'coastal', x: 33, y: 12, source: NOAA },
	{ id: 'crab-molt', area: 'coastal', x: 40, y: 17, source: NOAA },
	{ id: 'kelp-holdfast', area: 'coastal', x: 42, y: 24, source: NOAA },
	{ id: 'skate-egg-case', area: 'coastal', x: 30, y: 24, source: NOAA },
];

const PLACE_BY_ID = new Map(PLACES.map((p) => [p.id, p]));
const SPECIMEN_BY_ID = new Map(SPECIMENS.map((s) => [s.id, s]));

export const placeById = (id: string): PlaceDef | undefined => PLACE_BY_ID.get(id);
export const specimenById = (id: string): SpecimenDef | undefined => SPECIMEN_BY_ID.get(id);
export const placesIn = (area: string): PlaceDef[] => PLACES.filter((p) => p.area === area);
export const specimensIn = (area: string): SpecimenDef[] => SPECIMENS.filter((s) => s.area === area);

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
	// Water held in the rocks beside the tidepool place.
	coastal: rows({ 22: [40, 41], 23: [40, 41] }),
};

/** True if (tx, ty) is scenery water in `area`. */
export function isSceneryWater(area: string, tx: number, ty: number): boolean {
	const cells = isStationBiome(area) ? SCENERY_WATER[area] : undefined;
	return !!cells && cells.some((c) => c.x === tx && c.y === ty);
}

/**
 * True if nothing may be placed, planted, dug or flooded at (tx, ty) in `area`
 * because the world itself already has something there: station grounds, a
 * solid place, or a specimen lying on the ground.
 *
 * The one question the server's PlaceObject, MoveObject and Terraform ask, and
 * the client's placement ghost and node scatter ask too. Scenery water is not
 * part of it: it is terrain, and terrain already answers for itself (water only
 * takes bridges, and Terraform refuses `scenery` tiles).
 */
export function onReservedTile(area: string, tx: number, ty: number): boolean {
	if (onStationGrounds(area, tx, ty)) return true;
	if (!isStationBiome(area)) return false;
	for (const p of PLACES) if (p.area === area && p.solid && p.x === tx && p.y === ty) return true;
	for (const s of SPECIMENS) if (s.area === area && s.x === tx && s.y === ty) return true;
	return false;
}
