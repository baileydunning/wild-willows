import { describe, it, expect } from 'vitest';
import { StaticCuller } from '../../src/game/staticCull';

// A stand-in for a Phaser Image: bounds plus a visible flag that counts how
// often it is set, so a test can see an object blink.
function obj(x: number, y: number, w = 32, h = 32) {
	const o = {
		visible: true,
		sets: 0,
		setVisible(v: boolean) {
			o.visible = v;
			o.sets++;
			return o;
		},
		getBounds: () => ({ x, y, width: w, height: h }),
	};
	return o;
}
const view = (x: number, y: number, width = 300, height = 200) => ({ x, y, width, height });

describe('StaticCuller', () => {
	it('hides everything on add, then shows only the cells near the view', () => {
		const c = new StaticCuller(256, 0);
		const near = obj(10, 10);
		const far = obj(2000, 2000);
		c.add([near, far] as any);
		expect(near.visible).toBe(false);
		expect(far.visible).toBe(false);
		c.update(view(0, 0));
		expect(near.visible).toBe(true);
		expect(far.visible).toBe(false);
	});

	it('follows the view, and leaves objects alone while the cell range holds', () => {
		const c = new StaticCuller(256, 0);
		const a = obj(10, 10);
		const b = obj(1000, 10);
		c.add([a, b] as any);
		c.update(view(0, 0));
		const setsA = a.sets;
		c.update(view(5, 5)); // same cells
		expect(a.sets).toBe(setsA);
		c.update(view(900, 0)); // walked east
		expect(a.visible).toBe(false);
		expect(b.visible).toBe(true);
	});

	it('keeps an object that straddles two cells shown while either is in range, without blinking', () => {
		const c = new StaticCuller(256, 0);
		const edge = obj(240, 10, 40, 32); // spans cells 0 and 1
		c.add([edge] as any);
		c.update(view(0, 0, 100, 100)); // cell 0 only
		expect(edge.visible).toBe(true);
		const sets = edge.sets;
		c.update(view(300, 0, 100, 100)); // cell 1 only
		expect(edge.visible).toBe(true);
		expect(edge.sets).toBe(sets); // never hidden in between
		c.update(view(900, 0, 100, 100));
		expect(edge.visible).toBe(false);
	});

	it('unions the rectangles it is given, and keeps a margin around them', () => {
		const c = new StaticCuller(256, 100);
		const left = obj(10, 10);
		const right = obj(1500, 10);
		const justOutside = obj(600, 10); // within 100 px of a view ending at 520
		c.add([left, right, justOutside] as any);
		c.update(view(0, 0, 200, 100), view(1400, 0, 200, 100));
		expect(left.visible).toBe(true);
		expect(right.visible).toBe(true);
		c.update(view(320, 0, 200, 100));
		expect(justOutside.visible).toBe(true);
	});

	it('ignores an empty view instead of hiding the world', () => {
		const c = new StaticCuller(256, 0);
		const a = obj(10, 10);
		c.add([a] as any);
		c.update(view(0, 0));
		c.update({ x: 0, y: 0, width: 0, height: 0 });
		expect(a.visible).toBe(true);
	});
});
