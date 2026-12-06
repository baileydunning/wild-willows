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

import { CORNELL, NPS, USFS, type Source } from './structures';
import { STATIONS, stationTier, type StationBiome } from './stations';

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
];

const BY_ID = new Map(LESSONS.map((l) => [l.id, l]));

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
