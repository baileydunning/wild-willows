// Press coverage and in-person showcases for /press and /es/press.
//
// THE ONE PLACE TO EDIT. Both pages, and the structured data in both, are
// rendered from the lists below. The pages carry only a marker:
//
//   <!-- @press coverage -->    the articles, newest first
//   <!-- @press showcases -->   the in-person events, newest first
//   <!-- @press art -->         key art and store headers, with their gallery
//   <!-- @press jsonld -->      the same articles for search engines
//
// scripts/build-pages.mjs and scripts/serve-pages.mjs both expand them through
// expandPress(), so the preview shows what ships.
//
// TO ADD AN ARTICLE: add an entry to COVERAGE, in any position (the list is
// sorted by date), then run `npm run build:server`. Published pieces only.
// Nothing pending, promised or in review goes here. An event is not coverage;
// it goes in SHOWCASES.
//
// tests/unit/press-content.test.ts checks both lists and the built pages.

import { DEFAULT_LOCALE, SITE_ORIGIN } from './site-pages.mjs';

/** What sort of piece it is. Shown on the page, so a listing never reads as a review. */
export const COVERAGE_KINDS = {
	feature: { en: 'Editorial feature', es: 'Reportaje', schema: 'Article' },
	handsOn: { en: 'Hands-on first look', es: 'Primeras impresiones', schema: 'Article' },
	listing: { en: 'Directory listing', es: 'Ficha en directorio', schema: 'WebPage' },
};

/**
 * `id`      — the #coverage-<id> anchor, so one article can be linked directly.
 * `title`   — as published, in the language it was published in (`lang`).
 * `date`    — publication date, YYYY-MM-DD. `updated` and `author` are optional.
 * `note`    — optional distinction the publication itself gave the piece.
 */
export const COVERAGE = [
	{
		id: 'cozygg',
		outlet: 'CozyGG',
		kind: 'handsOn',
		title: 'Wild Willows Brings Wildlife Back One Habitat at a Time',
		lang: 'en',
		url: 'https://www.cozygg.com/wild-willows-browser-demo-first-look/',
		date: '2026-12-30',
		author: 'Yassine Arh',
		summary: {
			en: 'Time spent with the free browser demo, with CozyGG’s own screenshots, comments from the developer and a look at the ecological relationships behind the game.',
			es: 'Una partida a la demo gratuita del navegador, con capturas propias de CozyGG, comentarios del desarrollador y un vistazo a las relaciones ecológicas detrás del juego.',
		},
	},
	{
		id: 'gameschart',
		outlet: 'GamesChart',
		kind: 'listing',
		title: 'Wild Willows',
		lang: 'en',
		url: 'https://gameschart.com/indie-games/wild-willows/',
		date: '2026-12-16',
		updated: '2026-12-28',
		author: 'Aashish Khakhar',
		summary: {
			en: 'A profile in the site’s indie games section, covering the restoration mechanics, platforms, screenshots and educational resources.',
			es: 'Un perfil en la sección de juegos independientes del sitio, con las mecánicas de restauración, las plataformas, capturas y recursos educativos.',
		},
	},
	{
		id: 'phaser',
		outlet: 'Phaser',
		kind: 'feature',
		note: { en: 'Staff Pick', es: 'Staff Pick (selección del equipo)' },
		title: 'Wild Willows: A Cozy Nature-Restoration Sim Built with Phaser 3 and React',
		lang: 'en',
		url: 'https://phaser.io/news/2026/08/wild-willows-phaser-cozy-restoration-sim',
		date: '2026-09-04',
		summary: {
			en: 'How the game is built: art drawn in code, a Phaser scene with a React interface, the accessibility settings and the public ecology API.',
			es: 'Cómo está construido el juego: arte dibujado con código, una escena de Phaser con una interfaz en React, las opciones de accesibilidad y la API pública de ecología.',
		},
	},
];

/**
 * `start` / `end` — YYYY-MM-DD, or just YYYY-MM when only the month is known.
 * "Upcoming" is worked out from the dates, and the page drops the label itself
 * once the last day has passed, so it cannot go stale between deploys.
 */
export const SHOWCASES = [
	{
		id: 'game-on-expo-2027',
		name: 'Game On Expo Indie Gaming Showcase',
		url: 'https://www.gameonexpo.com/',
		start: '2027-01-15',
		end: '2027-01-17',
		place: { en: 'Phoenix Convention Center, Phoenix, Arizona', es: 'Phoenix Convention Center, Phoenix, Arizona' },
	},
	{
		id: 'spoons-2026',
		name: 'Spoons Indie Games Showcase',
		start: '2026-08',
		place: { en: 'Colorado', es: 'Colorado' },
	},
];

