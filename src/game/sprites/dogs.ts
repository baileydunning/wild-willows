// The dogs, drawn from the same primitives as every other sprite. One standing
// side view per breed, keyed `dog-<breed id>`, facing right, feet on the bottom
// edge so the world can anchor a dog by its paws.
//
// Every breed is the same dog built from parts (body, legs, head, ears, tail)
// with its own coat, markings, ear set, tail and size, because that is what
// tells breeds apart at a glance: a husky's pricked ears and curled tail, a
// dalmatian's spots, a Saint Bernard's bulk.

import { C, def } from './canvas';
import type { G, SpriteSet } from './canvas';
import { spriteDataUri } from './svg';
import { DOG_BREEDS, type DogBreedDef } from '../../dogs';

type Ears = 'prick' | 'drop' | 'semi';
type Tail = 'plume' | 'curl' | 'straight' | 'bob' | 'thin';
type Pattern = 'solid' | 'tux' | 'saddle' | 'spots' | 'merle' | 'mask' | 'speckle' | 'blaze' | 'patches';

interface Look {
	ears: Ears;
	tail: Tail;
	pattern: Pattern;
	/** A thick, soft coat that breaks the outline into tufts. */
	fluffy?: boolean;
	/** Copper points on the legs and face (Aussie, cattle dog). */
	points?: string;
}

const LOOKS: Record<string, Look> = {
	'great-pyrenees': { ears: 'drop', tail: 'plume', pattern: 'solid', fluffy: true },
	'border-collie': { ears: 'semi', tail: 'plume', pattern: 'tux' },
	'australian-shepherd': { ears: 'semi', tail: 'bob', pattern: 'merle', points: '#b5652f' },
	'german-shepherd': { ears: 'prick', tail: 'plume', pattern: 'saddle' },
	'portuguese-water-dog': { ears: 'drop', tail: 'curl', pattern: 'tux', fluffy: true },
	'chesapeake-bay-retriever': { ears: 'drop', tail: 'straight', pattern: 'solid' },
	'australian-cattle-dog': { ears: 'prick', tail: 'straight', pattern: 'speckle', points: '#b5652f' },
	dalmatian: { ears: 'drop', tail: 'thin', pattern: 'spots' },
	'siberian-husky': { ears: 'prick', tail: 'curl', pattern: 'mask' },
	'saint-bernard': { ears: 'drop', tail: 'plume', pattern: 'patches' },
	newfoundland: { ears: 'drop', tail: 'plume', pattern: 'solid', fluffy: true },
	'nova-scotia-duck-tolling-retriever': { ears: 'drop', tail: 'plume', pattern: 'blaze' },
};

/** Scale by size class, and the canvas each one needs. */
const SIZE: Record<DogBreedDef['size'], { k: number; w: number; h: number }> = {
	medium: { k: 0.78, w: 60, h: 48 },
	large: { k: 0.9, w: 68, h: 54 },
	giant: { k: 1.05, w: 78, h: 62 },
};

const NOSE = '#1b1816';

/** A coat color darkened (f < 1) or lightened (f > 1), for ears and the far legs. */
function shade(hex: string, f: number): string {
	const n = parseInt(hex.slice(1), 16);
	const ch = (v: number) => Math.max(0, Math.min(255, Math.round(f < 1 ? v * f : v + (255 - v) * (f - 1))));
	const r = ch((n >> 16) & 255);
	const gg = ch((n >> 8) & 255);
	const b = ch(n & 255);
	return `#${((r << 16) | (gg << 8) | b).toString(16).padStart(6, '0')}`;
}

