import { describe, it, expect, vi, beforeEach } from 'vitest';

// The dogs in the world (src/game/dogWalk.ts): which area a roaming dog is in,
// how it wanders over open ground, how the one with you follows, and how a
// press on a dog is a tap or a hold. A stand-in scene records what is drawn, so
// this runs without a canvas.

vi.mock('phaser', () => ({
	default: { Display: { Color: { HexStringToColor: (h: string) => ({ color: parseInt(h.slice(1), 16) }) } } },
}));

const { DogWalker, dogAreaAt, DOG_HOLD_MS, DOG_STAY_MS } = await import('../../src/game/dogWalk');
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
		setTexture: (k: string) => ((o.texture = k), o),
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

const AREAS = ['meadow', 'forest', 'wetland', 'desert', 'alpine', 'coastal'];

describe('where a roaming dog is', () => {
	it('is always in one of the areas you have opened', () => {
		for (let t = 0; t < 40; t++) {
			const a = dogAreaAt('australian-shepherd', ['meadow', 'forest'], t * DOG_STAY_MS);
			expect(['meadow', 'forest']).toContain(a);
		}
		expect(dogAreaAt('australian-shepherd', [], 0)).toBeNull();
	});

	it('stays a while, then moves on, and over time visits every area', () => {
		const at = (t: number) => dogAreaAt('great-pyrenees', AREAS, t);
		expect(at(DOG_STAY_MS * 10 + 1000)).toBe(at(DOG_STAY_MS * 10 + DOG_STAY_MS - 1000));
		const seen = new Set(Array.from({ length: 60 }, (_, i) => at(i * DOG_STAY_MS)));
		expect(seen.size).toBe(AREAS.length);
	});
});