/**
 * Key art and headers. The first is shown large, the next ART_TILES as tiles, and
 * whatever is left sits behind the "+N" tile, which opens the gallery. `img` is in
 * public/img/; `sizes` is what the press kit zip carries at full size, so anything
 * added here goes in the zip too.
 */
const ART_TILES = 5;
export const ART = [
	{
		img: 'press-key-art-552106ae.webp',
		width: 1400,
		height: 776,
		sizes: '2100×1164, 1920×1080',
		name: { en: 'Key art', es: 'Arte principal' },
		alt: {
			en: 'Wild Willows key art: the Wild Willows wordmark on a cream band between six caretaker characters, above and below a grid of animal portraits in six colored columns, one for each biome.',
			es: 'Arte principal de Wild Willows: el logotipo de Wild Willows en una franja crema entre seis personajes cuidadores, encima y debajo de una cuadrícula de retratos de animales en seis columnas de colores, una por bioma.',
		},
	},
	{
		img: 'press-banner-609cfe48.webp',
		width: 1400,
		height: 467,
		sizes: '2100×700, 1500×500',
		name: { en: 'Banner', es: 'Banner' },
		alt: {
			en: 'A wide 3 to 1 Wild Willows banner: the wordmark and six characters on a cream band, with one row of animal portraits above and below.',
			es: 'Un banner ancho de Wild Willows en proporción 3 a 1: el logotipo y seis personajes en una franja crema, con una fila de retratos de animales arriba y otra abajo.',
		},
	},
	{
		img: 'press-itch-cover-b05add0f.webp',
		width: 1260,
		height: 1000,
		sizes: '1260×1000',
		name: { en: 'itch.io cover', es: 'Portada de itch.io' },
		alt: {
			en: 'The Wild Willows wordmark over six side-by-side scenes: meadow, forest, wetland, desert, mountains and shore, each with its plants and animals.',
			es: 'El logotipo de Wild Willows sobre seis escenas contiguas: pradera, bosque, humedal, desierto, montañas y costa, cada una con sus plantas y animales.',
		},
	},
	{
		img: 'press-steam-main-cbcf9398.webp',
		width: 1232,
		height: 706,
		sizes: '1232×706',
		name: { en: 'Steam main capsule', es: 'Cápsula principal de Steam' },
		alt: {
			en: 'The Wild Willows wordmark on two lines above the six biome scenes.',
			es: 'El logotipo de Wild Willows en dos líneas sobre las seis escenas de los biomas.',
		},
	},
	{
		img: 'press-steam-vertical-4a00e0aa.webp',
		width: 748,
		height: 896,
		sizes: '748×896',
		name: { en: 'Steam vertical capsule', es: 'Cápsula vertical de Steam' },
		alt: {
			en: 'A tall version with the wordmark at the top and the six biome scenes in two rows of three.',
			es: 'Una versión vertical con el logotipo arriba y las seis escenas de los biomas en dos filas de tres.',
		},
	},
	{
		img: 'press-steam-hero-c3944a9b.webp',
		width: 1920,
		height: 620,
		sizes: '3840×1240',
		name: { en: 'Steam library hero', es: 'Imagen principal de la biblioteca de Steam' },
		alt: {
			en: 'A very wide scene of all six biomes with their plants and animals and no text.',
			es: 'Una escena muy ancha de los seis biomas con sus plantas y animales, sin texto.',
		},
	},
	{
		img: 'press-steam-header-02d9405f.webp',
		width: 920,
		height: 430,
		sizes: '920×430',
		name: { en: 'Steam header', es: 'Cabecera de Steam' },
		alt: {
			en: 'A wide header with the Wild Willows wordmark on one line above the six biome scenes.',
			es: 'Una cabecera ancha con el logotipo de Wild Willows en una línea sobre las seis escenas de los biomas.',
		},
	},
	{
		img: 'press-steam-library-8638a579.webp',
		width: 600,
		height: 900,
		sizes: '600×900',
		name: { en: 'Steam library capsule', es: 'Cápsula de la biblioteca de Steam' },
		alt: {
			en: 'A 2 to 3 portrait cover with the wordmark above two rows of biome scenes.',
			es: 'Una portada vertical de 2 a 3 con el logotipo sobre dos filas de escenas de los biomas.',
		},
	},
	{
		img: 'press-steam-small-f8e44723.webp',
		width: 462,
		height: 174,
		sizes: '462×174',
		name: { en: 'Steam small capsule', es: 'Cápsula pequeña de Steam' },
		alt: {
			en: 'A small banner filled by the Wild Willows wordmark, with the biomes behind it.',
			es: 'Un banner pequeño ocupado por el logotipo de Wild Willows, con los biomas detrás.',
		},
	},
	{
		img: 'press-steam-logo-2c5467f5.webp',
		width: 1280,
		height: 270,
		sizes: '1280×270',
		name: { en: 'Steam library logo', es: 'Logotipo de la biblioteca de Steam' },
		alt: {
			en: 'The Wild Willows wordmark in cream with a soft shadow, on a transparent background.',
			es: 'El logotipo de Wild Willows en crema con una sombra suave, sobre fondo transparente.',
		},
	},
	{
		img: 'press-steam-background-52c54ce2.webp',
		width: 1400,
		height: 789,
		sizes: '1438×810',
		name: { en: 'Steam page background', es: 'Fondo de página de Steam' },
		alt: {
			en: 'A dark, blurred version of the six biome scenes.',
			es: 'Una versión oscura y desenfocada de las seis escenas de los biomas.',
		},
	},
	{
		img: 'press-title-strip-c627b3dc.webp',
		width: 1400,
		height: 158,
		sizes: '2100×237',
		name: { en: 'Title strip', es: 'Franja de título' },
		alt: {
			en: 'A thin cream strip with the Wild Willows wordmark in the middle and three caretaker characters on each side.',
			es: 'Una franja crema delgada con el logotipo de Wild Willows en el centro y tres personajes cuidadores a cada lado.',
		},
	},
	{
		img: 'press-social-1048c2b8.webp',
		width: 1200,
		height: 630,
		sizes: '1200×630',
		name: { en: 'Social image', es: 'Imagen para redes' },
		alt: {
			en: 'The key art cropped for link previews: the wordmark and characters between two blocks of animal portraits.',
			es: 'El arte principal recortado para vistas previas de enlaces: el logotipo y los personajes entre dos bloques de retratos de animales.',
		},
	},
];

