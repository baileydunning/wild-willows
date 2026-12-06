import { describe, it, expect, vi, beforeEach } from 'vitest';

// The dogs in the world (src/game/dogWalk.ts): where each lives, how the one
// with you follows, and how a press on a dog is a tap or a hold. A stand-in
// scene records what is drawn, so this runs without a canvas.

vi.mock('phaser', () => ({
	default: { Display: { Color: { HexStringToColor: (h: string) => ({ color: parseInt(h.slice(1), 16) }) } } },
}));

const { DogWalker, dogHome, DOG_HOLD_MS } = await import('../../src/game/dogWalk');
const { STATION_SITES, stationBlocksAt } = await import('../../src/structures');
const { CAMP_BLOCK } = await import('../../src/game/worldRules');
const { LIVE_STATIONS } = await import('../../src/stations');
const { stepPress } = await import('../../src/game/interactions');

/** A drawn object: remembers where it was put and whether it still exists. */
function obj() {
	const handlers: Record<string, () => void> = {};
	const o: any = {
		x: 0,
		y: 0,
		alive: true,
		handlers,
		setOrigin: () => o,
		setDepth: () => o,
		setDisplaySize: () => o,
		setInteractive: () => o,
		setFlipX: (f: boolean) => ((o.flip = f), o),
		setPosition: (x: number, y: number) => ((o.x = x), (o.y = y), o),
		on: (ev: string, fn: () => void) => ((handlers[ev] = fn), o),
		destroy: () => (o.alive = false),
	};
	return o;
}

function fakeScene() {
	const timers: { fn: () => void; removed: boolean }[] = [];
	const images: any[] = [];
	return {
		images,
		timers,
		textures: { exists: () => true },
		add: {
			image: () => {
				const o = obj();
				images.push(o);
				return o;
			},
			ellipse: () => obj(),
			text: () => obj(),
		},
		tweens: { add: () => {} },
		time: {
			delayedCall: (_ms: number, fn: () => void) => {
				const t = { fn, removed: false, remove: () => (t.removed = true) };
				timers.push(t);
				return t;
			},
		},
	};
}

const scout = (companion = false) => ({ biome: 'forest', breed: 'australian-shepherd', name: 'Scout', companion });
const live = (scene: ReturnType<typeof fakeScene>) => scene.images.filter((i) => i.alive);

describe('where dogs live', () => {
	it('puts every station dog outside its station, clear of the building, and the meadow dog by the house', () => {
		for (const b of LIVE_STATIONS) {
			const h = dogHome(b)!;
			expect(h.area).toBe(b);
			expect(stationBlocksAt(b, 3, h.x, h.y), b).toBe(false);
			expect(h.y / 32, b).toBeGreaterThan(STATION_SITES[b].door.y); // in front of the door, not behind it
		}
		const m = dogHome('meadow')!;
		expect(m.area).toBe('meadow');
		expect(m.x / 32).toBeGreaterThan(CAMP_BLOCK.x1); // beside the camp, not inside it
		expect(dogHome('nowhere')).toBeNull();
	});
});

