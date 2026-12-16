// The dogs, drawn from the same primitives as every other sprite. Two pictures
// per breed:
//
//   `dog-<breed id>`     a standing side view facing right, feet on the bottom
//                        edge so the world can anchor a dog by its paws;
//   `dogface-<breed id>` a head-on portrait, for the journal, where a row of
//                        faces is the quickest way to see which dogs you have.
//
// Every breed is the same dog built from parts (body, legs, head, ears, tail)
// with its own coat, markings, ear set, tail and size, because that is what
// tells breeds apart at a glance: a husky's pricked ears and curled tail, a
// dalmatian's spots, a Saint Bernard's bulk, a Great Pyrenees' big head and the
// plumed tail it carries up over its back.
//
// Nothing may be drawn past a canvas edge, or a nose or an ear tip is cut off
// where the picture is cropped: tests/unit/dog-sprites.test.ts records every
// shape each picture draws and checks it stays inside.

import { C, def } from './canvas';
import type { G, SpriteSet } from './canvas';
import { spriteDataUri } from './svg';
import { DOG_BREEDS, type DogBreedDef } from '../../dogs';

type Ears = 'prick' | 'drop' | 'semi';
/** plume: full and low · wheel: plumed and carried up over the back (Great
 *  Pyrenees) · brush: long and low with a white tip (Border Collie) · curl ·
 *  straight · bob · thin. */
type Tail = 'plume' | 'wheel' | 'brush' | 'curl' | 'straight' | 'bob' | 'thin';
type Pattern = 'solid' | 'tux' | 'saddle' | 'spots' | 'merle' | 'mask' | 'speckle' | 'blaze' | 'patches';

interface Look {
	ears: Ears;
	tail: Tail;
	pattern: Pattern;
	/** Tight curls all over (Portuguese Water Dog). */
	curly?: boolean;
	/** A long, thick coat: a ruff at the neck and a few soft tufts along the
	 *  back, rather than a body made of puffs. */
	thick?: boolean;
	/** Copper points on the legs and face (Aussie, cattle dog). */
	points?: string;
	/** Head size against the body, for the big-headed breeds. */
	head?: number;
	/** Ear colour where it is not the coat's (the Great Pyrenees' pale badger). */
	earColor?: string;
}

const LOOKS: Record<string, Look> = {
	'great-pyrenees': { ears: 'drop', tail: 'wheel', pattern: 'solid', thick: true, head: 1.18, earColor: '#d9ccb0' },
	'border-collie': { ears: 'semi', tail: 'brush', pattern: 'tux' },
	'australian-shepherd': { ears: 'semi', tail: 'bob', pattern: 'merle', points: '#b5652f' },
	'german-shepherd': { ears: 'prick', tail: 'plume', pattern: 'saddle' },
	'portuguese-water-dog': { ears: 'drop', tail: 'curl', pattern: 'tux', curly: true },
	'chesapeake-bay-retriever': { ears: 'drop', tail: 'straight', pattern: 'solid' },
	'australian-cattle-dog': { ears: 'prick', tail: 'straight', pattern: 'speckle', points: '#b5652f' },
	dalmatian: { ears: 'drop', tail: 'thin', pattern: 'spots' },
	'siberian-husky': { ears: 'prick', tail: 'curl', pattern: 'mask' },
	'saint-bernard': { ears: 'drop', tail: 'plume', pattern: 'patches', head: 1.15 },
	newfoundland: { ears: 'drop', tail: 'plume', pattern: 'solid', thick: true, head: 1.2 },
	'nova-scotia-duck-tolling-retriever': { ears: 'drop', tail: 'plume', pattern: 'blaze' },
};

/** Scale by size class, and the canvas each one needs: room for the tail on the
 *  left, the nose on the right and a pricked ear on top, with a pixel to spare. */
const SIZE: Record<DogBreedDef['size'], { k: number; w: number; h: number }> = {
	medium: { k: 0.78, w: 68, h: 52 },
	large: { k: 0.9, w: 78, h: 60 },
	giant: { k: 1.05, w: 90, h: 70 },
};

