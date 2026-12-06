/**
 * The sections of the field journal. The journal is one panel with one key and
 * one history trail (ARCHITECTURE.md, "The journal grows sections, not a second
 * journal"); this is the list of what it holds and how far along each part is.
 *
 * Animals is first and is where the journal opens, so the field journal stands,
 * the tutorial and everything that opens the journal on a biome are unchanged.
 *
 * A section is listed here before its content exists so the order is decided
 * in one place, but only the
 * sections in LIVE_JOURNAL_SECTIONS are shown. A section goes live in the same
 * change that gives it something to read.
 *
 * Pure: no React, so the tallies can be tested and later shared with the
 * completion tracker.
 */

import { SPECIMENS } from '../structures';
import { LIVE_STATIONS, stationTier } from '../stations';
import { LESSONS } from '../lessons';
import { DOG_BIOMES } from '../dogs';

export const JOURNAL_SECTIONS = ['animals', 'stations', 'dogs', 'flora', 'lessons', 'notebook'] as const;
export type JournalSectionId = (typeof JOURNAL_SECTIONS)[number];

/** The sections shown today, in JOURNAL_SECTIONS order. */
export const LIVE_JOURNAL_SECTIONS: readonly JournalSectionId[] = [
	'animals',
	'stations',
	'dogs',
	'flora',
	'lessons',
	'notebook',
];

/** The icon on each section's button (names from src/ui/icons.tsx). */
export const SECTION_ICON: Record<JournalSectionId, string> = {
	animals: 'paw',
	stations: 'home',
	dogs: 'paw',
	flora: 'leaf',
	lessons: 'note',
	notebook: 'pin',
};

export function isJournalSection(id: unknown): id is JournalSectionId {
	return typeof id === 'string' && (JOURNAL_SECTIONS as readonly string[]).includes(id);
}

export function isLiveSection(id: unknown): id is JournalSectionId {
	return typeof id === 'string' && (LIVE_JOURNAL_SECTIONS as readonly string[]).includes(id);
}

/** The slice of the save the tallies read. */
export interface TallySave {
	player: {
		unlockedBiomes?: string[];
		stations?: Partial<Record<string, number>>;
		found?: { specimens?: string[]; flora?: Record<string, number> };
		lessons?: { done?: Record<string, number> };
		dogs?: Partial<Record<string, { breed: string }>>;
	};
	discoveries?: { animalId: string }[];
}

/**
 * How far along a section is, as done of total, for the count beside its name.
 *
 * - animals: animals returned, of all animals.
 * - stations: tiers standing, of every tier of every station. A station in a
 *   locked biome counts 0; Tier 1 counts as soon as its biome is open.
 * - dogs: dogs adopted, of one per biome.
 * - flora: plant species grown at least once, of every plantable species.
 * - lessons: lessons finished, of every lesson written so far.
 * - notebook: specimens sketched, of all specimens.
 *
 * The animal count and the plant list are passed in because they are game data
 * the client loads, not constants this module can import.
 */
export function sectionTally(
	id: JournalSectionId,
	save: TallySave,
	totals: { animals: number; plants: readonly string[] },
): { done: number; total: number } | null {
	switch (id) {
		case 'animals':
			return { done: save.discoveries?.length || 0, total: totals.animals };
		case 'dogs': {
			const dogs = save.player.dogs || {};
			return { done: DOG_BIOMES.filter((b) => dogs[b]).length, total: DOG_BIOMES.length };
		}
		case 'flora': {
			const grown = save.player.found?.flora || {};
			return { done: totals.plants.filter((p) => grown[p]).length, total: totals.plants.length };
		}
		case 'stations':
			return {
				done: LIVE_STATIONS.reduce((n, b) => n + stationTier(save.player, b), 0),
				total: LIVE_STATIONS.length * 3,
			};
		case 'lessons': {
			const done = save.player.lessons?.done || {};
			return { done: LESSONS.filter((l) => done[l.id]).length, total: LESSONS.length };
		}
		case 'notebook': {
			const ids = new Set(SPECIMENS.map((s) => s.id));
			const sketched = (save.player.found?.specimens || []).filter((s) => ids.has(s)).length;
			return { done: sketched, total: SPECIMENS.length };
		}
		default:
			return null;
	}
}