describe('DogWalker', () => {
	let scene: ReturnType<typeof fakeScene>;
	let tap: ReturnType<typeof vi.fn>;
	let hold: ReturnType<typeof vi.fn>;
	let walker: InstanceType<typeof DogWalker>;
	beforeEach(() => {
		scene = fakeScene();
		tap = vi.fn();
		hold = vi.fn();
		walker = new DogWalker(scene as any, { tap, hold, allowed: () => true });
	});

	it('draws a dog at home only in its own area', () => {
		walker.sync('meadow', [scout()], { x: 0, y: 0 });
		expect(live(scene)).toHaveLength(0);
		walker.sync('forest', [scout()], { x: 0, y: 0 });
		expect(live(scene)).toHaveLength(1);
	});

	it('brings the dog with you into any area, beside you', () => {
		walker.sync('desert', [scout(true)], { x: 500, y: 300 });
		const [img] = live(scene);
		expect(Math.hypot(img.x - 500, img.y - 300)).toBeLessThan(40);
	});

	it('follows along your path and stops a little way back', () => {
		const p = { x: 300, y: 300 };
		walker.sync('meadow', [scout(true)], p);
		// walk right, then down: an L the dog should trace
		for (let i = 0; i < 60; i++) {
			p.x += 2.5;
			walker.update(1 / 60, p);
		}
		for (let i = 0; i < 60; i++) {
			p.y += 2.5;
			walker.update(1 / 60, p);
		}
		for (let i = 0; i < 120; i++) walker.update(1 / 60, p);
		const near = walker.nearest(p.x, p.y, 200)!;
		const d = Math.hypot(near.x - p.x, near.y + 8 - p.y);
		expect(d).toBeGreaterThan(20);
		expect(d).toBeLessThan(40);
	});

	it('catches up at once when left far behind', () => {
		const p = { x: 100, y: 100 };
		walker.sync('meadow', [scout(true)], p);
		p.x = 2000; // through a door, across the map
		walker.update(1 / 60, p);
		const near = walker.nearest(p.x, p.y, 100);
		expect(near).not.toBeNull();
	});

	it('walks a dog sent home back to its spot, and drops it when you are elsewhere', () => {
		const home = dogHome('forest')!;
		const p = { x: home.x + 400, y: home.y };
		walker.sync('forest', [scout(true)], p);
		walker.sync('forest', [scout(false)], p); // sent home, same area: it stays and walks back
		for (let i = 0; i < 600; i++) walker.update(1 / 60, p);
		const at = walker.nearest(home.x, home.y, 80);
		expect(at?.biome).toBe('forest');
		walker.sync('meadow', [scout(false)], p); // you walk on: it is not here
		expect(live(scene)).toHaveLength(0);
	});

	it('finds the nearest dog within reach', () => {
		walker.sync('forest', [scout()], { x: 0, y: 0 });
		const h = dogHome('forest')!;
		expect(walker.nearest(h.x + 10, h.y, 60)?.name).toBe('Scout');
		expect(walker.nearest(h.x + 500, h.y, 60)).toBeNull();
	});

	it('treats a short press on the dog as a tap and a long one as a hold', () => {
		walker.sync('forest', [scout()], { x: 0, y: 0 });
		const [img] = live(scene);
		img.handlers.pointerdown();
		img.handlers.pointerup();
		expect(tap).toHaveBeenCalledWith('forest');
		expect(hold).not.toHaveBeenCalled();
		img.handlers.pointerdown();
		scene.timers[scene.timers.length - 1].fn(); // DOG_HOLD_MS later
		img.handlers.pointerup();
		expect(hold).toHaveBeenCalledWith('forest');
		expect(tap).toHaveBeenCalledTimes(1);
		expect(DOG_HOLD_MS).toBeGreaterThan(200);
	});
});

describe('the interact key on something you can tap or hold', () => {
	const frame = (over: Partial<Parameters<typeof stepPress>[1]>) => ({
		pressed: false,
		down: false,
		now: 0,
		target: 'dog' as string | null,
		holdable: true,
		holdMs: 450,
		...over,
	});

	it('waits on a fresh press, then a quick release is a tap', () => {
		const a = stepPress(null, frame({ pressed: true, down: true, now: 100 }));
		expect(a).toEqual({ fire: null, target: null, pending: { target: 'dog', at: 100 } });
		const b = stepPress(a.pending, frame({ down: true, now: 300 }));
		expect(b.fire).toBeNull();
		const c = stepPress(b.pending, frame({ down: false, now: 320 }));
		expect(c).toEqual({ fire: 'tap', target: 'dog', pending: null });
	});

	it('fires a hold the moment it has lasted long enough, and forgets the press', () => {
		const a = stepPress(null, frame({ pressed: true, down: true, now: 0 }));
		const b = stepPress(a.pending, frame({ down: true, now: 450 }));
		expect(b).toEqual({ fire: 'hold', target: 'dog', pending: null });
		// the release that follows has nothing pending, so it is not also a tap
		expect(stepPress(b.pending, frame({ down: false, now: 900 })).fire).toBeNull();
	});

	it('acts at once on anything that cannot be held, as interact always has', () => {
		expect(stepPress(null, frame({ pressed: true, holdable: false, target: 'chest' }))).toEqual({
			fire: 'tap',
			target: 'chest',
			pending: null,
		});
		expect(stepPress(null, frame({ pressed: false })).fire).toBeNull();
	});
});
