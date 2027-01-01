import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ART, COVERAGE, COVERAGE_KINDS, SHOWCASES, expandPress } from '../../scripts/press-content.mjs';

// /press and /es/press are rendered from the lists in scripts/press-content.mjs.
// These hold the lists to a shape the pages can show, and hold the two built
// pages to the same content.

const root = process.cwd();
const builtPage = (name: string): string => {
	const src = readFileSync(join(root, 'server/pages.ts'), 'utf8');
	const m = new RegExp(`export const ${name}: string = ("(?:[^"\\\\]|\\\\.)*");`).exec(src);
	if (!m) throw new Error(`${name} not found in server/pages.ts. Run npm run build:server`);
	return JSON.parse(m[1]);
};

const LOCALES = ['en', 'es'];
const PAGES = [
	['en', builtPage('pressHtml')],
	['es', builtPage('pressEsHtml')],
] as const;
const ids = (html: string, re: RegExp) => [...html.matchAll(re)].map((m) => m[1]);
const byDate = [...COVERAGE].sort((a: any, b: any) => b.date.localeCompare(a.date));

describe('the coverage list', () => {
	it.each(COVERAGE.map((c: any) => [c.id, c]))('%s is complete and already published', (_id, c: any) => {
		expect(c.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
		// A day of slack: a build can run in a time zone ahead of the publication's.
		expect(Date.parse(c.date)).toBeLessThanOrEqual(Date.now() + 86_400_000);
		if (c.updated) expect(c.updated >= c.date).toBe(true);
		expect(c.url).toMatch(/^https:\/\//);
		expect(COVERAGE_KINDS).toHaveProperty(c.kind);
		for (const l of LOCALES) expect(c.summary[l], `${l} summary`).toBeTruthy();
	});

	it('has no em dashes and no repeated ids', () => {
		expect(JSON.stringify([COVERAGE, SHOWCASES])).not.toContain('\u2014');
		const all = [...COVERAGE, ...SHOWCASES].map((x: any) => x.id);
		expect(new Set(all).size).toBe(all.length);
	});
});

describe('the Upcoming label', () => {
	const render = (today: string) => expandPress('<!-- @press showcases -->', 'en', today);

	it('stays through the last day of an event and is gone the day after', () => {
		const next: any = SHOWCASES.find((s: any) => s.id === 'game-on-expo-2027');
		expect(render(next.end)).toContain(`data-until="${next.end}"`);
		expect(render('2027-01-18')).not.toContain('data-until');
	});

	it('refuses a marker it does not know', () => {
		expect(() => expandPress('<!-- @press nope -->', 'en')).toThrow(/unknown block/);
	});
});

describe.each(PAGES)('the built %s press page', (_locale, html) => {
	it('leaves no marker behind', () => {
		expect(html).not.toMatch(/<!--\s*@press/);
	});

	it('shows every article, newest first', () => {
		expect(ids(html, /id="coverage-([\w-]+)"/g)).toEqual(byDate.map((c: any) => c.id));
	});

	it('puts every piece of art in the gallery and counts the ones not on the page', () => {
		const dialog = /<dialog[\s\S]*?<\/dialog>/.exec(html)![0];
		expect(ids(dialog, /src="\/img\/([^"]+)"/g)).toEqual(ART.map((a: any) => a.img));
		for (const a of ART as any[]) expect(existsSync(join(root, 'public/img', a.img)), a.img).toBe(true);
		const shown = ids(html, /data-art="(\d+)"/g).length - 1; // the "+N" tile is not itself shown art
		expect(html).toContain(`>+${ART.length - shown}</span>`);
	});

	it('keeps events out of the coverage section', () => {
		const coverage = /<section[^>]*id="coverage"[\s\S]*?<\/section>/.exec(html)![0];
		for (const s of SHOWCASES as any[]) expect(coverage).not.toContain(s.name);
	});

	it('describes the same articles in its structured data', () => {
		const blocks = ids(html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g).map((b) => JSON.parse(b));
		const game = blocks.find((b) => b.subjectOf);
		expect(game.subjectOf.map((a: any) => a.url)).toEqual(byDate.map((c: any) => c.url));
	});
});

it('the two languages have the same sections in the same order', () => {
	const sections = PAGES.map(([, html]) => ids(html, /<section[^>]*\sid="([^"]+)"/g));
	expect(sections[1]).toEqual(sections[0]);
});