function drawDog(g: G, breed: DogBreedDef, w: number, h: number, k: number) {
	const look = LOOKS[breed.id];
	const [base, mark] = breed.coat;
	// A point in the dog's own frame (a giant dog is about 74 wide, standing on y=0)
	// mapped onto this canvas: centred, feet on the bottom edge.
	const X = (x: number) => w / 2 + (x - 38) * k;
	const Y = (y: number) => h - 2 + y * k;
	const S = (v: number) => v * k;
	// Ears and the far side of the body a shade off the coat, so a white or black
	// dog still shows its shape. Very dark coats go lighter instead.
	const lum = parseInt(base.slice(1, 3), 16) + parseInt(base.slice(3, 5), 16) + parseInt(base.slice(5, 7), 16);
	const dark = lum < 150 ? shade(base, 1.25) : shade(base, 0.82);
	const far = lum < 150 ? shade(base, 1.12) : shade(base, 0.86);

	g.fillStyle(C('#1a2012'), 0.16).fillEllipse(X(38), Y(-1), S(62), S(7));

	// ── tail, behind the body ──
	g.fillStyle(C(base), 1);
	g.lineStyle(S(5), C(base), 1);
	if (look.tail === 'plume') {
		// a full tail carried low, hanging in a soft curve
		g.fillCircle(X(14), Y(-31), S(4.5));
		g.fillCircle(X(9), Y(-26), S(5));
		g.fillCircle(X(7), Y(-19), S(4.5));
		g.fillCircle(X(8), Y(-13), S(3.5));
	} else if (look.tail === 'curl') {
		g.lineStyle(S(5), C(base), 1).strokeCircle(X(12), Y(-40), S(6));
		g.fillCircle(X(9), Y(-44), S(4));
	} else if (look.tail === 'straight') {
		g.lineBetween(X(15), Y(-31), X(4), Y(-20));
	} else if (look.tail === 'thin') {
		g.lineStyle(S(3), C(base), 1).lineBetween(X(15), Y(-31), X(4), Y(-21));
	} else {
		g.fillCircle(X(14), Y(-31), S(3.5)); // bob
	}

	// ── legs: the far pair a shade darker ──
	const leg = (x: number, near: boolean) => {
		g.fillStyle(C(near ? base : far), 1).fillRoundedRect(X(x), Y(-18), S(6), S(18), S(2));
		const paw = look.pattern === 'tux' || look.pattern === 'blaze' || look.pattern === 'patches' ? mark : look.points;
		if (paw) g.fillStyle(C(paw), 1).fillRoundedRect(X(x), Y(-6), S(6), S(6), S(2));
	};
	leg(15, false);
	leg(48, false);
	leg(23, true);
	leg(56, true);

	// ── body and chest ──
	g.fillStyle(C(base), 1).fillEllipse(X(38), Y(-26), S(46), S(22));
	g.fillEllipse(X(56), Y(-30), S(18), S(20)); // chest and neck
	if (look.fluffy) {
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

	// ── head ──
	const hx = 64;
	const hy = -40;
	g.fillStyle(C(base), 1).fillCircle(X(hx), Y(hy), S(9));
	g.fillEllipse(X(hx + 9), Y(hy + 3), S(12), S(8)); // muzzle
	if (look.pattern === 'saddle' || look.pattern === 'merle')
		g.fillStyle(C(mark), 1).fillEllipse(X(hx - 1), Y(hy - 3), S(11), S(8));
	if (look.pattern === 'mask' || look.pattern === 'tux' || look.pattern === 'blaze' || look.pattern === 'patches') {
		g.fillStyle(C(mark), 1).fillEllipse(X(hx + 8), Y(hy + 4), S(11), S(6)); // white muzzle
		g.fillTriangle(X(hx + 1), Y(hy - 7), X(hx + 4), Y(hy - 7), X(hx + 8), Y(hy + 2)); // blaze up the face
	}
	if (look.pattern === 'mask') g.fillStyle(C(mark), 1).fillEllipse(X(hx + 2), Y(hy + 1), S(7), S(5));
	if (look.points) g.fillStyle(C(look.points), 1).fillEllipse(X(hx + 7), Y(hy + 5), S(9), S(4));
	if (look.pattern === 'spots') g.fillStyle(C(mark), 1).fillCircle(X(hx - 3), Y(hy - 2), S(1.6));

	// ── ears ──
	const ear =
		look.pattern === 'saddle'
			? mark
			: look.pattern === 'spots'
				? mark
				: look.pattern === 'patches'
					? shade(base, 0.8)
					: dark;
	g.fillStyle(C(ear), 1);
	if (look.ears === 'prick') {
		g.fillTriangle(X(hx - 6), Y(hy - 5), X(hx - 1), Y(hy - 18), X(hx + 2), Y(hy - 6));
		g.fillStyle(C('#e7b9a6'), 1).fillTriangle(X(hx - 4), Y(hy - 6), X(hx - 1), Y(hy - 14), X(hx + 1), Y(hy - 6));
	} else if (look.ears === 'semi') {
		g.fillTriangle(X(hx - 6), Y(hy - 5), X(hx - 2), Y(hy - 15), X(hx + 2), Y(hy - 6));
		g.fillTriangle(X(hx - 2), Y(hy - 15), X(hx + 3), Y(hy - 11), X(hx + 1), Y(hy - 8));
	} else {
		g.fillEllipse(X(hx - 4), Y(hy + 1), S(7), S(14));
	}

	// ── face ──
	g.fillStyle(C(NOSE), 1).fillCircle(X(hx + 15), Y(hy + 1), S(2.2)); // nose
	g.fillCircle(X(hx + 3), Y(hy - 2), S(1.5)); // eye
	g.fillStyle(0xffffff, 0.8).fillCircle(X(hx + 3.5), Y(hy - 2.5), S(0.5));
}

export const DOG_SPRITES: SpriteSet = Object.fromEntries(
	DOG_BREEDS.map((b) => {
		const { k, w, h } = SIZE[b.size];
		return [`dog-${b.id}`, def(w, h, (g) => drawDog(g, b, w, h, k))];
	}),
);

/** One dog as an SVG data URI, for the adoption card and the journal. */
export function dogSpriteDataUri(breedId: string): string | null {
	const s = DOG_SPRITES[`dog-${breedId}`];
	return s ? spriteDataUri(s) : null;
}
