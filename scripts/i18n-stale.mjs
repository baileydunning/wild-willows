#!/usr/bin/env node
// scripts/i18n-stale.mjs — catch translations the English has moved on from.
//
// Key parity can't see this: when a fact is corrected in data/*.json or a line is
// reworded in en/, the old Spanish is still there, still resolves, and now says
// something else. So each locale has a ledger (src/i18n/templates/<locale>.source.json)
// holding, per key, a hash of the English it was translated from and of the
// translation itself.
//
//   node scripts/i18n-stale.mjs            check; exit 1 if anything is out of date
//   node scripts/i18n-stale.mjs --stamp    record every translation that was updated
//   node scripts/i18n-stale.mjs --stamp --accept [key …]
//                                          also record ones where the existing
//                                          translation still holds (a typo fixed,
//                                          a comma moved); all of them, or the keys
//                                          named
//
// Day to day: change the English, change the Spanish, run `npm run i18n:stamp`.
// Zero dependencies.

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const I18N = join(ROOT, 'src', 'i18n');
const TEMPLATES = join(I18N, 'templates');

const hash = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 8);

/** Dot-keys to values; line pools and {one, other} pairs stay whole, as in core.ts. */
function flatten(src, prefix, out) {
	for (const [k, v] of Object.entries(src)) {
		if (k === '_readme') continue;
		const key = prefix ? `${prefix}.${k}` : k;
		const plural = v && typeof v.one === 'string' && typeof v.other === 'string';
		if (typeof v === 'string' || Array.isArray(v) || plural) out[key] = v;
		else if (v && typeof v === 'object') flatten(v, key, out);
	}
	return out;
}

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

/** Every catalog in a locale, flattened under its file name. */
function catalogs(dir) {
	const out = {};
	for (const f of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
		const name = basename(f, '.json');
		const json = readJson(join(dir, f));
		flatten(name === 'content' ? json.content : json, name, out);
	}
	return out;
}

/**
 * Sort every translated key into what its ledger entry says about it.
 *   untranslatedChange  the English changed and the translation did not
 *   unstamped           new, or both changed: done, just not recorded
 */
export function compare(source, translated, ledger) {
	const untranslatedChange = [];
	const unstamped = [];
	for (const key of Object.keys(source)) {
		if (!(key in translated)) continue; // missing outright is the parity checks' job
		const [en, tr] = (ledger[key] || '').split(':');
		const enNow = hash(source[key]);
		const trNow = hash(translated[key]);
		if (en === enNow && tr === trNow) continue;
		if (en && en !== enNow && tr === trNow) untranslatedChange.push(key);
		else unstamped.push(key);
	}
	const gone = Object.keys(ledger).filter((k) => !(k in source) || !(k in translated));
	return { untranslatedChange, unstamped, gone };
}

export const stampOf = (source, translated) => `${hash(source)}:${hash(translated)}`;

function main() {
	const args = process.argv.slice(2);
	const stamp = args.includes('--stamp');
	const accept = args.includes('--accept');
	const only = new Set(args.filter((a) => !a.startsWith('--')));

	const source = catalogs(join(I18N, 'en'));
	flatten(readJson(join(TEMPLATES, 'content.en.json')).content, 'content', source);

	const unknown = [...only].filter((k) => !(k in source));
	if (unknown.length) {
		console.error(`No such key: ${unknown.join(', ')}`);
		process.exit(1);
	}

	const locales = readdirSync(I18N, { withFileTypes: true })
		.filter((e) => e.isDirectory() && e.name !== 'en' && e.name !== 'templates')
		.map((e) => e.name);
	let failed = false;

	for (const locale of locales) {
		const path = join(TEMPLATES, `${locale}.source.json`);
		const ledger = existsSync(path) ? readJson(path) : {};
		const translated = catalogs(join(I18N, locale));
		const { untranslatedChange, unstamped, gone } = compare(source, translated, ledger);

		let stale = untranslatedChange;
		if (stamp) {
			const accepted = accept ? stale.filter((k) => !only.size || only.has(k)) : [];
			stale = stale.filter((k) => !accepted.includes(k));
			for (const k of [...unstamped, ...accepted]) ledger[k] = stampOf(source[k], translated[k]);
			for (const k of gone) delete ledger[k];
			const sorted = Object.fromEntries(Object.entries(ledger).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
			writeFileSync(path, JSON.stringify(sorted, null, '\t') + '\n');
			console.log(`${locale}: recorded ${unstamped.length + accepted.length}, dropped ${gone.length}`);
		}

		if (stale.length) {
			failed = true;
			console.log(`\n${locale}: the English changed and the translation did not (${stale.length}):`);
			for (const k of stale) {
				const show = (v) => JSON.stringify(v).slice(0, 200);
				console.log(`  ${k}\n      en  ${show(source[k])}\n      ${locale}  ${show(translated[k])}`);
			}
			console.log('\nUpdate them, then run `npm run i18n:stamp`.');
			console.log('If the translation still holds as it is: `npm run i18n:stamp -- --accept <key> …`.');
		}
		if (!stamp && (unstamped.length || gone.length)) {
			failed = true;
			console.log(`\n${locale}: translations changed but not recorded (${unstamped.length + gone.length}):`);
			for (const k of [...unstamped, ...gone].slice(0, 20)) console.log(`  ${k}`);
			if (unstamped.length + gone.length > 20) console.log('  …');
			console.log('\nRun `npm run i18n:stamp` and commit the result.');
		}
		if (!failed) console.log(`${locale}: every translation matches the English it was made from.`);
	}
	if (failed) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
