import { describe, it, expect, beforeEach } from 'vitest';
import {
	JOURNAL_SECTIONS,
	LIVE_JOURNAL_SECTIONS,
	SECTION_ICON,
	isLiveSection,
	sectionTally,
} from '../../src/ui/journalSections';
import { journalNav } from '../../src/ui/journalNav';
import { SPECIMENS } from '../../src/structures';
import en from '../../src/i18n/en/panels.json';
import es from '../../src/i18n/es/panels.json';

// The journal's sections (src/ui/journalSections.ts) and the history trail that
// moves between them (src/ui/journalNav.ts). The journal is one panel with one
// trail, and Animals stays where it opens.

/** The trail is module state, so unwind it between tests. */
beforeEach(() => {
	while (journalNav.canBack()) journalNav.back();
	journalNav.visit({ kind: 'view', tab: '__reset__', view: 'list' });
	while (journalNav.canBack()) journalNav.back();
});

describe('the section list', () => {
	it('starts with Animals, and the live sections keep the list order', () => {
		expect(JOURNAL_SECTIONS[0]).toBe('animals');
		expect(LIVE_JOURNAL_SECTIONS[0]).toBe('animals');
		const order = LIVE_JOURNAL_SECTIONS.map((s) => JOURNAL_SECTIONS.indexOf(s));
		expect(order).toEqual([...order].sort((a, b) => a - b));
	});

	it('every section has a name in English and Spanish, and an icon', () => {
		for (const id of JOURNAL_SECTIONS) {
			expect((en as any).journal.sections[id], id).toBeTypeOf('string');
			expect((es as any).journal.sections[id], id).toBeTypeOf('string');
			expect(SECTION_ICON[id]).toBeTruthy();
		}
	});

	it('only shows sections that have something to read', () => {
		expect(isLiveSection('stations')).toBe(true);
		expect(isLiveSection('notebook')).toBe(true);
		expect(isLiveSection('flora')).toBe(true);
		expect(isLiveSection('dogs')).toBe(true);
		expect(isLiveSection('lessons')).toBe(true);
		expect(isLiveSection('nonsense')).toBe(false);
	});
});

const NONE = { animals: 0, plants: [] };

describe('sectionTally', () => {
	const save = (player: any, discoveries: { animalId: string }[] = []) => ({ player, discoveries });

	it('counts animals returned of all animals', () => {
		expect(
			sectionTally('animals', save({}, [{ animalId: 'a' }, { animalId: 'b' }]), { animals: 300, plants: [] }),
		).toEqual({
			done: 2,
			total: 300,
		});
	});

	it('counts station tiers standing: none while locked, Tier 1 once a biome is open', () => {
		expect(sectionTally('stations', save({ unlockedBiomes: ['meadow'] }), NONE)).toEqual({ done: 0, total: 15 });
		expect(sectionTally('stations', save({ unlockedBiomes: ['meadow', 'forest'] }), NONE)?.done).toBe(1);
		expect(
			sectionTally('stations', save({ unlockedBiomes: ['meadow', 'forest', 'desert'], stations: { forest: 3 } }), NONE)
				?.done,
		).toBe(4);
	});

	it('counts specimens sketched, ignoring ids that are not specimens', () => {
		const ids = SPECIMENS.slice(0, 3).map((s) => s.id);
		expect(sectionTally('notebook', save({ found: { specimens: [...ids, 'old-place'] } }), NONE)).toEqual({
			done: 3,
			total: SPECIMENS.length,
		});
	});

	it('counts plant species grown at least once, of every plant', () => {
		const totals = { animals: 0, plants: ['serviceberry', 'oak', 'fern'] };
		expect(sectionTally('flora', save({ found: { flora: { oak: 1, retired: 2 } } }), totals)).toEqual({
			done: 1,
			total: 3,
		});
	});

	it('counts dogs adopted, of one per biome', () => {
		expect(sectionTally('dogs', save({}), NONE)).toEqual({ done: 0, total: 6 });
		expect(
			sectionTally(
				'dogs',
				save({ dogs: { meadow: { breed: 'border-collie' }, forest: { breed: 'german-shepherd' } } }),
				NONE,
			),
		).toEqual({ done: 2, total: 6 });
	});
});

describe('the history trail across sections', () => {
	it('opens on Animals unless the journal was closed on another section', () => {
		journalNav.visit({ kind: 'animal', id: 'great-horned-owl' });
		expect(journalNav.currentSection()).toBe('animals');
		journalNav.openSection('notebook');
		expect(journalNav.currentSection()).toBe('notebook');
	});

	it('steps back from an open entry to its section, then to Animals', () => {
		journalNav.visit({ kind: 'view', tab: 'forest', view: 'list' });
		journalNav.openSection('stations');
		journalNav.openSection('stations', 'forest');
		expect(journalNav.back()).toEqual({ kind: 'section', section: 'stations' });
		expect(journalNav.back()).toMatchObject({ kind: 'view', tab: 'forest' });
		expect(journalNav.forward()).toEqual({ kind: 'section', section: 'stations' });
	});

	it('does not record the same section twice in a row', () => {
		journalNav.openSection('notebook');
		journalNav.openSection('notebook');
		expect(journalNav.back()).toMatchObject({ kind: 'view' });
	});

	it('a field journal stand still lands on Animals, in the view last read there', () => {
		journalNav.visit({ kind: 'view', tab: 'forest', view: 'web' });
		journalNav.openSection('notebook');
		journalNav.openAt('wetland');
		expect(journalNav.current()).toEqual({ kind: 'view', tab: 'wetland', view: 'web' });
		expect(journalNav.currentSection()).toBe('animals');
	});
});
