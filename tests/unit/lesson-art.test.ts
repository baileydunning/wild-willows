import { describe, it, expect, vi } from 'vitest';
import { LESSONS } from '../../src/lessons';
import { LESSON_ART } from '../../src/lessonArt';
import { hasGlyph } from '../../src/ui/lessonArt';
import animals1 from '../../data/animals-1.json';
import animals2 from '../../data/animals-2.json';
import objects from '../../data/habitat-objects.json';

// The sprite modules use Phaser only for its color helper.
vi.mock('phaser', () => ({
	default: { Display: { Color: { HexStringToColor: (h: string) => ({ color: parseInt(h.slice(1), 16) }) } } },
}));

// The pictures in the station activities (src/lessonArt.ts): every key names a
// real step and card, every picture is something the game can draw, and every
// card someone picks from or sorts has one.

const ANIMALS = new Set([...animals1.records, ...animals2.records].map((a: any) => a.id));
const OBJECTS = new Set((objects.records as any[]).map((o) => o.id));

describe('lesson art', () => {
	it('has pictures for every lesson and nothing for lessons that do not exist', () => {
		expect(Object.keys(LESSON_ART).sort()).toEqual(LESSONS.map((l) => l.id).sort());
		for (const l of LESSONS) expect(l.art, l.id).toBe(LESSON_ART[l.id]);
	});

	it.each(LESSONS.map((l) => [l.id, l] as const))('%s: every key names a step or one of its cards', (_id, l) => {
		const names = new Set<string>();
		for (const s of l.steps) {
			names.add(s.id);
			if (s.kind === 'choice') for (const o of s.options) names.add(`${s.id}.${o}`);
			if (s.kind === 'sort') {
				for (const i of Object.keys(s.items)) names.add(`${s.id}.${i}`);
				for (const b of s.bins) names.add(`${s.id}.${b}`);
			}
		}
		for (const k of Object.keys(l.art || {})) expect(names.has(k), `${l.id} ${k}`).toBe(true);
	});

	it.each(LESSONS.map((l) => [l.id, l] as const))('%s: every choice, card and group has a picture', (_id, l) => {
		for (const s of l.steps) {
			const need =
				s.kind === 'choice'
					? s.options
					: s.kind === 'sort'
						? [...Object.keys(s.items), ...s.bins]
						: s === l.steps[0]
							? ['']
							: [];
			for (const n of need) {
				const k = n ? `${s.id}.${n}` : s.id;
				expect(l.art?.[k], `${l.id} ${k}`).toBeTruthy();
			}
		}
	});

	it('no group in a sort shares a picture with a card, so the pictures never give the answer away', () => {
		const same: string[] = [];
		for (const l of LESSONS)
			for (const s of l.steps) {
				if (s.kind !== 'sort') continue;
				const cards = new Set(Object.keys(s.items).map((i) => l.art?.[`${s.id}.${i}`]));
				for (const b of s.bins) if (cards.has(l.art?.[`${s.id}.${b}`])) same.push(`${l.id} ${s.id}.${b}`);
			}
		expect(same).toEqual([]);
	});

	it('every picture is one the game can draw', () => {
		const drawable = (ref: string) => {
			const id = ref.slice(2);
			if (ref.startsWith('a:')) return ANIMALS.has(id);
			if (ref.startsWith('o:')) return OBJECTS.has(id);
			if (ref.startsWith('g:')) return hasGlyph(id);
			return false;
		};
		const missing = Object.entries(LESSON_ART).flatMap(([lesson, art]) =>
			Object.entries(art)
				.filter(([, ref]) => !drawable(ref))
				.map(([k, ref]) => `${lesson} ${k} ${ref}`),
		);
		expect(missing).toEqual([]);
	});
});