const STRINGS = {
	en: {
		by: 'By',
		updated: 'Updated',
		upcoming: 'Upcoming',
		gallery: 'Key art and headers',
		all: 'See all',
		close: 'Close',
		prev: 'Previous image',
		next: 'Next image',
	},
	es: {
		by: 'Por',
		updated: 'Actualizado el',
		upcoming: 'Próximamente',
		gallery: 'Arte principal y cabeceras',
		all: 'Ver las',
		close: 'Cerrar',
		prev: 'Imagen anterior',
		next: 'Imagen siguiente',
	},
};

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const newestFirst = (key) => (a, b) => b[key].localeCompare(a[key]);

/** "December 30, 2026" / "30 de diciembre de 2026"; a bare YYYY-MM has no day. */
const formatDate = (iso, locale, end) => {
	const fmt = new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : locale, {
		year: 'numeric',
		month: 'long',
		...(iso.length > 7 && { day: 'numeric' }),
		timeZone: 'UTC',
	});
	if (!end || end === iso) return fmt.format(new Date(iso));
	return fmt.formatRange(new Date(iso), new Date(end)).replace(/\s*–\s*/, '–');
};

const time = (iso, locale) => `<time datetime="${iso}">${formatDate(iso, locale)}</time>`;

const renderCoverage = (locale) => {
	const t = STRINGS[locale];
	const rows = [...COVERAGE].sort(newestFirst('date')).map((c) => {
		const kind = [COVERAGE_KINDS[c.kind][locale], c.note?.[locale]].filter(Boolean).join(' &middot; ');
		const lang = c.lang === locale ? '' : ` lang="${c.lang}" hreflang="${c.lang}"`;
		return [
			`    <li class="log-row" id="coverage-${c.id}">`,
			`      <div class="log-meta"><b>${escapeHtml(c.outlet)}</b><span>${time(c.date, locale)}</span>${
				c.updated ? `<span>${t.updated} ${time(c.updated, locale)}</span>` : ''
			}</div>`,
			'      <div>',
			`        <p class="log-kind">${kind}</p>`,
			`        <h3><a href="${escapeHtml(c.url)}" rel="noopener"${lang}>${escapeHtml(c.title)}</a></h3>`,
			`        <p>${escapeHtml(c.summary[locale])}</p>`,
			...(c.author ? [`        <p class="log-by">${t.by} ${escapeHtml(c.author)}</p>`] : []),
			'      </div>',
			'    </li>',
		].join('\n');
	});
	return `<ul class="log">\n${rows.join('\n')}\n  </ul>`;
};

