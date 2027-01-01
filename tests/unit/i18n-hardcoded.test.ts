// English that never went through the catalogs.
//
// Every other i18n check starts from a key, so text written straight into the code
// is invisible to all of them. This reads the source itself.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseSync } from 'vite';
import { describe, expect, it } from 'vitest';
import { serverFiles } from '../serverSource';

const SRC = join(process.cwd(), 'src');

/** Dev-only, never shown to a player. */
const SKIP = new Set(['ui/DevPanel.tsx']);

/** The same in every language: people's names, and the keyboard's letters key. */
const NOT_TEXT = new Set(['Bailey Dunning', 'Jon Licht', 'ABC']);

/** Attributes a player reads or a screen reader speaks. */
const SPOKEN = new Set(['title', 'aria-label', 'aria-description', 'placeholder', 'alt', 'label']);

const files = (readdirSync(SRC, { recursive: true }) as string[])
	.map((f) => f.replaceAll('\\', '/'))
	.filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.d.ts') && !SKIP.has(f));

/** Literal words in rendered JSX: text children, strings in braces, spoken attributes. */
function literalText(name: string, code: string): string[] {
	const found: string[] = [];
	const add = (value: unknown, at: number) => {
		const text = String(value).replace(/\s+/g, ' ').trim();
		if (!/\p{L}{2,}/u.test(text) || NOT_TEXT.has(text)) return;
		found.push(`${name}:${code.slice(0, at).split('\n').length} ${text.slice(0, 80)}`);
	};
	// What an expression can come out as, without going into calls (t('key'), cls('a')).
	const strings = (e: any): void => {
		if (!e) return;
		if (e.type === 'Literal' && typeof e.value === 'string') add(e.value, e.start);
		else if (e.type === 'TemplateLiteral') {
			for (const q of e.quasis) add(q.value.cooked, q.start);
			e.expressions.forEach(strings);
		} else if (e.type === 'ConditionalExpression') [e.consequent, e.alternate].forEach(strings);
		else if (e.type === 'LogicalExpression') [e.left, e.right].forEach(strings);
		else if (e.type === 'ParenthesizedExpression' || e.type === 'TSAsExpression') strings(e.expression);
	};
	const visit = (n: any): void => {
		if (!n || typeof n !== 'object') return;
		if (Array.isArray(n)) return n.forEach(visit);
		if (n.type === 'JSXText') add(n.value, n.start);
		if (n.type === 'JSXElement' || n.type === 'JSXFragment')
			for (const c of n.children) if (c.type === 'JSXExpressionContainer') strings(c.expression);
		if (n.type === 'JSXAttribute' && SPOKEN.has(n.name?.name))
			strings(n.value?.type === 'JSXExpressionContainer' ? n.value.expression : n.value);
		for (const k in n) if (k !== 'parent') visit(n[k]);
	};
	visit(parseSync(name, code).program);
	return found;
}

describe('the interface', () => {
	it('the scan sees what it is meant to', () => {
		const sample = `const a = <p title="Two words" className="not text">Hello {on ? 'Yes' : t('app.no')}</p>;`;
		expect(literalText('sample.tsx', sample).sort()).toEqual([
			'sample.tsx:1 Hello',
			'sample.tsx:1 Two words',
			'sample.tsx:1 Yes',
		]);
	});

	it('has no text written straight into its components', () => {
		const found = files
			.filter((f) => f.endsWith('.tsx'))
			.flatMap((f) => literalText(f, readFileSync(join(SRC, f), 'utf8')));
		expect(found, 'move these into src/i18n/en and es, and read them with t()').toEqual([]);
	});

	it('formats dates in the game’s language', () => {
		const bad = /\.toLocale(?:Date|Time)?String\(\s*(?:\)|undefined\b)|Intl\.DateTimeFormat\(\s*(?:\)|undefined\b)/;
		const found = files.filter((f) => bad.test(readFileSync(join(SRC, f), 'utf8')));
		expect(found, 'pass dateLocale() from src/i18n').toEqual([]);
	});

	it('reads home styles and upgrade tracks from the catalog, not the server’s English', () => {
		const bad = /(?:homeStyles|homeTracks|homeTrackDefs)[^\n;]*\]\s*\??\.(?:name|blurb)\b/;
		const found = files.filter((f) => bad.test(readFileSync(join(SRC, f), 'utf8')));
		expect(found, "use t('server.homeStyle.…') or t('panels.home.track.…')").toEqual([]);
	});
});

describe('server messages', () => {
	it('never fill in a definition’s English name', () => {
		const found: string[] = [];
		for (const { path, src } of serverFiles()) {
			for (const call of src.matchAll(/\btr\(\s*(?:'[^']*'|`[^`]*`|\w+),\s*\{([^{}]*)\}/g)) {
				const raw = call[1].match(/\b(?!player\b|host\b|user\b)\w+\)?\??\.(?:name|label)\b/);
				if (raw) found.push(`${path}: ${call[0].replace(/\s+/g, ' ').slice(0, 120)}`);
			}
		}
		expect(found, 'use named() from server/names.ts').toEqual([]);
	});
});
