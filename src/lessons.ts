/**
 * Lessons: the short activities behind a station's lesson fixtures (src/stations.ts,
 * FixtureDef.kind 'lesson'). Shared by the server, which records a lesson done
 * (CompleteActivity), and the client, which runs it (src/ui/Lesson.tsx) and lists
 * it in the journal.
 *
 * A lesson never gates anything and never grades (ARCHITECTURE.md). The player
 * picks an answer and is told why it does or does not fit, whichever they
 * picked, and finishing is reaching the end. The server checks only that the
 * station is far enough along to have the fixture, never what was picked.
 *
 * Structure lives here and words live in the catalogs, at
 * `narrative.lessons.<lesson id>`:
 *
 *   steps.<step id>.title       optional heading for any step
 *   steps.<step id>.text        a read step's passage, or a lead-in above a question
 *   steps.<step id>.q           a choice step's question, or a sort step's instruction
 *   steps.<step id>.opts.<o>    { label, why } for each choice option
 *   steps.<step id>.bins.<b>    a sort step's group names
 *   steps.<step id>.items.<i>   a sort step's items
 *   steps.<step id>.after       optional note shown once a choice is picked or a sort checked
 *   takeaway                    the one thing to remember, shown at the end and in the journal
 *
 * The lesson's title is its fixture's name (panels.stations.fixtures.<id>.name).
 */

import { BLM, CORNELL, FWS, NOAA, NPS, USFS, type Source } from './structures';

/** Water science: the water cycle, dissolved oxygen, snowmelt. */
const USGS: Source = {
	name: 'U.S. Geological Survey, Water Science School',
	url: 'https://www.usgs.gov/water-science-school',
};
/** Wetland types, and how wetlands clean water. */
const EPA: Source = { name: 'U.S. Environmental Protection Agency, Wetlands', url: 'https://www.epa.gov/wetlands' };
import { STATIONS, stationTier, type StationBiome } from './stations';
import { LESSON_ART } from './lessonArt';

export type LessonStep =
	| { kind: 'read'; id: string }
	/** `fits` is the option (or options) the lesson is steering toward. It is shown
	 *  after a pick, never scored. */
	| { kind: 'choice'; id: string; options: string[]; fits: string[] }
	/** `items` maps each item to the bin it belongs in. */
	| { kind: 'sort'; id: string; bins: string[]; items: Record<string, string> };

export interface LessonDef {
	/** The fixture id, which is also the lesson id. */
	id: string;
	biome: StationBiome;
	steps: LessonStep[];
	/** Where the facts were checked. */
	sources: Source[];
	/** The pictures: `<step>` for a step's own picture, `<step>.<choice or card
	 *  or group>` for one of its cards, `<step>.<choice>.after` for what a choice
	 *  shows once one is picked (src/lessonArt.ts, drawn by
	 *  src/ui/lessonArt.tsx). */
	art?: Record<string, string>;
}

const read = (id: string): LessonStep => ({ kind: 'read', id });
const choice = (id: string, options: string[], fits: string | string[]): LessonStep => ({
	kind: 'choice',
	id,
	options,
	fits: Array.isArray(fits) ? fits : [fits],
});
const sort = (id: string, bins: string[], items: Record<string, string>): LessonStep => ({
	kind: 'sort',
	id,
	bins,
	items,
});

