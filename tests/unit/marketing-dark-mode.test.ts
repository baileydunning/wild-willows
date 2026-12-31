import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// The home page's dark palette, scoped to body.marketing at the end of
// ww-dark.css. Two promises are held here: the colors are measured, and the
// scope does not leak. classroom-dark-mode.test.ts keeps the classroom surfaces
// near-neutral, and that only means something if no classroom page can pick up
// the green ones by carrying the class.

const PUBLIC = resolve(__dirname, '../../public');
const CSS = readFileSync(resolve(PUBLIC, 'partials/ww-dark.css'), 'utf8');

const luminance = (hex: string): number => {
	const s = [1, 3, 5].map((i) => {
		const c = parseInt(hex.slice(i, i + 2), 16) / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
};

/** WCAG contrast ratio between two hex colors. */
const ratio = (a: string, b: string): number => {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
};

/** The declarations of the first rule with exactly this selector. */
const rule = (selector: string): string => {
	const at = CSS.indexOf(`\n${selector} {`);
	expect(at, `${selector} should exist in ww-dark.css`).toBeGreaterThan(-1);
	return CSS.slice(at, CSS.indexOf('\n}', at));
};

const tokens = (): Record<string, string> => {
	const out: Record<string, string> = {};
	for (const m of rule("[data-theme='dark'] body.marketing").matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g))
		out[m[1]] = m[2];
	return out;
};

const isMarketing = (page: string) =>
	/<body[^>]*class="[^"]*\bmarketing\b/.test(readFileSync(resolve(PUBLIC, page), 'utf8'));

describe('the home page dark palette', () => {
	const t = tokens();

	it('clears AA for every text color on every surface', () => {
		// --sprout is on the list because the chips and the icon tiles sit on it.
		for (const name of ['ink', 'ink-soft', 'ink-faint', 'green', 'green-deep', 'green-bright', 'gold'])
			for (const surface of ['paper', 'paper-deep', 'panel', 'sprout'])
				expect(ratio(t[name], t[surface]), `--${name} on --${surface}`).toBeGreaterThanOrEqual(4.5);
	});

	it('keeps the primary button label readable on its lighter green', () => {
		expect(ratio('#121314', t.green)).toBeGreaterThanOrEqual(4.5);
	});

	it('gives the button a ledge darker than the button', () => {
		expect(luminance(t['btn-edge'])).toBeLessThan(luminance(t.green));
	});

	it('restates the pressed button, which its own shadow rule would outrank', () => {
		expect(rule("[data-theme='dark'] body.marketing .btn-go:active")).toContain('0 1px 0 var(--btn-edge)');
	});
});

describe('the marketing scope', () => {
	it('is on the home page in both languages', () => {
		expect(isMarketing('landing.html')).toBe(true);
		expect(isMarketing('es/landing.html')).toBe(true);
	});

	it('is on no classroom page', () => {
		const pages = ['', 'es/'].flatMap((dir) =>
			readdirSync(resolve(PUBLIC, dir))
				.filter((f) => /^(learn|teachers|developers)-.*\.html$/.test(f))
				.map((f) => dir + f),
		);
		expect(pages.length).toBeGreaterThan(0);
		for (const page of pages) expect(isMarketing(page), page).toBe(false);
	});
});