/** The portrait canvas. Square, so a row of faces lines up. */
export const PORTRAIT = 48;

const NOSE = '#1b1816';
const INNER_EAR = '#e7b9a6';

/** A coat color darkened (f < 1) or lightened (f > 1), for ears and the far legs. */
function shade(hex: string, f: number): string {
	const n = parseInt(hex.slice(1), 16);
	const ch = (v: number) => Math.max(0, Math.min(255, Math.round(f < 1 ? v * f : v + (255 - v) * (f - 1))));
	const r = ch((n >> 16) & 255);
	const gg = ch((n >> 8) & 255);
	const b = ch(n & 255);
	return `#${((r << 16) | (gg << 8) | b).toString(16).padStart(6, '0')}`;
}

/** The colours every picture of a breed shares. */
function palette(breed: DogBreedDef) {
	const look = LOOKS[breed.id];
	const [base, mark] = breed.coat;
	// Ears and the far side of the body a shade off the coat, so a white or black
	// dog still shows its shape. Very dark coats go lighter instead.
	const lum = parseInt(base.slice(1, 3), 16) + parseInt(base.slice(3, 5), 16) + parseInt(base.slice(5, 7), 16);
	const darkCoat = lum < 150;
	const dark = darkCoat ? shade(base, 1.25) : shade(base, 0.82);
	const far = darkCoat ? shade(base, 1.12) : shade(base, 0.86);
	const ear =
		look.earColor ||
		(look.pattern === 'saddle' || look.pattern === 'spots'
			? mark
			: look.pattern === 'patches'
				? shade(base, 0.8)
				: dark);
	// The outline that keeps a pale dog from melting into a pale page (see
	// outlined() below): white and cream coats only.
	const edge = lum > 600 ? shade(base, 0.62) : null;
	return { look, base, mark, dark, far, ear, edge, darkCoat };
}

// ─────────────────────────────────────────────────────────────── outline

/**
 * Draw a picture twice: first every solid shape grown by `e` in one darker
 * colour, then the picture itself on top. What shows of the first pass is a
 * thin line around the whole silhouette and nothing inside it, which is what a
 * white dog needs to be seen on a cream card or page. Faint fills (the ground
 * shadow) are skipped so they do not get a rim.
 */
function outlined(g: G, e: number, color: string, draw: (g: G) => void) {
	let fillA = 1;
	let lineW = 1;
	let lineA = 1;
	const rim = () => g.lineStyle(lineW + 2 * e, C(color), 1);
	const solid = () => fillA >= 0.5;
	const line = () => lineA >= 0.5;
	const o: any = {
		fillStyle(_c: number, a = 1) {
			fillA = a;
			return o;
		},
		lineStyle(w: number, _c: number, a = 1) {
			lineW = w;
			lineA = a;
			return o;
		},
		fillCircle(x: number, y: number, r: number) {
			if (solid()) g.fillCircle(x, y, r + e);
			return o;
		},
		fillEllipse(x: number, y: number, w: number, h: number) {
			if (solid()) g.fillEllipse(x, y, w + 2 * e, h + 2 * e);
			return o;
		},
		fillRect(x: number, y: number, w: number, h: number) {
			if (solid()) g.fillRect(x - e, y - e, w + 2 * e, h + 2 * e);
			return o;
		},
		fillRoundedRect(x: number, y: number, w: number, h: number, r: number) {
			if (solid()) g.fillRoundedRect(x - e, y - e, w + 2 * e, h + 2 * e, r + e);
			return o;
		},
		fillTriangle(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) {
			if (!solid()) return o;
			// push each corner out from the middle by about the rim's width
			const cx = (x1 + x2 + x3) / 3;
			const cy = (y1 + y2 + y3) / 3;
			const out = (x: number, y: number) => {
				const d = Math.hypot(x - cx, y - cy) || 1;
				return [x + ((x - cx) / d) * e * 1.8, y + ((y - cy) / d) * e * 1.8];
			};
			const [a, b] = out(x1, y1);
			const [c, d] = out(x2, y2);
			const [f, h] = out(x3, y3);
			g.fillTriangle(a, b, c, d, f, h);
			return o;
		},
		fillPoints(pts: { x: number; y: number }[], close?: boolean) {
			if (!solid()) return o;
			// push each corner out from the middle by about the rim's width
			const cx = pts.reduce((n, p) => n + p.x, 0) / pts.length;
			const cy = pts.reduce((n, p) => n + p.y, 0) / pts.length;
			g.fillPoints(
				pts.map((p) => {
					const d = Math.hypot(p.x - cx, p.y - cy) || 1;
					return { x: p.x + ((p.x - cx) / d) * e * 1.6, y: p.y + ((p.y - cy) / d) * e * 1.6 };
				}),
				close,
			);
			return o;
		},
		strokeCircle(x: number, y: number, r: number) {
			if (line()) {
				rim();
				g.strokeCircle(x, y, r);
			}
			return o;
		},
		strokeEllipse(x: number, y: number, w: number, h: number) {
			if (line()) {
				rim();
				g.strokeEllipse(x, y, w, h);
			}
			return o;
		},
		lineBetween(a: number, b: number, c: number, d: number) {
			if (line()) {
				rim();
				g.lineBetween(a, b, c, d);
			}
			return o;
		},
	};
	g.fillStyle(C(color), 1);
	draw(o as G);
	draw(g);
}