export const LESSONS: LessonDef[] = [
	// ── Meadow Ecology Center, Willow Meadow ──
	{
		id: 'pollinator-board',
		biome: 'meadow',
		steps: [
			read('intro'),
			sort('visitors', ['pollen', 'hunt', 'leaves'], {
				bee: 'pollen',
				monarch: 'pollen',
				ladybug: 'hunt',
				grasshopper: 'leaves',
			}),
			choice('milkweed', ['milkweed', 'clover', 'grass'], 'milkweed'),
		],
		sources: [FWS, USFS],
	},
	{
		id: 'seed-table',
		biome: 'meadow',
		steps: [
			read('intro'),
			sort('travel', ['wind', 'fur', 'eaten'], {
				dandelion: 'wind',
				burdock: 'fur',
				berries: 'eaten',
				milkweed: 'wind',
			}),
			choice('native', ['local', 'faster', 'water'], 'local'),
		],
		sources: [USFS, NPS],
	},
	{
		id: 'soil-core',
		biome: 'meadow',
		steps: [
			read('intro'),
			choice('roots', ['deeper', 'shallow', 'same'], 'deeper'),
			choice('squirrel', ['mixes', 'ruins', 'nothing'], 'mixes'),
		],
		sources: [NPS, USFS],
	},
	{
		id: 'grassland-food-web',
		biome: 'meadow',
		steps: [
			read('intro'),
			choice('chain', ['meadowlark', 'deer', 'monarch'], 'meadowlark'),
			choice('voles', ['less', 'more', 'nothing'], 'less'),
		],
		sources: [NPS, CORNELL],
	},
	{
		id: 'bee-hotel',
		biome: 'meadow',
		steps: [
			read('intro'),
			choice('nest', ['ground', 'hive', 'birdhouse'], 'ground'),
			choice('stems', ['nests', 'tidy', 'nothing'], 'nests'),
		],
		sources: [USFS],
	},
	{
		id: 'monarch-map',
		biome: 'meadow',
		steps: [
			read('intro'),
			choice('winter', ['mexico', 'canada', 'underground'], 'mexico'),
			choice('generations', ['several', 'same', 'none'], 'several'),
		],
		sources: [FWS, USFS],
	},
	{
		id: 'fire-model',
		biome: 'meadow',
		steps: [
			read('intro'),
			choice('burn', ['green', 'gone', 'trees'], 'green'),
			choice('nofire', ['shrubs', 'grass', 'sand'], 'shrubs'),
		],
		sources: [NPS],
	},
	{
		id: 'burrow-diorama',
		biome: 'meadow',
		steps: [
			read('intro'),
			sort('homes', ['under', 'grass'], {
				squirrel: 'under',
				meadowlark: 'grass',
				snake: 'under',
				rabbit: 'grass',
			}),
			choice('runways', ['hidden', 'water', 'warm'], 'hidden'),
		],
		sources: [NPS, CORNELL],
	},

	// ── Wildlife Observatory, Old Hollow Forest ──
	{
		id: 'track-plate',
		biome: 'forest',
		steps: [
			read('intro'),
			choice('round', ['bobcat', 'raccoon', 'bear'], 'bobcat'),
			choice('bound', ['squirrel', 'bear', 'frog'], 'squirrel'),
		],
		sources: [NPS],
	},
	{
		id: 'forest-layers',
		biome: 'forest',
		steps: [
			read('intro'),
			sort('layers', ['canopy', 'understory', 'shrub', 'floor', 'soil'], {
				oaks: 'canopy',
				maples: 'understory',
				hazel: 'shrub',
				ferns: 'floor',
				fungi: 'soil',
			}),
			choice('towhee', ['canopy', 'floor', 'soil'], 'floor'),
		],
		sources: [USFS, CORNELL],
	},
	{
		id: 'food-web-table',
		biome: 'forest',
		steps: [
			read('intro'),
			choice('chain', ['ratsnake', 'elk', 'frog'], 'ratsnake'),
			read('energy'),
			choice('mast', ['eaters', 'everyone', 'nobody'], 'everyone'),
		],
		sources: [NPS],
	},
	{
		id: 'decomposition-shelf',
		biome: 'forest',
		steps: [
			read('intro'),
			sort('stages', ['one', 'two', 'three', 'four'], {
				fresh: 'one',
				beetles: 'two',
				soft: 'three',
				crumble: 'four',
			}),
			choice('decomposer', ['slug', 'bobcat', 'elk'], 'slug'),
		],
		sources: [USFS],
	},
	{
		id: 'clue-cards',
		biome: 'forest',
		steps: [
			read('intro'),
			choice('drummer', ['pileated', 'nuthatch', 'flyingsquirrel'], 'pileated'),
			choice('glider', ['flyingsquirrel', 'owl', 'luna'], 'flyingsquirrel'),
		],
		sources: [CORNELL, USFS],
	},
	{
		id: 'research-desk',
		biome: 'forest',
		steps: [read('intro'), choice('onenight', ['none', 'notyet', 'rare'], 'notyet'), read('fishers')],
		sources: [NPS],
	},
	{
		id: 'night-scope',
		biome: 'forest',
		steps: [
			read('intro'),
			choice('daytime', ['towhee', 'flyingsquirrel', 'skunk'], 'towhee'),
			choice('porch', ['moths', 'warm', 'nothing'], 'moths'),
		],
		sources: [CORNELL, NPS],
	},
	{
		id: 'caching-diorama',
		biome: 'forest',
		steps: [
			read('intro'),
			sort('hoards', ['scatter', 'larder'], {
				squirrel: 'scatter',
				jay: 'scatter',
				chipmunk: 'larder',
			}),
			choice('forgotten', ['sprouts', 'rots', 'gone'], 'sprouts'),
		],
		sources: [CORNELL, USFS],
	},

	// ── Wetland Research Station, Rushwater Wetland ──
	{
		id: 'sample-jars',
		biome: 'wetland',
		steps: [
			read('intro'),
			choice('mayflies', ['clean', 'dirty', 'nothing'], 'clean'),
			choice('nymph', ['water', 'air', 'mud'], 'water'),
		],
		sources: [EPA, FWS],
	},
	{
		id: 'reed-bed-model',
		biome: 'wetland',
		steps: [
			read('intro'),
			choice('muddy', ['drops', 'faster', 'same'], 'drops'),
			choice('blackbird', ['safe', 'warm', 'food'], 'safe'),
		],
		sources: [FWS, CORNELL],
	},
	{
		id: 'water-bench',
		biome: 'wetland',
		steps: [
			read('intro'),
			choice('oxygen', ['cold', 'warm', 'same'], 'cold'),
			choice('gulping', ['low', 'food', 'play'], 'low'),
		],
		sources: [USGS],
	},
	{
		id: 'pond-web',
		biome: 'wetland',
		steps: [
			read('intro'),
			sort('roles', ['producer', 'grazer', 'predator', 'decomposer'], {
				algae: 'producer',
				muskrat: 'grazer',
				heron: 'predator',
				bacteria: 'decomposer',
			}),
			choice('start', ['sun', 'mud', 'fish'], 'sun'),
		],
		sources: [FWS],
	},
	{
		id: 'water-cycle-model',
		biome: 'wetland',
		steps: [
			read('intro'),
			sort('stages', ['evaporation', 'condensation', 'precipitation', 'infiltration'], {
				rises: 'evaporation',
				clouds: 'condensation',
				rain: 'precipitation',
				soaks: 'infiltration',
			}),
			choice('sponge', ['holds', 'blocks', 'drains'], 'holds'),
		],
		sources: [USGS, EPA],
	},
	{
		id: 'filtration-experiment',
		biome: 'wetland',
		steps: [
			read('intro'),
			choice('nutrients', ['bloom', 'healthy', 'nothing'], 'bloom'),
			choice('raft', ['roots', 'leaves', 'raft'], 'roots'),
		],
		sources: [EPA],
	},
	{
		id: 'habitat-compare',
		biome: 'wetland',
		steps: [
			read('intro'),
			sort('types', ['marsh', 'swamp', 'bog', 'fen'], {
				cattails: 'marsh',
				trees: 'swamp',
				rainfed: 'bog',
				spring: 'fen',
			}),
			choice('peat', ['moss', 'trees', 'sand'], 'moss'),
		],
		sources: [EPA],
	},

	// ── Desert Field Station, Redstone Scrubland ──
	{
		id: 'shade-thermometers',
		biome: 'desert',
		steps: [
			read('intro'),
			choice('noon', ['burrow', 'rock', 'open'], 'burrow'),
			choice('when', ['night', 'noon', 'all'], 'night'),
		],
		sources: [NPS],
	},
	{
		id: 'adaptation-shelf',
		biome: 'desert',
		steps: [
			read('intro'),
			sort('ways', ['water', 'heat'], {
				wax: 'water',
				seeds: 'water',
				ears: 'heat',
				pale: 'heat',
			}),
			choice('pleats', ['swell', 'shade', 'spines'], 'swell'),
		],
		sources: [NPS],
	},
	{
		id: 'erosion-tray',
		biome: 'desert',
		steps: [
			read('intro'),
			choice('trays', ['bare', 'planted', 'same'], 'bare'),
			choice('storms', ['runoff', 'gentle', 'rare'], 'runoff'),
		],
		sources: [NPS, BLM],
	},
	{
		id: 'who-uses-what',
		biome: 'desert',
		steps: [
			read('intro'),
			sort('homes', ['cholla', 'saguaro', 'burrow'], {
				wren: 'cholla',
				elfowl: 'saguaro',
				tortoise: 'burrow',
			}),
			choice('hole', ['woodpecker', 'owl', 'wind'], 'woodpecker'),
		],
		sources: [CORNELL, NPS],
	},
	{
		id: 'pollination-puzzle',
		biome: 'desert',
		steps: [
			read('intro'),
			choice('redtube', ['hummingbird', 'bat', 'beetle'], 'hummingbird'),
			choice('saguaro', ['bats', 'wind', 'ants'], 'bats'),
		],
		sources: [NPS, FWS],
	},
	{
		id: 'camouflage-board',
		biome: 'desert',
		steps: [
			read('intro'),
			choice('lizard', ['still', 'run', 'blood'], 'still'),
			choice('pale', ['blend', 'warm', 'young'], 'blend'),
		],
		sources: [NPS],
	},
	{
		id: 'disturbance-model',
		biome: 'desert',
		steps: [
			read('intro'),
			choice('crust', ['holds', 'nothing', 'dirt'], 'holds'),
			choice('walk', ['rock', 'crust', 'anywhere'], 'rock'),
		],
		sources: [NPS],
	},

	// ── Alpine Refuge, Graywind Heights ──
	{
		id: 'elevation-model',
		biome: 'alpine',
		steps: [
			read('intro'),
			choice('climb', ['colder', 'warmer', 'same'], 'colder'),
			choice('treeline', ['cold', 'rock', 'animals'], 'cold'),
		],
		sources: [NPS],
	},
	{
		id: 'refuge-logbook',
		biome: 'alpine',
		steps: [
			read('intro'),
			choice('clouds', ['down', 'summit', 'wait'], 'down'),
			choice('note', ['search', 'rule', 'nothing'], 'search'),
		],
		sources: [NPS],
	},
	{
		id: 'microclimate-station',
		biome: 'alpine',
		steps: [
			read('intro'),
			choice('pika', ['talus', 'meadow', 'summit'], 'talus'),
			choice('cushion', ['wind', 'water', 'animals'], 'wind'),
		],
		sources: [NPS],
	},
	{
		id: 'snowpack-core',
		biome: 'alpine',
		steps: [
			read('intro'),
			choice('under', ['near', 'colder', 'frozen'], 'near'),
			choice('melt', ['rivers', 'nothing', 'floods'], 'rivers'),
		],
		sources: [NPS, USGS],
	},
	{
		id: 'bands-diorama',
		biome: 'alpine',
		steps: [
			read('intro'),
			sort('zones', ['forest', 'treeline', 'tundra'], {
				marten: 'forest',
				nutcracker: 'treeline',
				ptarmigan: 'tundra',
				goat: 'tundra',
			}),
			choice('pines', ['plants', 'harms', 'nothing'], 'plants'),
		],
		sources: [NPS, USFS],
	},
	{
		id: 'survival-specimens',
		biome: 'alpine',
		steps: [
			read('intro'),
			sort('winter', ['sleeps', 'white', 'stored'], {
				marmot: 'sleeps',
				ptarmigan: 'white',
				hare: 'white',
				pika: 'stored',
			}),
			choice('feet', ['snowshoes', 'swimming', 'digging'], 'snowshoes'),
		],
		sources: [CORNELL, NPS],
	},
	{
		id: 'warming-model',
		biome: 'alpine',
		steps: [
			read('intro'),
			choice('shift', ['up', 'down', 'stay'], 'up'),
			choice('pika', ['top', 'fast', 'fine'], 'top'),
		],
		sources: [NPS],
	},

	// ── Coastal Discovery Center, Pelican Shore ──
	{
		id: 'shell-table',
		biome: 'coastal',
		steps: [
			read('intro'),
			sort('shells', ['one', 'two', 'borrowed'], {
				snail: 'one',
				mussel: 'two',
				hermit: 'borrowed',
			}),
			choice('leave', ['homes', 'ugly', 'nothing'], 'homes'),
		],
		sources: [NOAA, NPS],
	},
	{
		id: 'wrack-line-board',
		biome: 'coastal',
		steps: [
			read('intro'),
			choice('eats', ['hoppers', 'gulls', 'nobody'], 'hoppers'),
			choice('rake', ['food', 'tidy', 'same'], 'food'),
		],
		sources: [NOAA],
	},
	{
		id: 'tide-model',
		biome: 'coastal',
		steps: [
			read('intro'),
			sort('zones', ['high', 'middle', 'low'], {
				barnacles: 'high',
				mussels: 'middle',
				stars: 'low',
			}),
			choice('pull', ['moon', 'wind', 'whales'], 'moon'),
		],
		sources: [NOAA],
	},
	{
		id: 'shorebird-scope',
		biome: 'coastal',
		steps: [
			read('intro'),
			choice('runner', ['sanderling', 'pelican', 'gull'], 'sanderling'),
			choice('plover', ['space', 'feed', 'move'], 'space'),
		],
		sources: [CORNELL, FWS],
	},
	{
		id: 'touch-table',
		biome: 'coastal',
		steps: [
			read('intro'),
			choice('rock', ['back', 'keep', 'leave'], 'back'),
			choice('arm', ['regrow', 'dies', 'nothing'], 'regrow'),
		],
		sources: [NPS, NOAA],
	},
	{
		id: 'migration-map',
		biome: 'coastal',
		steps: [
			read('intro'),
			choice('lagoons', ['calves', 'food', 'cold'], 'calves'),
			choice('brant', ['eelgrass', 'rest', 'fish'], 'eelgrass'),
		],
		sources: [NOAA, CORNELL],
	},
	{
		id: 'dune-to-sea-model',
		biome: 'coastal',
		steps: [
			read('intro'),
			choice('otters', ['barrens', 'more', 'same'], 'barrens'),
			choice('dunes', ['roots', 'pretty', 'nothing'], 'roots'),
		],
		sources: [NOAA, FWS],
	},
];

