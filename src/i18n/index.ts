// i18n entry for the app (React UI + Phaser). Registers every English catalog
// and restores the saved language. Import `t` from here in client code; server
// code imports from './server' instead (smaller bundle).
//
// Adding a language later:
//   1. Create src/i18n/<locale>/*.json mirroring the en catalogs (use
//      `node scripts/i18n-extract.mjs` for the data-content overlay template).
//   2. Register them below (or lazy-load, then registerCatalog + setLocale).
//   3. Add the locale to LOCALE_NAMES so Settings can offer it.

import appEn from './en/app.json';
import panelsEn from './en/panels.json';
import narrativeEn from './en/narrative.json';
import serverEn from './en/server.json';
import gameEn from './en/game.json';
import simpleEn from './en/simple.json';
import { registerCatalog, setLocale, getLocale, onLocaleChange, simpleLocale } from './core';

registerCatalog('en', {
	app: appEn,
	panels: panelsEn,
	narrative: narrativeEn,
	server: serverEn,
	game: gameEn,
});
// Plain-language overlay (the "simpler wording" accessibility option). Ships with
// English because it's the default language; it only takes effect when the pref
// is on, and any key it doesn't cover falls through to the normal text.
registerCatalog(simpleLocale('en'), simpleEn);

/** Languages offered in Settings, in display order. */
export const LOCALE_NAMES: Record<string, string> = {
	en: 'English',
	es: 'Español',
};

// Non-English catalogs load on demand (dynamic imports → their own Vite chunks),
// so players who stay in English never download them. Each loader registers
// every catalog for its locale, including the data-content overlay.
const LOCALE_LOADERS: Record<string, () => Promise<void>> = {
	es: async () => {
		const [app, panels, narrative, server, game, content, simple] = await Promise.all([
			import('./es/app.json'),
			import('./es/panels.json'),
			import('./es/narrative.json'),
			import('./es/server.json'),
			import('./es/game.json'),
			import('./es/content.json'),
			import('./es/simple.json'),
		]);
		registerCatalog('es', {
			app: app.default,
			panels: panels.default,
			narrative: narrative.default,
			server: server.default,
			game: game.default,
		});
		registerCatalog('es', content.default); // already wrapped in { content: … }
		registerCatalog(simpleLocale('es'), simple.default);
	},
};
const loadedLocales = new Set(['en']);

const STORAGE_KEY = 'ww:locale';

/** Persist + apply a language choice (loading its catalogs if needed). */
export async function chooseLocale(locale: string): Promise<void> {
	if (!(locale in LOCALE_NAMES)) return;
	try {
		localStorage.setItem(STORAGE_KEY, locale);
	} catch {
		/* storage unavailable (private mode etc.) — still applies for the session */
	}
	await applyLocale(locale);
}

/**
 * The locale to format dates and times in. The browser's own regional format when
 * it is already in the game's language (so es-MX stays es-MX, and English players
 * see what they always did); otherwise the game's language, so a Spanish player on
 * an English system doesn't read "Dec 31" in a Spanish sentence.
 */
export function dateLocale(): string | undefined {
	const locale = getLocale();
	if (locale === 'en') return undefined;
	const own = typeof navigator === 'undefined' ? '' : String(navigator.language || '');
	return own.toLowerCase().split('-')[0] === locale ? undefined : locale;
}

/** Apply without saving it — for the first-run guess from the browser. */
async function applyLocale(locale: string): Promise<void> {
	if (!loadedLocales.has(locale)) {
		await LOCALE_LOADERS[locale]?.();
		loadedLocales.add(locale);
	}
	setLocale(locale);
}

/** `?lang=` on the address, if it names a language we ship. Removed from the
 *  address once read, so a reload or a shared link does not keep forcing it. */
function linkLocale(): string | null {
	if (typeof location === 'undefined') return null;
	try {
		const url = new URL(location.href);
		const lang = (url.searchParams.get('lang') || '').toLowerCase();
		if (!url.searchParams.has('lang')) return null;
		url.searchParams.delete('lang');
		history.replaceState(history.state, '', url.pathname + url.search + url.hash);
		return lang in LOCALE_NAMES ? lang : null;
	} catch {
		return null;
	}
}

/** The first of the browser's preferred languages that we ship, if any. */
function browserLocale(): string | null {
	if (typeof navigator === 'undefined') return null;
	const prefs = navigator.languages?.length ? navigator.languages : [navigator.language];
	for (const tag of prefs) {
		const base = String(tag || '')
			.toLowerCase()
			.split('-')[0];
		if (base in LOCALE_NAMES) return base;
	}
	return null;
}

// Restore the saved language at import time. Catalog loading is async, so we
// expose `localeReady` — main.tsx awaits it before the first render so that
// server-derived text (daily tasks) and the narrative feed are generated in the
// saved language from the start, instead of baking in English for a beat.
export const localeReady: Promise<void> = (async () => {
	try {
		// A link from the website carries the language the visitor was reading in
		// (play.wildwillows.app/?lang=es), so going from the Spanish site to the
		// game stays in Spanish, and the English site stays in English. It counts
		// as a choice and is saved; the parameter is then dropped from the address.
		const fromLink = linkLocale();
		if (fromLink) {
			if (fromLink !== getLocale()) await chooseLocale(fromLink);
			else localStorage.setItem(STORAGE_KEY, fromLink);
			return;
		}
		const saved = localStorage.getItem(STORAGE_KEY);
		if (saved && saved in LOCALE_NAMES) {
			if (saved !== getLocale()) await chooseLocale(saved);
		} else {
			// First run, nothing chosen yet: start in the browser's language when we
			// have it, so a Spanish-speaking player isn't dropped into English and
			// left to hunt for the setting. Not saved — the title-screen language
			// button (or Settings) is where an explicit choice gets remembered.
			const guess = browserLocale();
			if (guess && guess !== getLocale()) await applyLocale(guess);
		}
	} catch {
		/* storage unavailable */
	}
})();

/**
 * Keep `<html lang>` in step with the chosen language.
 *
 * It is what a screen reader picks its pronunciation from, and it is also how
 * the stylesheet knows which language it is laying out: the top-left HUD column
 * is sized per language (`:root:lang(es)` in styles.css), because Spanish needs
 * about half again the width for the same goal line and English shouldn't be
 * padded out to match. index.html ships `lang="en"`, so this only has work to do
 * once a player picks something else — but it is wired as a subscription rather
 * than a line inside chooseLocale() so that ANY path to a locale change, a bare
 * setLocale() included, lands here too.
 *
 * Lives here rather than in core.ts, which is deliberately free of DOM, storage
 * and Node APIs so the same module can run inside the server bundle.
 */
if (typeof document !== 'undefined') {
	const reflectLang = () => {
		document.documentElement.lang = getLocale();
	};
	onLocaleChange(reflectLang);
	reflectLang();
}

export {
	t,
	tList,
	content,
	hasKey,
	getLocale,
	setLocale,
	onLocaleChange,
	availableLocales,
	setSimpleText,
	isSimpleText,
	simpleLocale,
} from './core';
export type { Params } from './core';