/** Every picture of a pale dog is outlined; the others are drawn as they are. */
function withEdge(g: G, breed: DogBreedDef, e: number, draw: (g: G) => void) {
	const { edge } = palette(breed);
	if (edge) outlined(g, e, edge, draw);
	else draw(g);
}

// ─────────────────────────────────────────────────────────────── side view

/** The walk cycle: 0 standing, then the two strides of a trot. */
/** 0 standing, 1 and 2 the walk's strides, 3 lying down asleep. */
export type DogFrame = 0 | 1 | 2 | 3;

function drawDog(g: G, breed: DogBreedDef, w: number, h: number, k: number, frame: DogFrame = 0) {
	const { look, base, mark, far, ear } = palette(breed);
	const hs = look.head || 1;
	// A point in the dog's own frame (about 80 wide from tail tip to nose,
	// standing on y=0) mapped onto this canvas: centred, feet on the bottom edge.
	const X = (x: number) => w / 2 + (x - 42) * k;
	// Asleep, the whole dog is lowered until its belly is on the ground and the
	// legs are folded out of sight under it. Same canvas as standing, so
	// lying down never moves the dog on screen.
	const asleep = frame === 3;
	const drop = asleep ? 14 : 0;
	const Y0 = (y: number) => h - 3 + y * k;
	const Y = (y: number) => Y0(y + drop);
	const S = (v: number) => v * k;

	g.fillStyle(C('#1a2012'), 0.16).fillEllipse(X(40), Y0(-1), S(asleep ? 66 : 62), S(7));

	// ── tail, behind the body ── It lifts and drops a little with each stride.
	const wag = frame === 1 ? -1.4 : frame === 2 ? 1.4 : 0;
	const TY = (y: number) => Y(y + wag);
	g.fillStyle(C(base), 1);
	g.lineStyle(S(5), C(base), 1);
	if (look.tail === 'plume') {
		// a full tail carried low, hanging in a soft curve
		g.fillCircle(X(14), TY(-31), S(4.5));
		g.fillCircle(X(9), TY(-26), S(5));
		g.fillCircle(X(7), TY(-19), S(4.5));
		g.fillCircle(X(8), TY(-13), S(3.5));
	} else if (look.tail === 'wheel') {
		// plumed and carried up and over the back, the way a Pyrenees holds it
		// when it is alert: a fan of long hair rising from the rump
		for (const [x, y, r] of [
			[14, -32, 4.5],
			[10, -38, 5],
			[11, -45, 5.2],
			[16, -49, 4.8],
			[22, -48, 4],
		])
			g.fillCircle(X(x), TY(y), S(r));
	} else if (look.tail === 'brush') {
		// long and low, sweeping down with a white tip
		g.lineStyle(S(5), C(base), 1).lineBetween(X(15), TY(-31), X(8), TY(-18));
		g.lineBetween(X(8), TY(-18), X(11), TY(-10));
		g.fillStyle(C(mark), 1).fillCircle(X(11), TY(-9), S(3));
	} else if (look.tail === 'curl') {
		g.lineStyle(S(5), C(base), 1).strokeCircle(X(12), TY(-40), S(6));
		g.fillCircle(X(9), TY(-44), S(4));
	} else if (look.tail === 'straight') {
		g.lineBetween(X(15), TY(-31), X(4), TY(-20));
	} else if (look.tail === 'thin') {
		g.lineStyle(S(3), C(base), 1).lineBetween(X(15), TY(-31), X(4), TY(-21));
	} else {
		g.fillCircle(X(14), TY(-31), S(3.5)); // bob
	}

	// ── legs: the far pair a shade darker ──
	// A leg hangs from under the body; in a stride its foot swings `sw` forward
	// or back, and a foot swinging forward is lifted off the ground.
	const leg = (x: number, near: boolean, sw = 0, lift = 0) => {
		const bot = -lift;
		g.fillStyle(C(near ? base : far), 1);
		// The top runs well up under the body, so a leg always meets it, even
		// at the back where the body's outline curves up.
		g.fillPoints(
			[
				{ x: X(x), y: Y(-27) },
				{ x: X(x + 6), y: Y(-27) },
				{ x: X(x + 6 + sw), y: Y(bot - 1) },
				{ x: X(x + sw), y: Y(bot - 1) },
			],
			true,
		);
		g.fillRoundedRect(X(x + sw), Y(bot - 4), S(6), S(4), S(2));
		const paw = look.pattern === 'tux' || look.pattern === 'blaze' || look.pattern === 'patches' ? mark : look.points;
		if (paw) g.fillStyle(C(paw), 1).fillRoundedRect(X(x + sw * 0.75), Y(bot - 6), S(6), S(6), S(2));
	};
	// A trot moves diagonal pairs together: near front with far back, then far
	// front with near back.
	const A = frame === 1 ? 1 : frame === 2 ? -1 : 0;
	const fwd = (s: number) => (s > 0 ? 4 : s < 0 ? -3 : 0);
	const up = (s: number) => (s > 0 ? 2 : 0);
	if (!asleep) {
		leg(15, false, fwd(A), up(A));
		leg(48, false, fwd(-A), up(-A));
		leg(23, true, fwd(-A), up(-A));
		leg(56, true, fwd(A), up(A));
	}

	// ── body and chest ──
	g.fillStyle(C(base), 1).fillEllipse(X(38), Y(-26), S(46), S(22));
	g.fillEllipse(X(21), Y(-23), S(16), S(16)); // the haunch the back legs hang from
	g.fillEllipse(X(56), Y(-30), S(18), S(20)); // chest and neck
	if (look.thick) {
		// a ruff at the neck and a soft, slightly uneven topline
		for (const [x, y, r] of [
			[58, -37, 6],
			[62, -30, 5.5],
			[60, -22, 5],
			[27, -35.5, 3],
			[38, -36.8, 3],
			[48, -36, 3],
		])
			g.fillCircle(X(x), Y(y), S(r));
	}
	if (look.curly) {
		// tight curls breaking the outline all over
		for (const [x, y, r] of [
			[22, -36, 5],
			[30, -38, 5],
			[38, -38, 5],
			[46, -37, 5],
			[17, -28, 5],
			[58, -38, 6],
			[61, -24, 5],
		])
			g.fillCircle(X(x), Y(y), S(r));
	}

	// ── markings on the body ──
	if (look.pattern === 'saddle') {
		g.fillStyle(C(mark), 1).fillEllipse(X(34), Y(-31), S(34), S(13));
	} else if (look.pattern === 'spots') {
		g.fillStyle(C(mark), 1);
		for (const [x, y, r] of [
			[24, -28, 2],
			[31, -33, 2.4],
			[40, -25, 2],
			[46, -32, 2.2],
			[35, -21, 1.8],
			[54, -26, 1.8],
			[22, -12, 1.5],
			[57, -10, 1.5],
		])
			g.fillCircle(X(x), Y(y), S(r));
	} else if (look.pattern === 'merle') {
		g.fillStyle(C(mark), 1);
		for (const [x, y, ww, hh] of [
			[26, -30, 9, 6],
			[40, -33, 11, 6],
			[47, -24, 7, 5],
			[33, -22, 6, 4],
		])
			g.fillEllipse(X(x), Y(y), S(ww), S(hh));
	} else if (look.pattern === 'speckle') {
		g.fillStyle(C('#c9ced6'), 0.8);
		for (let i = 0; i < 14; i++) g.fillCircle(X(20 + ((i * 7) % 34)), Y(-20 - ((i * 5) % 14)), S(1));
	} else if (look.pattern === 'patches') {
		g.fillStyle(C(mark), 1).fillEllipse(X(56), Y(-25), S(14), S(14)); // white chest
		g.fillEllipse(X(38), Y(-17), S(30), S(7)); // white belly
	}
	if (look.pattern === 'tux' || look.pattern === 'blaze' || look.pattern === 'mask') {
		g.fillStyle(C(mark), 1).fillEllipse(X(57), Y(-24), S(11), S(14)); // white chest
	}

	// ── head ── A bigger head sits a touch further back, so the nose keeps the
	// same clearance from the edge whatever the breed.
	// Asleep, the head is down on the front paws.
	const hx = 64 - (hs - 1) * 12 + (asleep ? 2 : 0);
	const hy = -40 - (hs - 1) * 4 + (asleep ? 10 : 0);
	const HX = (dx: number) => X(hx + dx * hs);
	const HY = (dy: number) => Y(hy + dy * hs);
	const HS = (v: number) => S(v * hs);
	g.fillStyle(C(base), 1).fillCircle(HX(0), HY(0), HS(9));
	g.fillEllipse(HX(9), HY(3), HS(12), HS(8)); // muzzle
	if (look.pattern === 'saddle' || look.pattern === 'merle')
		g.fillStyle(C(mark), 1).fillEllipse(HX(-1), HY(-3), HS(11), HS(8));
	if (look.pattern === 'mask' || look.pattern === 'tux' || look.pattern === 'blaze' || look.pattern === 'patches') {
		g.fillStyle(C(mark), 1).fillEllipse(HX(8), HY(4), HS(11), HS(6)); // white muzzle
		g.fillTriangle(HX(1), HY(-7), HX(4), HY(-7), HX(8), HY(2)); // blaze up the face
	}
	if (look.pattern === 'mask') g.fillStyle(C(mark), 1).fillEllipse(HX(2), HY(1), HS(7), HS(5));
	if (look.points) g.fillStyle(C(look.points), 1).fillEllipse(HX(7), HY(5), HS(9), HS(4));
	if (look.pattern === 'spots') g.fillStyle(C(mark), 1).fillCircle(HX(-3), HY(-2), HS(1.6));

	// ── ears ──
	g.fillStyle(C(ear), 1);
	if (look.ears === 'prick') {
		g.fillTriangle(HX(-6), HY(-5), HX(-1), HY(-18), HX(2), HY(-6));
		g.fillStyle(C(INNER_EAR), 1).fillTriangle(HX(-4), HY(-6), HX(-1), HY(-14), HX(1), HY(-6));
	} else if (look.ears === 'semi') {
		g.fillTriangle(HX(-6), HY(-5), HX(-2), HY(-15), HX(2), HY(-6));
		g.fillTriangle(HX(-2), HY(-15), HX(3), HY(-11), HX(1), HY(-8));
	} else {
		g.fillEllipse(HX(-4), HY(1), HS(7), HS(14));
	}

	// ── face ──
	g.fillStyle(C(NOSE), 1).fillCircle(HX(15), HY(1), HS(2.2)); // nose
	if (asleep) {
		// eye shut: a short curve, no shine
		g.lineStyle(S(1.1), C(NOSE), 0.9);
		g.lineBetween(HX(1.5), HY(-2), HX(3), HY(-1.2));
		g.lineBetween(HX(3), HY(-1.2), HX(4.5), HY(-2));
		// the front paws stretched out in front, under the chin
		const paw =
			look.pattern === 'tux' || look.pattern === 'blaze' || look.pattern === 'patches' ? mark : look.points || base;
		g.fillStyle(C(paw), 1).fillRoundedRect(X(62), Y0(-5), S(13), S(4.5), S(2));
		g.fillStyle(C(far), 1).fillRoundedRect(X(60), Y0(-7.5), S(12), S(4), S(2));
	} else {
		g.fillCircle(HX(3), HY(-2), HS(1.5)); // eye
		g.fillStyle(0xffffff, 0.8).fillCircle(HX(3.5), HY(-2.5), HS(0.5));
	}
}