for (const l of LESSONS) l.art = LESSON_ART[l.id];

const BY_ID = new Map(LESSONS.map((l) => [l.id, l]));

/** The sprite of the fixture a lesson is done at, for the activity's own picture. */
export function lessonFixtureShape(id: string): string | undefined {
	for (const station of Object.values(STATIONS))
		for (const tier of station.tiers) {
			const f = tier.fixtures.find((fx) => fx.id === id);
			if (f) return f.shape;
		}
	return undefined;
}

export function lessonById(id: string): LessonDef | undefined {
	return BY_ID.get(id);
}

export function lessonsIn(biome: string): LessonDef[] {
	return LESSONS.filter((l) => l.biome === biome);
}

/** The station tier that adds a lesson's fixture, or 0 if no station has it. */
export function lessonTier(id: string): number {
	const l = BY_ID.get(id);
	if (!l) return 0;
	const td = STATIONS[l.biome].tiers.find((t) => t.fixtures.some((f) => f.id === id && f.kind === 'lesson'));
	return td?.tier || 0;
}

/** Whether this save's station has the lesson's fixture yet. */
export function lessonOpen(
	player: { stations?: Partial<Record<string, number>>; unlockedBiomes?: string[] } | null | undefined,
	id: string,
): boolean {
	const l = BY_ID.get(id);
	const tier = lessonTier(id);
	return !!l && tier > 0 && stationTier(player, l.biome) >= tier;
}

/** Lessons this save has finished, by id, with when (epoch ms). */
export function lessonsDone(player: { lessons?: { done?: Record<string, number> } } | null | undefined) {
	return player?.lessons?.done || {};
}