describe('DogWalker', () => {
	let scene: ReturnType<typeof fakeScene>;
	let tap: ReturnType<typeof vi.fn>;
	let hold: ReturnType<typeof vi.fn>;
	let walker: InstanceType<typeof DogWalker>;
	let now = 0;
	/** A pond in the middle of the map, the one thing a dog may not walk into. */
	const pond = { x0: 400, y0: 200, x1: 600, y1: 400 };
	const blocked = (x: number, y: number) => x > pond.x0 && x < pond.x1 && y > pond.y0 && y < pond.y1;
	const bounds = () => ({ x0: 20, y0: 20, x1: 1000, y1: 700 });
	/** An area this dog is due in right now, and one it is not. */
	const dueIn = () => dogAreaAt('australian-shepherd', AREAS, now)!;
	const notDueIn = () => AREAS.find((a) => a !== dueIn())!;
	beforeEach(() => {
		scene = fakeScene();
		tap = vi.fn();
		hold = vi.fn();
		now = DOG_STAY_MS * 3 + 1000;
		walker = new DogWalker(scene as any, { tap, hold, allowed: () => true, blocked, bounds, now: () => now });
	});

	it('draws a roaming dog only in the area it is due in', () => {
		walker.sync(notDueIn(), [scout()], { x: 0, y: 0 }, AREAS);
		expect(live(scene)).toHaveLength(0);
		walker.sync(dueIn(), [scout()], { x: 0, y: 0 }, AREAS);
		expect(live(scene)).toHaveLength(1);
	});

	it('wanders the open ground and never stands in the pond', () => {
		walker.sync(dueIn(), [scout()], { x: 0, y: 0 }, AREAS);
		const [img] = live(scene);
		const spots = new Set<string>();
		for (let i = 0; i < 60 * 120; i++) {
			walker.update(1 / 60, { x: 0, y: 0 });
			expect(blocked(img.x, img.y + 1), `in the pond at ${img.x},${img.y}`).toBe(false);
			spots.add(`${Math.floor(img.x / 100)},${Math.floor(img.y / 100)}`);
		}
		expect(spots.size).toBeGreaterThan(4); // it gets around, not one corner
	});

	it('walks with its legs: the picture changes as it trots, and stands still when it stops', () => {
		walker.sync(dueIn(), [scout(true)], { x: 300, y: 300 }, AREAS);
		const [img] = live(scene);
		const p = { x: 300, y: 300 };
		const frames = new Set<string>();
		for (let i = 0; i < 90; i++) {
			p.x += 2.5;
			walker.update(1 / 60, p);
			if (img.texture) frames.add(img.texture);
		}
		expect(frames).toContain('dog-australian-shepherd-walk1');
		expect(frames).toContain('dog-australian-shepherd-walk2');
		for (let i = 0; i < 120; i++) walker.update(1 / 60, p);
		expect(img.texture).toBe('dog-australian-shepherd');
	});

	it('brings the dog with you into any area, beside you', () => {
		walker.sync('desert', [scout(true)], { x: 500, y: 300 }, AREAS);
		const [img] = live(scene);
		expect(Math.hypot(img.x - 500, img.y - 300)).toBeLessThan(40);
	});

	it('follows along your path and stops a little way back', () => {
		const p = { x: 300, y: 500 };
		walker.sync('meadow', [scout(true)], p, AREAS);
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

	it('curls up beside the bed with you and gets up when you wake', () => {
		const p = { x: 300, y: 300 };
		walker.sync('home', [scout(true)], p, AREAS);
		walker.update(1 / 60, p);
		const [img] = live(scene);
		walker.bedtime(300, 300, 3600);
		expect(img.texture).toBe('dog-australian-shepherd-sleep');
		const at = walker.nearest(300, 300, 100)!;
		expect(Math.abs(at.x - 300)).toBeGreaterThan(20); // beside the bed, not in it
		for (let i = 0; i < 180; i++) walker.update(1 / 60, p); // 3s: still asleep
		expect(img.texture).toBe('dog-australian-shepherd-sleep');
		for (let i = 0; i < 60; i++) walker.update(1 / 60, p);
		expect(img.texture).not.toBe('dog-australian-shepherd-sleep');
	});

	it('lies down beside you when you stand still a while, and gets up when you walk off', () => {
		const p = { x: 300, y: 500 };
		walker.sync('meadow', [scout(true)], p, AREAS);
		for (let i = 0; i < 60 * 5; i++) walker.update(1 / 60, p); // it comes to heel
		const [img] = live(scene);
		expect(img.texture).not.toBe('dog-australian-shepherd-sleep');
		for (let i = 0; i < 60 * 25; i++) walker.update(1 / 60, p);
		expect(img.texture).toBe('dog-australian-shepherd-sleep');
		// a pat wakes it
		walker.pet('forest');
		walker.update(1 / 60, p);
		expect(img.texture).not.toBe('dog-australian-shepherd-sleep');
		for (let i = 0; i < 60 * 25; i++) walker.update(1 / 60, p);
		expect(img.texture).toBe('dog-australian-shepherd-sleep');
		for (let i = 0; i < 60; i++) {
			p.x += 3;
			walker.update(1 / 60, p);
		}
		expect(img.texture).not.toBe('dog-australian-shepherd-sleep');
	});

	it('catches up at once when left far behind', () => {
		const p = { x: 100, y: 100 };
		walker.sync('meadow', [scout(true)], p, AREAS);
		p.x = 2000; // through a door, across the map
		walker.update(1 / 60, p);
		expect(walker.nearest(p.x, p.y, 100)).not.toBeNull();
	});

	it('a dog let go stays where you left it, even in an area it was not due in', () => {
		const p = { x: 300, y: 500 };
		walker.sync(notDueIn(), [scout(true)], p, AREAS);
		walker.sync(notDueIn(), [scout(false)], p, AREAS); // let it roam, here
		for (let i = 0; i < 60 * 5; i++) walker.update(1 / 60, p);
		expect(live(scene)).toHaveLength(1);
		expect(walker.nearest(p.x, p.y, 2000)?.companion).toBe(false);
	});

	it('when its time in an area is up, it walks off the edge rather than vanishing', () => {
		walker.sync(dueIn(), [scout()], { x: 0, y: 0 }, AREAS);
		const here = dueIn();
		now += DOG_STAY_MS; // time to move on
		if (dogAreaAt('australian-shepherd', AREAS, now) === here) now += DOG_STAY_MS;
		walker.update(1 / 60, { x: 0, y: 0 }); // the schedule is looked at
		expect(live(scene)).toHaveLength(1); // still here, heading off
		expect(walker.nearest(0, 0, 5000)).toBeNull(); // and not something to pet on its way out
		for (let i = 0; i < 60 * 12; i++) walker.update(1 / 60, { x: 0, y: 0 });
		expect(live(scene)).toHaveLength(0);
	});

	it('treats a short press on the dog as a tap and a long one as a hold', () => {
		walker.sync(dueIn(), [scout()], { x: 0, y: 0 }, AREAS);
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