const renderShowcases = (locale, today) => {
	const t = STRINGS[locale];
	const rows = [...SHOWCASES].sort(newestFirst('start')).map((s) => {
		const last = s.end || s.start;
		const when = formatDate(s.start, locale, s.end);
		const name = escapeHtml(s.name);
		return [
			`    <li class="log-row" id="showcase-${s.id}">`,
			// Capitalized because a Spanish month name is lowercase and this starts the line.
			`      <div class="log-meta"><b>${when[0].toUpperCase()}${when.slice(1)}</b>${
				last >= today.slice(0, last.length) ? `<span data-until="${last}">${t.upcoming}</span>` : ''
			}</div>`,
			'      <div>',
			`        <h3>${s.url ? `<a href="${escapeHtml(s.url)}" rel="noopener">${name}</a>` : name}</h3>`,
			`        <p>${escapeHtml(s.place[locale])}</p>`,
			'      </div>',
			'    </li>',
		].join('\n');
	});
	return `<ul class="log">\n${rows.join('\n')}\n  </ul>`;
};

const renderArt = (locale) => {
	const t = STRINGS[locale];
	const image = (a, extra = '') =>
		`<img decoding="async"${extra} width="${a.width}" height="${a.height}" src="/img/${a.img}" alt="${escapeHtml(a.alt[locale])}">`;
	const caption = (a) => `<figcaption><b>${escapeHtml(a.name[locale])}</b> &middot; ${a.sizes}</figcaption>`;
	// Plain links to the image, so they still work with no script. data-art is the
	// slide the gallery opens on.
	const link = (a, i, inner, extra = '') =>
		`<a class="win" href="/img/${a.img}" data-art="${i}" aria-haspopup="dialog"${extra}>${inner}</a>`;

	const [lead, ...rest] = ART;
	const tiles = rest.slice(0, ART_TILES);
	const more = rest.length - tiles.length;
	const next = ART[ART_TILES + 1];
	const all = `${t.all} ${ART.length}`;
	return [
		`<figure class="tile wide">${link(lead, 0, image(lead))}${caption(lead)}</figure>`,
		'  <div class="art-tiles">',
		...tiles.map(
			(a, i) => `    <figure class="tile">${link(a, i + 1, image(a, ' loading="lazy"'))}${caption(a)}</figure>`,
		),
		...(more > 0
			? [
					`    <div class="tile">${link(
						next,
						ART_TILES + 1,
						`<img decoding="async" loading="lazy" width="${next.width}" height="${next.height}" src="/img/${next.img}" alt=""><span class="art-more" aria-hidden="true">+${more}</span>`,
						` aria-label="${all}"`,
					)}<p class="art-all" aria-hidden="true"><b>${all}</b></p></div>`,
				]
			: []),
		'  </div>',
		`  <dialog class="gallery" id="art-gallery" aria-label="${t.gallery}">`,
		...ART.map(
			(a, i) =>
				`    <figure hidden>${image(a, ' loading="lazy"')}<figcaption aria-live="polite"><b>${escapeHtml(a.name[locale])}</b> &middot; ${a.sizes}<span>${i + 1} / ${ART.length}</span></figcaption></figure>`,
		),
		`    <button type="button" class="g-prev" aria-label="${t.prev}">‹</button>`,
		`    <button type="button" class="g-next" aria-label="${t.next}">›</button>`,
		`    <button type="button" class="g-close" aria-label="${t.close}">×</button>`,
		'  </dialog>',
	].join('\n');
};

const renderJsonLd = (locale) => {
	const page = `${SITE_ORIGIN}${locale === DEFAULT_LOCALE ? '' : `/${locale}`}/press`;
	const doc = {
		'@context': 'https://schema.org',
		'@type': 'VideoGame',
		name: 'Wild Willows',
		url: `${SITE_ORIGIN}/`,
		mainEntityOfPage: page,
		subjectOf: [...COVERAGE].sort(newestFirst('date')).map((c) => ({
			'@type': COVERAGE_KINDS[c.kind].schema,
			[COVERAGE_KINDS[c.kind].schema === 'Article' ? 'headline' : 'name']: c.title,
			url: c.url,
			datePublished: c.date,
			...(c.updated && { dateModified: c.updated }),
			inLanguage: c.lang,
			...(c.author && { author: { '@type': 'Person', name: c.author } }),
			publisher: { '@type': 'Organization', name: c.outlet },
		})),
	};
	// "<" is escaped so no title can ever close the script element.
	const json = JSON.stringify(doc, null, '\t').replace(/</g, '\\u003c');
	return `<script type="application/ld+json">\n${json}\n</script>`;
};

const RENDER = { coverage: renderCoverage, showcases: renderShowcases, art: renderArt, jsonld: renderJsonLd };
const MARKER = /<!--\s*@press\s+(\w+)\s*-->/g;

/** Replace every @press marker in a page. Pages without one come back untouched. */
export const expandPress = (html, locale, today = new Date().toISOString().slice(0, 10)) =>
	html.replace(MARKER, (_match, block) => {
		if (!RENDER[block]) throw new Error(`press-content: unknown block "@press ${block}".`);
		return RENDER[block](locale, today);
	});
