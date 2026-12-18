import { describe, it, expect } from 'vitest';
import { LESSONS, lessonById, lessonOpen, lessonTier, lessonsIn } from '../../src/lessons';
import { LIVE_STATIONS, STATIONS } from '../../src/stations';
import en from '../../src/i18n/en/narrative.json';
import es from '../../src/i18n/es/narrative.json';
import zh from '../../src/i18n/zh-Hans/narrative.json';

// The lessons behind the stations' lesson fixtures (src/lessons.ts): every one
// belongs to a real fixture, every word it shows exists in both languages, and
// what a lesson steers toward is one of its own options.

const get = (o: any, key: string) => key.split('.').reduce((n, k) => n?.[k], o);
const catalogs = { en, es, 'zh-Hans': zh } as Record<string, any>;

describe('lesson structure', () => {
	it('has unique ids, each a lesson fixture in its own station', () => {
		expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
		for (const l of LESSONS) {
			const f = STATIONS[l.biome].tiers.flatMap((t) => t.fixtures).find((ff) => ff.id === l.id);
			expect(f, l.id).toBeTruthy();
			expect(f!.kind, l.id).toBe('lesson');
		}
	});

	it('covers every lesson fixture in every station', () => {
		for (const b of LIVE_STATIONS) {
			// each tier lists everything inside at that tier, so a fixture repeats up the tiers
			const fixtures = new Set(
				STATIONS[b].tiers.flatMap((t) => t.fixtures.filter((f) => f.kind === 'lesson').map((f) => f.id)),
			);
			const ids = lessonsIn(b).map((l) => l.id);
			expect(ids.sort(), b).toEqual([...fixtures].sort());
		}
	});

	it('steers each choice toward options it actually offers, and sorts every item into a real group', () => {
		const wrong: string[] = [];
		for (const l of LESSONS)
			for (const st of l.steps) {
				if (st.kind === 'choice') {
					if (!st.fits.length) wrong.push(`${l.id}.${st.id}: nothing it steers toward`);
					for (const f of st.fits) if (!st.options.includes(f)) wrong.push(`${l.id}.${st.id}: ${f} is not an option`);
				}
				if (st.kind === 'sort')
					for (const [item, bin] of Object.entries(st.items))
						if (!st.bins.includes(bin)) wrong.push(`${l.id}.${st.id}: ${item} goes in a group that does not exist`);
			}
		expect(wrong).toEqual([]);
	});

	it('cites at least one source', () => {
		for (const l of LESSONS) expect(l.sources.length, l.id).toBeGreaterThan(0);
	});
});

/** Every catalog key a lesson shows. Optional ones (titles, notes) are left out. */
function keysOf(): string[] {
	const keys: string[] = [];
	for (const l of LESSONS) {
		const base = `lessons.${l.id}`;
		keys.push(`${base}.takeaway`);
		for (const st of l.steps) {
			const k = (rest: string) => `${base}.steps.${st.id}.${rest}`;
			if (st.kind === 'read') keys.push(k('text'));
			else keys.push(k('q'));
			if (st.kind === 'choice') for (const o of st.options) keys.push(k(`opts.${o}.label`), k(`opts.${o}.why`));
			if (st.kind === 'sort') {
				for (const b of st.bins) keys.push(k(`bins.${b}`));
				for (const i of Object.keys(st.items)) keys.push(k(`items.${i}`));
			}
		}
	}
	return keys;
}

describe('lesson text', () => {
	for (const lang of ['en', 'es', 'zh-Hans'])
		it(`has every word in ${lang}`, () => {
			const missing = keysOf().filter((k) => typeof get(catalogs[lang], k) !== 'string');
			expect(missing).toEqual([]);
		});

	it('writes no em dashes', () => {
		for (const lang of ['en', 'es', 'zh-Hans']) expect(JSON.stringify(catalogs[lang].lessons)).not.toContain('—');
	});
});

describe('when a lesson is open', () => {
	const save = (stations: Record<string, number> = {}) => ({ unlockedBiomes: ['meadow', 'forest'], stations });

	it('knows which tier adds each lesson', () => {
		expect(lessonTier('track-plate')).toBe(1);
		expect(lessonTier('food-web-table')).toBe(2);
		expect(lessonTier('night-scope')).toBe(3);
		expect(lessonTier('nonsense')).toBe(0);
	});

	it('opens with its station tier, and not in a locked biome', () => {
		expect(lessonOpen(save(), 'track-plate')).toBe(true);
		expect(lessonOpen(save(), 'food-web-table')).toBe(false);
		expect(lessonOpen(save({ forest: 2 }), 'food-web-table')).toBe(true);
		expect(lessonOpen({ unlockedBiomes: ['meadow'] }, 'track-plate')).toBe(false);
		expect(lessonById('observation-board')).toBeUndefined(); // a function fixture, not a lesson
	});
});