// ─────────────────────────────────────────────────────────────── portrait

/**
 * A head-on portrait: ears, the face's own markings, eyes, muzzle and nose, and
 * a little of the chest below. Drawn on a 48-unit square around a head about
 * 26 wide, so long drop ears and tall pricked ones both fit inside it.
 */
/** The white of a merle's blaze, muzzle and collar. */
const MERLE_WHITE = '#f4f1ea';

function drawPortrait(g: G, breed: DogBreedDef) {
	const { look, base, mark, ear, darkCoat } = palette(breed);
	const P = PORTRAIT;
	const cx = P / 2;
	const big = look.head || 1;
	// Head size: the big-headed breeds a little broader.
	const hw = 13 * Math.min(big, 1.12); // half width
	const hh = 12 * Math.min(big, 1.08); // half height
	const cy = 23;

	// ── chest and neck, behind the head ──
	g.fillStyle(C(base), 1).fillEllipse(cx, P - 9, 30, 15);
	if (look.thick) {
		// the ruff: a full mane framing the face
		for (const [dx, dy, r] of [
			[-13, 12, 6],
			[13, 12, 6],
			[-15, 5, 5.5],
			[15, 5, 5.5],
			[-8, 17, 5],
			[8, 17, 5],
			[0, 18, 5],
		])
			g.fillCircle(cx + dx, cy + dy, r);
	}
	if (look.pattern === 'tux' || look.pattern === 'blaze' || look.pattern === 'mask' || look.pattern === 'patches')
		g.fillStyle(C(mark), 1).fillEllipse(cx, P - 9, 14, 13); // white chest
	else if (look.pattern === 'merle') g.fillStyle(C(MERLE_WHITE), 1).fillEllipse(cx, P - 9, 16, 13); // white collar

	// ── ears behind the head (pricked and semi-pricked) ──
	g.fillStyle(C(ear), 1);
	if (look.ears === 'prick') {
		for (const s of [-1, 1]) {
			g.fillStyle(C(ear), 1).fillTriangle(cx + s * 4, cy - 8, cx + s * 11, cy - 22, cx + s * 13, cy - 4);
			g.fillStyle(C(INNER_EAR), 1).fillTriangle(cx + s * 6, cy - 8, cx + s * 10.5, cy - 18, cx + s * 11.5, cy - 6);
		}
	} else if (look.ears === 'semi') {
		for (const s of [-1, 1]) {
			g.fillStyle(C(ear), 1).fillTriangle(cx + s * 4, cy - 8, cx + s * 10, cy - 19, cx + s * 13, cy - 5);
			// the tip folds forward
			g.fillTriangle(cx + s * 10, cy - 19, cx + s * 14, cy - 15, cx + s * 11, cy - 12);
		}
	}

	// ── the head ──
	g.fillStyle(C(base), 1).fillEllipse(cx, cy, hw * 2, hh * 2);

	// ── face markings ──
	if (look.pattern === 'saddle') {
		// black mask over the muzzle and around the eyes, tan cheeks
		g.fillStyle(C(mark), 1).fillEllipse(cx, cy + 5, 14, 13);
		g.fillEllipse(cx, cy - 6, 12, 8);
	} else if (look.pattern === 'mask') {
		// husky: dark cap, white face, a dark bar between the eyes
		g.fillStyle(C(mark), 1).fillEllipse(cx, cy + 4, hw * 1.7, hh * 1.3);
		g.fillStyle(C(base), 1).fillTriangle(cx - 3, cy - hh + 2, cx + 3, cy - hh + 2, cx, cy + 1);
		g.fillStyle(C(mark), 1).fillEllipse(cx - 6, cy - 6, 5, 2.5);
		g.fillEllipse(cx + 6, cy - 6, 5, 2.5);
	} else if (look.pattern === 'tux' || look.pattern === 'blaze' || look.pattern === 'patches') {
		// a white blaze up the middle of the face and a white muzzle
		g.fillStyle(C(mark), 1).fillRoundedRect(cx - 2.5, cy - hh + 2, 5, hh, 2.5);
		g.fillEllipse(cx, cy + 6, 14, 11);
		if (look.pattern === 'patches') {
			// Saint Bernard: dark shading around the eyes either side of the blaze
			g.fillStyle(C(shade(base, 0.6)), 1).fillEllipse(cx - 6.5, cy - 3, 7, 6);
			g.fillEllipse(cx + 6.5, cy - 3, 7, 6);
		}
	} else if (look.pattern === 'merle') {
		// blue merle: dark marbling on the crown and cheeks, never over the eyes,
		// with a narrow white blaze running down to a white muzzle
		g.fillStyle(C(mark), 1);
		for (const [dx, dy, rx, ry] of [
			[-9, -6, 5, 3.5],
			[8.5, -8, 5.5, 3.5],
			[-10.5, 2.5, 3, 4],
			[10.5, 3, 3, 3],
			[3.5, -11, 3, 2],
		])
			g.fillEllipse(cx + dx, cy + dy, rx, ry);
		g.fillStyle(C(MERLE_WHITE), 1).fillRoundedRect(cx - 1.75, cy - hh + 2, 3.5, hh - 1, 1.75);
	} else if (look.pattern === 'spots') {
		g.fillStyle(C(mark), 1);
		for (const [dx, dy, r] of [
			[-7, -6, 1.6],
			[8, -3, 1.4],
			[-4, 4, 1.2],
			[5, -9, 1.2],
		])
			g.fillCircle(cx + dx, cy + dy, r);
	} else if (look.pattern === 'speckle') {
		g.fillStyle(C('#c9ced6'), 0.8);
		for (let i = 0; i < 9; i++) g.fillCircle(cx - 9 + ((i * 7) % 18), cy - 8 + ((i * 5) % 9), 0.8);
		// a dark patch over one eye, as many cattle dogs have
		g.fillStyle(C(shade(base, 0.65)), 1).fillEllipse(cx - 6, cy - 4, 7, 6);
	}
	if (look.points) {
		// copper eyebrows just above the eyes, and copper cheeks beside the muzzle
		g.fillStyle(C(look.points), 1).fillEllipse(cx - 6, cy - 6.8, 3, 1.8);
		g.fillEllipse(cx + 6, cy - 6.8, 3, 1.8);
		g.fillEllipse(cx - 8.5, cy + 3.5, 3.5, 3);
		g.fillEllipse(cx + 8.5, cy + 3.5, 3.5, 3);
	}
	if (look.curly) {
		// a topknot of curls
		g.fillStyle(C(base), 1);
		for (const dx of [-7, -2.5, 2.5, 7]) g.fillCircle(cx + dx, cy - hh + 1, 4);
	}

	// ── drop ears, in front of the head's sides ──
	if (look.ears === 'drop') {
		const long = look.thick || look.pattern === 'patches' || look.curly ? 1.15 : 1;
		for (const s of [-1, 1]) {
			g.fillStyle(C(ear), 1).fillEllipse(cx + s * (hw - 1.5), cy + 1, 8, 17 * long);
		}
	}

	// ── eyes ──
	for (const s of [-1, 1]) {
		if (darkCoat) g.fillStyle(C(shade(base, 1.6)), 1).fillCircle(cx + s * 6, cy - 3, 2.6);
		g.fillStyle(C(NOSE), 1).fillCircle(cx + s * 6, cy - 3, 1.8);
		g.fillStyle(0xffffff, 0.85).fillCircle(cx + s * 6 + 0.6, cy - 3.6, 0.6);
	}

	// ── muzzle and nose ──
	const muzzle =
		look.pattern === 'merle'
			? MERLE_WHITE
			: look.pattern === 'tux' || look.pattern === 'blaze' || look.pattern === 'patches' || look.pattern === 'mask'
				? mark
				: look.pattern === 'saddle'
					? mark
					: darkCoat
						? shade(base, 1.45) // light enough that a black nose still shows
						: shade(base, 0.92);
	g.fillStyle(C(muzzle), 1).fillEllipse(cx, cy + 6, 12, 9);
	g.fillStyle(C(NOSE), 1).fillEllipse(cx, cy + 3.5, 6, 4);
	g.fillStyle(0xffffff, 0.5).fillCircle(cx - 1, cy + 2.6, 0.7);
	g.lineStyle(0.8, C(NOSE), 0.8);
	g.lineBetween(cx, cy + 5, cx, cy + 7.5);
	g.lineBetween(cx, cy + 7.5, cx - 2.5, cy + 9);
	g.lineBetween(cx, cy + 7.5, cx + 2.5, cy + 9);
}

