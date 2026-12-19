// Hosted-server language support. Imported ONLY by resources.ts (the Harper
// bundle), never by the solo backend: it pulls in node:async_hooks and the
// Spanish server/content catalogs, neither of which belongs in the renderer.
//
// Why this exists: the browser demo plays against hosted Harper, and before
// this every server-written string (the goal board, task hints, errors, feed
// lines) came back in English no matter what the player picked, because the
// server's copy of the i18n core never left 'en'. The client now sends its
// chosen language as Accept-Language on every call (src/api.ts), rateLimit()
// hands the headers to applyRequestLocale(), and this file scopes that choice
// to the request with AsyncLocalStorage so concurrent players don't trample
// each other's language.

// @ts-ignore — node:async_hooks is provided by the Harper Node runtime (no @types/node here)
import { AsyncLocalStorage } from 'node:async_hooks';
import serverEs from '../src/i18n/es/server.json';
import contentEs from '../src/i18n/es/content.json';
import { registerCatalog, setLocaleResolver } from '../src/i18n/core';
import { setRequestLocaleHook } from './requestLocale';

const SUPPORTED = new Set(['en', 'es']);

registerCatalog('es', { server: serverEs });
registerCatalog('es', contentEs); // already wrapped in { content: … }

const store: { getStore(): string | undefined; enterWith(v: string): void } = new AsyncLocalStorage();
setLocaleResolver(() => store.getStore());

/** First supported primary tag in an Accept-Language value, else 'en'. */
export function pickLocale(header: string | null | undefined): string {
	for (const part of String(header || '').split(',')) {
		const tag = part.split(';')[0].trim().toLowerCase().split('-')[0];
		if (SUPPORTED.has(tag)) return tag;
	}
	return 'en';
}

setRequestLocaleHook((headers) => {
	// Always set it, 'en' included, so a request never inherits a neighbor's.
	store.enterWith(pickLocale(headers?.get?.('accept-language')));
});
