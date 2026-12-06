import { describe, it, expect, vi } from 'vitest';

// The dog pictures stay inside their canvases. A shape drawn past an edge is
// cropped wherever the picture is shown, which is how the dogs lost the tips of
// their noses. This records every shape each one draws (with the width of any
// stroke) and checks the whole of it lands on the canvas.

vi.mock('phaser', () => ({
	default: { Display: { Color: { HexStringToColor: (h: string) => ({ color: parseInt(h.slice(1), 16) }) } } },
}));

import { DOG_BREEDS } from '../../src/dogs';
import { DOG_PORTRAITS, DOG_SPRITES, DOG_WALK_FRAMES, dogPortraitDataUri } from '../../src/game/sprites/dogs';

type Box = { x0: number; y0: number; x1: number; y1: number };

/** A stand-in for the graphics object that only remembers where things went. */
function recorder() {
	const box: Box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
	let lw = 0;
	const add = (x0: number, y0: number, x1: number, y1: number, pad = 0) => {
		box.x0 = Math.min(box.x0, x0 - pad);
		box.y0 = Math.min(box.y0, y0 - pad);
		box.x1 = Math.max(box.x1, x1 + pad);
		box.y1 = Math.max(box.y1, y1 + pad);
	};
	const g: any = {
		fillStyle: () => g,
		lineStyle: (w: number) => ((lw = w), g),
		fillCircle: (x: number, y: number, r: number) => (add(x - r, y - r, x + r, y + r), g),
		strokeCircle: (x: number, y: number, r: number) => (add(x - r, y - r, x + r, y + r, lw / 2), g),
		fillEllipse: (x: number, y: number, w: number, h: number) => (add(x - w / 2, y - h / 2, x + w / 2, y + h / 2), g),
		strokeEllipse: (x: number, y: number, w: number, h: number) => (
			add(x - w / 2, y - h / 2, x + w / 2, y + h / 2, lw / 2),
			g
		),
		fillRect: (x: number, y: number, w: number, h: number) => (add(x, y, x + w, y + h), g),
		fillRoundedRect: (x: number, y: number, w: number, h: number) => (add(x, y, x + w, y + h), g),
		fillTriangle: (...p: number[]) => (
			add(
				Math.min(p[0], p[2], p[4]),
				Math.min(p[1], p[3], p[5]),
				Math.max(p[0], p[2], p[4]),
				Math.max(p[1], p[3], p[5]),
			),
			g
		),
		fillPoints: (pts: { x: number; y: number }[]) => (
			add(
				Math.min(...pts.map((p) => p.x)),
				Math.min(...pts.map((p) => p.y)),
				Math.max(...pts.map((p) => p.x)),
				Math.max(...pts.map((p) => p.y)),
			),
			g
		),
		lineBetween: (a: number, b: number, c: number, d: number) => (
			add(Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d), lw / 2),
			g
		),
	};
	return { g, box };
}

const inside = (key: string, s: { w: number; h: number; draw: (g: any) => void }) => {
	const { g, box } = recorder();
	s.draw(g);
	const r = (n: number) => Math.round(n * 10) / 10;
	return {
		key,
		ok: box.x0 >= 0 && box.y0 >= 0 && box.x1 <= s.w && box.y1 <= s.h,
		at: `${r(box.x0)},${r(box.y0)} to ${r(box.x1)},${r(box.y1)} on ${s.w}x${s.h}`,
	};
};

describe('dog pictures', () => {
	it('draw every side view and walk frame wholly inside its canvas, nose and tail included', () => {
		const out = Object.entries({ ...DOG_SPRITES, ...DOG_WALK_FRAMES }).map(([k, s]) => inside(k, s as any));
		expect(out.filter((o) => !o.ok)).toEqual([]);
	});

	it('draw every portrait wholly inside its square', () => {
		const out = Object.entries(DOG_PORTRAITS).map(([k, s]) => inside(k, s as any));
		expect(out.filter((o) => !o.ok)).toEqual([]);
	});

	it('give every breed a side view and a portrait', () => {
		for (const b of DOG_BREEDS) {
			expect(DOG_SPRITES[`dog-${b.id}`], b.id).toBeTruthy();
			expect(dogPortraitDataUri(b.id), b.id).toMatch(/^data:image\/svg\+xml;base64,/);
		}
	});
});
