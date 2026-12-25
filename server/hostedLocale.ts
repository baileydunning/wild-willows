// Hosted-server language support.
//
// Why this exists: the browser demo plays against hosted Harper, and before
// this every server-written string (the goal board, task hints, errors, feed
// lines) came back in English no matter what the player picked, because the
// server's copy of the i18n core never left 'en'. The client now sends its
// chosen language as Accept-Language on every call (src/api.ts), rateLimit()
// hands the headers to applyRequestLocale(), and this file scopes that choice
// to the request with AsyncLocalStorage so concurrent players don't trample
// each other's language.
//
// NODE ONLY, AND IT CHECKS. resources.ts imports this, and resources.ts is ALSO
// the in-app solo backend (src/solo/backend.ts imports it into the renderer),
// where node:async_hooks resolves to an empty browser shim. There the solo
// backend shares the UI's i18n core and already follows the player's language,
// so this installs nothing: no resolver, no hook, and the Spanish catalogs are
// not pulled into the renderer's chunk. Constructing AsyncLocalStorage
// unconditionally here broke every solo game at load ("AsyncLocalStorage is not
// a constructor"), which is the bug this guard is for.

// @ts-ignore — node:async_hooks is provided by the Harper Node runtime (no @types/node here)
import * as asyncHooks from 'node:async_hooks';
import { registerCatalog, setLocaleResolver } from '../src/i18n/core';
import { setRequestLocaleHook } from './requestLocale';

const SUPPORTED = new Set(['en', 'es']);

/** First supported primary tag in an Accept-Language value, else 'en'. */
export function pickLocale(header: string | null | undefined): string {
	for (const part of String(header || '').split(',')) {
		const tag = part.split(';')[0].trim().toLowerCase().split('-')[0];
		if (SUPPORTED.has(tag)) return tag;
	}
	return 'en';
}

type Store = { getStore(): string | undefined; enterWith(v: string): void };
const ALS: (new () => Store) | undefined = (asyncHooks as any)?.AsyncLocalStorage;

/** True once the Spanish catalogs are registered; false at once outside Node.
 *  Until it resolves (a moment at boot), a Spanish request gets English text. */
export const hostedLocaleReady: Promise<boolean> =
	typeof ALS === 'function'
		? (async () => {
				const store = new ALS();
				setLocaleResolver(() => store.getStore());
				setRequestLocaleHook((headers) => {
					// Always set it, 'en' included, so a request never inherits a neighbor's.
					store.enterWith(pickLocale(headers?.get?.('accept-language')));
				});
				const [serverEs, contentEs] = await Promise.all([
					import('../src/i18n/es/server.json'),
					import('../src/i18n/es/content.json'),
				]);
				registerCatalog('es', { server: serverEs.default });
				registerCatalog('es', contentEs.default); // already wrapped in { content: … }
				return true;
			})()
		: Promise.resolve(false);
