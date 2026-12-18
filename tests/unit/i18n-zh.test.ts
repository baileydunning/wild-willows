// Simplified Chinese locale regression test, the zh-Hans twin of i18n-es.test.ts:
// the catalogs must mirror en key-for-key (same structure, same {placeholder}
// tokens, same pool lengths), the data-content overlay must cover every field
// the extractor finds, and t() output must actually switch. zh-Hans has no
// simple.json on purpose (see src/i18n/index.ts).

import { describe, expect, it, afterAll } from 'vitest';
import { registerCatalog, setLocale, t, tList, content } from '../../src/i18n/core';
import contentTemplate from '../../src/i18n/templates/content.en.json';

import enApp from '../../src/i18n/en/app.json';
import enPanels from '../../src/i18n/en/panels.json';
import enNarrative from '../../src/i18n/en/narrative.json';
import enServer from '../../src/i18n/en/server.json';
import enGame from '../../src/i18n/en/game.json';
import zhApp from '../../src/i18n/zh-Hans/app.json';
import zhPanels from '../../src/i18n/zh-Hans/panels.json';
import zhNarrative from '../../src/i18n/zh-Hans/narrative.json';
import zhServer from '../../src/i18n/zh-Hans/server.json';
import zhGame from '../../src/i18n/zh-Hans/game.json';
import zhContent from '../../src/i18n/zh-Hans/content.json';

type Val = string | string[] | { one: string; other: string };

/** Flatten with core.ts semantics: pools and plural pairs stay whole. */
function flatten(src: Record<string, unknown>, prefix = '', out: Record<string, Val> = {}): Record<string, Val> {
	for (const [k, v] of Object.entries(src)) {
		const key = prefix ? `${prefix}.${k}` : k;
		if (typeof v === 'string' || Array.isArray(v)) out[key] = v as Val;
		else if (v && typeof v === 'object') {
			const o = v as Record<string, unknown>;
			if (typeof o.one === 'string' && typeof o.other === 'string') out[key] = o as Val;
			else flatten(o, key, out);
		}
	}
	return out;
}

const tokens = (s: string) => new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]));

const en = flatten({ app: enApp, panels: enPanels, narrative: enNarrative, server: enServer, game: enGame });
const zh = flatten({ app: zhApp, panels: zhPanels, narrative: zhNarrative, server: zhServer, game: zhGame });
const skip = (k: string) => k.endsWith('_readme');

afterAll(() => setLocale('en'));

describe('zh-Hans locale', () => {
	it('mirrors every en key (and adds none)', () => {
		const missing = Object.keys(en).filter((k) => !skip(k) && !(k in zh));
		const extra = Object.keys(zh).filter((k) => !skip(k) && !(k in en));
		expect(missing).toEqual([]);
		expect(extra).toEqual([]);
	});

	it('keeps placeholder tokens, plural shape, and pool lengths', () => {
		const problems: string[] = [];
		for (const [k, envRaw] of Object.entries(en)) {
			if (skip(k) || !(k in zh)) continue;
			const zhv = zh[k];
			if (typeof envRaw === 'string') {
				if (typeof zhv !== 'string') problems.push(`${k}: type mismatch`);
				else if ([...tokens(envRaw)].sort().join() !== [...tokens(zhv)].sort().join())
					problems.push(`${k}: tokens differ`);
			} else if (Array.isArray(envRaw)) {
				if (!Array.isArray(zhv)) problems.push(`${k}: expected pool`);
				else if (zhv.length !== envRaw.length) problems.push(`${k}: pool length ${zhv.length} != ${envRaw.length}`);
			} else {
				if (typeof zhv !== 'object' || Array.isArray(zhv)) problems.push(`${k}: expected plural pair`);
			}
		}
		expect(problems).toEqual([]);
	});

	it('switches t()/tList()/content() output live', () => {
		registerCatalog('en', { app: enApp, narrative: enNarrative });
		registerCatalog('zh-Hans', { app: zhApp, narrative: zhNarrative });
		registerCatalog('zh-Hans', zhContent); // self-wrapped { content: … }

		setLocale('en');
		const before = t('app.settings.language');
		setLocale('zh-Hans');
		expect(t('app.settings.language')).not.toBe(before);
		expect(tList('narrative.lines.meadow').length).toBe((enNarrative as any).lines.meadow.length);
		// content overlay: Chinese name resolves, unknown falls back to the English argument
		expect(content('animal', 'grasshopper', 'name', 'Grasshopper')).not.toBe('Grasshopper');
		expect(content('animal', 'not-a-real-animal', 'name', 'Fallback')).toBe('Fallback');
		setLocale('en');
		expect(t('app.settings.language')).toBe(before);
	});

	it('covers every data-content field the extractor finds', () => {
		const want = Object.keys(flatten(contentTemplate as Record<string, unknown>)).filter((k) => !skip(k));
		const have = flatten(zhContent as Record<string, unknown>);
		expect(want.filter((k) => !(k in have))).toEqual([]);
	});

	it('has no em or en dashes (house style)', () => {
		const strip = (o: Record<string, Val>) => Object.entries(o).filter(([k]) => !skip(k));
		const all = JSON.stringify([strip(zh), strip(flatten(zhContent as Record<string, unknown>))]);
		expect(/[\u2013\u2014]/.test(all)).toBe(false);
	});
});
