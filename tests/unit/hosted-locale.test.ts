// The hosted server writes goal/task text in the language each REQUEST asks for
// (Accept-Language), scoped per request so concurrent players don't trade
// languages. Regression for tester feedback: the browser demo showed the goal
// board and hints in English after switching to Spanish.

import { describe, expect, it, afterAll } from 'vitest';
import { pickLocale, hostedLocaleReady } from '../../server/hostedLocale';
import { applyRequestLocale, setRequestLocaleHook } from '../../server/requestLocale';
import { setLocaleResolver, t, content } from '../../src/i18n/core';
import '../../src/i18n/server';

const headers = (lang?: string) => ({ get: (h: string) => (h === 'accept-language' ? (lang ?? null) : null) });

afterAll(() => {
	setLocaleResolver(null);
	setRequestLocaleHook(null);
});

describe('hosted per-request locale', () => {
	it('installs under Node', async () => {
		expect(await hostedLocaleReady).toBe(true);
	});

	it('picks the first supported language, else en', () => {
		expect(pickLocale('es')).toBe('es');
		expect(pickLocale('es-MX,es;q=0.9,en;q=0.8')).toBe('es');
		expect(pickLocale('fr-FR,en;q=0.5')).toBe('en');
		expect(pickLocale('')).toBe('en');
		expect(pickLocale(null)).toBe('en');
	});

	it('scopes the language to each request', async () => {
		const run = (lang: string | undefined) =>
			new Promise<string>((resolve) => {
				setImmediate(async () => {
					applyRequestLocale(headers(lang));
					await new Promise((r) => setTimeout(r, 5)); // let the other request interleave
					resolve(t('server.starter.buildTen', { count: 10 }));
				});
			});
		const [es, en, none] = await Promise.all([run('es'), run('en'), run(undefined)]);
		expect(es).toBe('Fabrica y coloca 10 cosas');
		expect(en).toBe('Craft and place 10 things');
		expect(none).toBe('Craft and place 10 things');
	});

	it('localizes data names used inside goal text', async () => {
		const name = await new Promise<string>((resolve) =>
			setImmediate(() => {
				applyRequestLocale(headers('es'));
				resolve(content('habitatObject', 'forest-restoration-kit', 'name', 'Forest Restoration Kit'));
			}),
		);
		expect(name).toBe('Kit de Restauración del Bosque');
	});
});