export const DOG_SPRITES: SpriteSet = Object.fromEntries(
	DOG_BREEDS.map((b) => {
		const { k, w, h } = SIZE[b.size];
		return [`dog-${b.id}`, def(w, h, (g) => withEdge(g, b, 0.9, (gg) => drawDog(gg, b, w, h, k)))];
	}),
);

/** The two stride frames of each dog's walk, `dog-<breed>-walk1` and `-walk2`;
 *  the standing picture is the frame between them. Same canvas as the standing
 *  one, so swapping frames never moves the dog. */
export const DOG_WALK_FRAMES: SpriteSet = Object.fromEntries(
	DOG_BREEDS.flatMap((b) => {
		const { k, w, h } = SIZE[b.size];
		return ([1, 2] as const).map((f) => [
			`dog-${b.id}-walk${f}`,
			def(w, h, (g) => withEdge(g, b, 0.9, (gg) => drawDog(gg, b, w, h, k, f))),
		]);
	}),
);

export const DOG_PORTRAITS: SpriteSet = Object.fromEntries(
	DOG_BREEDS.map((b) => [
		`dogface-${b.id}`,
		def(PORTRAIT, PORTRAIT, (g) => withEdge(g, b, 0.7, (gg) => drawPortrait(gg, b))),
	]),
);

/** Each dog curled up asleep, `dog-<breed>-sleep`. Same canvas again. */
export const DOG_SLEEP_FRAMES: SpriteSet = Object.fromEntries(
	DOG_BREEDS.map((b) => {
		const { k, w, h } = SIZE[b.size];
		return [`dog-${b.id}-sleep`, def(w, h, (g) => withEdge(g, b, 0.9, (gg) => drawDog(gg, b, w, h, k, 3)))];
	}),
);

/** One dog as an SVG data URI, for the adoption card and the journal. */
export function dogSpriteDataUri(breedId: string): string | null {
	const s = DOG_SPRITES[`dog-${breedId}`];
	return s ? spriteDataUri(s) : null;
}

/** One dog's head-on portrait as an SVG data URI, for the journal. */
export function dogPortraitDataUri(breedId: string): string | null {
	const s = DOG_PORTRAITS[`dogface-${breedId}`];
	return s ? spriteDataUri(s) : null;
}
