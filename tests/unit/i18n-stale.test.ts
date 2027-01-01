// The rule behind `npm run i18n:stale` (scripts/i18n-stale.mjs). CI runs the script
// over the real catalogs; this pins down what it counts as out of date, since a
// check that quietly matches nothing looks exactly like a passing one.

import { describe, expect, it } from 'vitest';
// @ts-ignore — plain .mjs script, no types
import { compare, stampOf } from '../../scripts/i18n-stale.mjs';

const en = { fact: 'Cubs sleep all winter.' };
const es = { fact: 'Los oseznos duermen todo el invierno.' };
const ledger = { fact: stampOf(en.fact, es.fact) };

describe('compare', () => {
	it('is quiet when nothing has moved', () => {
		expect(compare(en, es, ledger)).toEqual({ untranslatedChange: [], unstamped: [], gone: [] });
	});

	it('flags English that changed under an untouched translation', () => {
		expect(compare({ fact: 'Cubs wake to nurse.' }, es, ledger).untranslatedChange).toEqual(['fact']);
	});

	it('asks for a stamp, not a translation, once both have changed', () => {
		const r = compare({ fact: 'Cubs wake to nurse.' }, { fact: 'Despiertan para mamar.' }, ledger);
		expect(r).toEqual({ untranslatedChange: [], unstamped: ['fact'], gone: [] });
	});

	it('notices a new key and a removed one', () => {
		expect(compare(en, es, {}).unstamped).toEqual(['fact']);
		expect(compare({}, {}, ledger).gone).toEqual(['fact']);
	});

	it('compares line pools by their contents', () => {
		const pool = { lines: ['a', 'b'] };
		const stamped = { lines: stampOf(pool.lines, ['x', 'y']) };
		expect(compare({ lines: ['a', 'c'] }, { lines: ['x', 'y'] }, stamped).untranslatedChange).toEqual(['lines']);
	});
});
