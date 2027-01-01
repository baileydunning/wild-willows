// The Spanish overlay for DATA content, and the places that read it.
//
// i18n-es.test.ts holds the UI catalogs to key parity. Nothing held
// es/content.json to data/*.json, and content() falls back to English without a
// word, so a new decoration, tool tier or field note shipped in English inside a
// Spanish game and no check noticed.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { content, registerCatalog, setLocale, t } from '../../src/i18n/core';
import { HOME_ABILITIES } from '../../src/homeAbilities';
import { recipeUnlockText } from '../../src/unlockText';
import { whyReturnedText } from '../../server/biome';
import { HOME_STYLES, HOME_TRACKS } from '../../server/home';
import template from '../../src/i18n/templates/content.en.json';
import animals1 from '../../data/animals-1.json';
import animals2 from '../../data/animals-2.json';
import objects from '../../data/habitat-objects.json';
import recipes from '../../data/recipes.json';
import enPanels from '../../src/i18n/en/panels.json';
import enServer from '../../src/i18n/en/server.json';
import esPanels from '../../src/i18n/es/panels.json';
import esServer from '../../src/i18n/es/server.json';
import esContent from '../../src/i18n/es/content.json';

type Leaf = string | string[];
function leaves(src: Record<string, any>, prefix = '', out: Record<string, Leaf> = {}): Record<string, Leaf> {
	for (const [k, v] of Object.entries(src)) {
		const key = prefix ? `${prefix} > ${k}` : k;
		if (typeof v === 'string' || Array.isArray(v)) out[key] = v;
		else if (v && typeof v === 'object') leaves(v, key, out);
	}
	return out;
}

const animals: any[] = [...animals1.records, ...animals2.records];

beforeAll(() => {
	registerCatalog('en', { panels: enPanels, server: enServer });
	registerCatalog('es', { panels: esPanels, server: esServer });
	registerCatalog('es', esContent);
	setLocale('es');
});
afterAll(() => setLocale('en'));

// The template is the list of fields; CI's `i18n:extract:check` keeps it current.
describe('es content overlay', () => {
	it('covers every field the data shows a player', () => {
		const es = leaves(esContent.content);
		const missing = Object.keys(leaves(template.content)).filter((k) => !es[k]?.length);
		expect(missing).toEqual([]);
	});
});

describe('text built from data reads as Spanish', () => {
	it('every recipe unlock', () => {
		const bad = recipes.records
			.filter((r: any) => r.unlock)
			.map((r: any) => ({ id: r.id, label: r.unlock.label, text: recipeUnlockText(r) }))
			.filter(({ label, text }) => !text || text === label || /\{\w+\}|unlockNeed|undefined/.test(text));
		expect(bad).toEqual([]);
	});

	it('keeps the data’s own English label in English', () => {
		setLocale('en');
		const off = recipes.records.filter((r: any) => r.unlock && recipeUnlockText(r) !== r.unlock.label);
		setLocale('es');
		expect(off).toEqual([]);
	});

	it('why an animal returned names its habitat, neighbors and weather in Spanish', () => {
		const d = {
			object: new Map(objects.records.map((o: any) => [o.id, o])),
			animal: new Map(animals.map((a) => [a.id, a])),
		};
		const leaks = animals
			.map((a) => whyReturnedText(a, d))
			.filter((s) => /\b(rain|storm|fog|snow|heat|clear|cloudy|spring|summer|autumn|winter|dawn|dusk|night)\b/.test(s));
		expect(leaks).toEqual([]);
		expect(whyReturnedText({ requirements: { objects: { 'rock-pile': 1 } } }, d)).toContain(
			content('habitatObject', 'rock-pile', 'name', 'Rock Pile'),
		);
	});
});

// server/home.ts and src/homeAbilities.ts still carry English names (the server
// returns them), and the screens read the catalog. These hold the two together.
describe('home text in the catalog matches the home it describes', () => {
	it('styles, tracks, floor plans and abilities', () => {
		setLocale('en');
		for (const [id, s] of Object.entries(HOME_STYLES)) expect(t(`server.homeStyle.${id}`)).toBe(s.name);
		for (const [id, tr] of Object.entries(HOME_TRACKS)) {
			expect(t(`panels.home.track.${id}.name`)).toBe(tr.name);
			expect(t(`panels.home.track.${id}.blurb`)).toBe(tr.blurb);
		}
		HOME_TRACKS.space.levels.forEach((l, i) => {
			if (l.label) expect(t(`panels.home.plan.${i + 1}`)).toBe(l.label);
		});
		for (const a of Object.values(HOME_ABILITIES)) {
			expect(t(`panels.home.ability.${a.id}.name`)).toBe(a.name);
			expect(t(`panels.home.ability.${a.id}.blurb`)).toBe(a.blurb);
		}
		setLocale('es');
	});
});
