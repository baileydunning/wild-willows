import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Click to move as WorldScene wires it up: the real installPointer,
// registerInteractable, handleMovement, handleInteraction, installBridgeEvents
// and resetTransientState, on a scene whose Phaser half is stubbed out. The
// rules of the walk itself are in click-walk.test.ts; this is about what the
// scene does with them.

vi.mock('phaser', () => {
	const between = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);
	return {
		default: {
			Scene: class {},
			Math: {
				Clamp: (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)),
				Distance: { Between: between },
				DegToRad: (d: number) => (d * Math.PI) / 180,
			},
			Input: { Keyboard: { JustDown: (k: any) => k.just === true } },
			BlendModes: {},
			Display: { Color: { HexStringToColor: () => ({ color: 0 }) } },
		},
	};
});

const { WorldScene, TILE } = await import('../../src/game/WorldScene');
const { bridge } = await import('../../src/game/bridge');
const { TERRAFORM_REPEAT_MS } = await import('../../src/game/worldRules');

type Handler = (...args: any[]) => void;

/** Anything with a `.on`, whose handlers a test can fire. */
function emitter() {
	const handlers: Record<string, Handler[]> = {};
	const e: any = {
		on: (ev: string, fn: Handler) => ((handlers[ev] ||= []).push(fn), e),
		fire: (ev: string, ...args: any[]) => (handlers[ev] || []).forEach((h) => h(...args)),
	};
	return e;
}

function sprite(x = 0, y = 0) {
	const s: any = { x, y, scene: {}, visible: true, rotation: 0, depth: 0 };
	for (const m of ['setRotation', 'setFlipX', 'setDepth', 'setAlpha', 'setScale', 'lineStyle', 'strokeEllipse'])
		s[m] = () => s;
	s.setPosition = (nx: number, ny: number) => ((s.x = nx), (s.y = ny), s);
	s.setVisible = (v: boolean) => ((s.visible = v), s);
	return s;
}

const at = (tx: number, ty: number) => ({ x: tx * TILE + TILE / 2, y: ty * TILE + TILE / 2 });

const HOME = { x: 12, y: 15 };
let scene: any;
let sent: { ev: string; p: any }[];
let unsubs: (() => void)[];
let restarts: any[];
let presses = 0;

const events = (ev: string) => sent.filter((s) => s.ev === ev).map((s) => s.p);

/** One press on the world: the object's handler, then the scene's, as Phaser does. */
function click(tx: number, ty: number, on?: any, init: Partial<MouseEvent> = {}) {
	const p = at(tx, ty);
	const pointer = { worldX: p.x, worldY: p.y, button: 0, event: { press: ++presses, ...init }, downTime: 1 };
	on?.fire('pointerdown', pointer);
	scene.input.fire('pointerdown', pointer, on ? [on] : []);
}

/** Run frames until the walk ends (or `frames` pass). */
function walk(frames = 600) {
	for (let i = 0; i < frames && scene.walk.target; i++) step();
}
function step(dt = 1 / 60) {
	scene.time.now += dt * 1000;
	scene.handleMovement(dt);
}

beforeEach(() => {
	sent = [];
	restarts = [];
	Object.assign(bridge.shared, {
		uiBlocking: false,
		pad: { x: 0, y: 0 },
		joy: { x: 0, y: 0 },
		data: null,
		state: { player: { id: 'p', area: 'meadow', tools: {} }, placements: [], terrain: [], biomeStates: [] },
	});
	unsubs = ['terraform-at', 'collect-node', 'bed-clicked', 'toast', 'used'].map((ev) =>
		bridge.on(ev, (p: any) => sent.push({ ev, p })),
	);
	scene = new WorldScene();
	const start = at(HOME.x, HOME.y);
	Object.assign(scene, {
		area: 'meadow',
		alive: true,
		player: sprite(start.x, start.y),
		input: emitter(),
		time: { now: 10_000 },
		tweens: { killTweensOf: vi.fn(), add: vi.fn() },
		add: { graphics: () => sprite() },
		game: { canvas: null },
		scene: { restart: (d: any) => restarts.push(d), isActive: () => true },
		moveKeys: { up: [], down: [], left: [], right: [], interact: [] },
	});
	scene.installPointer();
	scene.installBridgeEvents();
	bridge.emit('tool-selected', 'basket');
});

afterEach(() => {
	for (const u of [...unsubs, ...scene.unsubs]) u();
	scene.unsubs = [];
});

/** Something you can click, far enough off to need walking to. */
function chest(tx: number, ty: number) {
	const zone = emitter();
	scene.registerInteractable({ ...at(tx, ty), label: 'chest', action: () => bridge.emit('used', { tx, ty }) }, zone);
	return zone;
}

/** A garden bed or a gathering spot: tools reach the ground beneath it. */
function ground(tx: number, ty: number, beforeTerraform?: any) {
	const zone = emitter();
	const it = { ...at(tx, ty), label: 'ground', action: () => bridge.emit('used', { tx, ty }) };
	scene.registerInteractable(it, zone, { terraformPassthrough: true, beforeTerraform });
	return zone;
}

describe('scene transitions', () => {
	it('changing area drops the walk before the restart runs', () => {
		click(20, 15, chest(20, 15));
		expect(scene.walk.target).not.toBeNull();
		bridge.emit('area-changed', 'forest');
		expect(restarts).toHaveLength(1);
		walk();
		expect(events('used')).toEqual([]);
	});

	it('an area change to where you already are leaves the walk alone', () => {
		click(20, 15);
		bridge.emit('area-changed', 'meadow');
		expect(scene.walk.target).not.toBeNull();
	});

	it('a restarted scene inherits no walk, action, ring or stuck time', () => {
		scene.walkBlocked = (x: number) => x > scene.player.x; // a wall to the right
		click(20, 15, chest(20, 15));
		for (let i = 0; i < 15; i++) step(); // 250 ms of pushing against it
		expect(scene.walk.target).not.toBeNull();
		scene.moveMarker.scene = undefined; // destroyed with the old display list
		scene.tweens.killTweensOf.mockClear();
		scene.endStillness = () => {};
		scene.resetTransientState();
		expect(scene.walk.target).toBeNull();
		expect(scene.moveMarker).toBeNull();
		expect(scene.tweens.killTweensOf).not.toHaveBeenCalled();

		click(20, 15); // a fresh walk gets the full wait before it gives up
		for (let i = 0; i < 15; i++) step();
		expect(scene.walk.target).not.toBeNull();
		expect(scene.moveMarker.visible).toBe(true);
		walk();
		expect(events('used')).toEqual([]);
	});

	it('shutdown forgets the walk too', () => {
		click(20, 15, chest(20, 15));
		Object.assign(scene, { setWalkAudio: () => {}, setFireAudio: () => {}, clearGrowthTimer: () => {} });
		scene.shutdown();
		expect(scene.walk.target).toBeNull();
		expect(scene.moveMarker).toBeNull();
	});
});

describe('switching tools and targets', () => {
	it('walks over and uses the thing, once', () => {
		click(20, 15, chest(20, 15));
		walk();
		expect(events('used')).toEqual([{ tx: 20, ty: 15 }]);
	});

	it('putting the tool away cancels what it was going to do', () => {
		bridge.emit('tool-selected', 'shovel');
		click(20, 15);
		expect(scene.walk.target).not.toBeNull();
		bridge.emit('tool-selected', 'watering-can');
		expect(scene.walk.target).toBeNull();
		walk();
		expect(events('terraform-at')).toEqual([]);
	});

	it('picking the same tool again changes nothing, and a plain walk carries on', () => {
		bridge.emit('tool-selected', 'shovel');
		click(20, 15);
		bridge.emit('tool-selected', 'shovel');
		expect(scene.walk.target).not.toBeNull();
		bridge.emit('tool-selected', 'basket');
		click(20, 15);
		bridge.emit('tool-selected', 'shovel');
		expect(scene.walk.target).not.toBeNull();
	});

	it('a new target replaces the pending action', () => {
		const far = chest(20, 15);
		click(20, 15, far);
		click(4, 15);
		walk();
		expect(events('used')).toEqual([]);
		expect(scene.player.x).toBeLessThan(at(HOME.x, HOME.y).x);
	});

	it('using something beside you cancels it, by click', () => {
		click(20, 15, chest(20, 15));
		click(13, 15, chest(13, 15));
		walk();
		expect(events('used')).toEqual([{ tx: 13, ty: 15 }]);
	});

	it('digging a tile in reach cancels it', () => {
		bridge.emit('tool-selected', 'shovel');
		click(20, 15);
		click(13, 15);
		expect(scene.walk.target).toBeNull();
		expect(events('terraform-at').map((p) => p.x)).toEqual([13]);
	});

	it('a press while another button is held still counts as a new click', () => {
		// `click` never changes downTime, which is how Phaser behaves then.
		click(20, 15, chest(20, 15));
		click(20, 15, undefined, { shiftKey: true });
		expect(scene.walk.target).toBeNull();
	});
});

describe('the repeat guard', () => {
	beforeEach(() => bridge.emit('tool-selected', 'shovel'));

	it('swallows a double click on a tile in reach, rather than walking into a second dig', () => {
		click(13, 15);
		click(13, 15);
		walk();
		expect(events('terraform-at')).toHaveLength(1);
	});

	it('covers a dig done on arrival', () => {
		click(20, 15);
		walk();
		expect(events('terraform-at')).toHaveLength(1);
		click(20, 15); // still clicking as the walk lands
		walk();
		expect(events('terraform-at')).toHaveLength(1);
		scene.time.now += TERRAFORM_REPEAT_MS;
		click(20, 15);
		expect(events('terraform-at')).toHaveLength(2);
	});

	it('swallows a deferred dig on a tile only just worked', () => {
		click(20, 15);
		scene.lastTerraformAt.set('20,15', scene.time.now + 60_000);
		walk();
		expect(events('terraform-at')).toEqual([]);
	});
});

describe('distant beds and gathering spots', () => {
	it('walks to a watered bed and floods it with the can', () => {
		(bridge.shared.state as any).terrain = [{ area: 'meadow', x: 20, y: 15, type: 'watered' }];
		bridge.emit('tool-selected', 'watering-can');
		click(20, 15, ground(20, 15));
		expect(events('terraform-at')).toEqual([]);
		walk();
		expect(events('terraform-at')).toMatchObject([{ x: 20, y: 15, action: 'water', expect: 'watered' }]);
		expect(events('used')).toEqual([]);
	});

	it('walks to a gathering spot, and picks it up just before the dig', () => {
		bridge.emit('tool-selected', 'shovel');
		const before = (tx: number, ty: number) => bridge.emit('collect-node', { tx, ty });
		click(20, 15, ground(20, 15, before));
		expect(sent).toEqual([]);
		walk();
		expect(sent.map((s) => s.ev)).toEqual(['collect-node', 'terraform-at']);
	});

	it('with the basket, a distant bed still opens for planting', () => {
		click(20, 15, ground(20, 15));
		walk();
		expect(events('used')).toHaveLength(1);
		expect(events('terraform-at')).toEqual([]);
	});

	it('does not walk to ground that cannot be shaped', () => {
		(bridge.shared.state as any).placements = [{ id: 'c', area: 'meadow', x: 20, y: 15, objectId: 'chest' }];
		bridge.emit('tool-selected', 'shovel');
		click(20, 15, ground(20, 15));
		expect(scene.walk.target).toBeNull();
	});
});

describe('collision', () => {
	it('gives up at a wall, says so, and does not use the thing behind it', () => {
		const wall = at(15, 15).x;
		scene.walkBlocked = (x: number) => x > wall;
		click(22, 15, chest(22, 15));
		walk();
		expect(scene.walk.target).toBeNull();
		expect(scene.player.x).toBeLessThanOrEqual(wall);
		expect(events('used')).toEqual([]);
		expect(events('toast')).toHaveLength(1);
		expect(scene.moveMarker.visible).toBe(false);
	});

	it('slides along an edge on the way', () => {
		const bank = at(0, 16).y;
		scene.walkBlocked = (_x: number, y: number) => y > bank;
		click(20, 18, chest(20, 18));
		walk();
		expect(events('used')).toHaveLength(1);
		expect(scene.player.y).toBeLessThanOrEqual(bank);
	});
});

describe('taking over', () => {
	const cases: [string, () => void][] = [
		['a movement key', () => (scene.moveKeys.left = [{ isDown: true }])],
		['the controller stick', () => (bridge.shared.pad = { x: -1, y: 0 } as any)],
		['the touch joystick', () => (bridge.shared.joy = { x: -1, y: 0 } as any)],
	];
	it.each(cases)('%s ends the walk for good', (_name, press) => {
		click(20, 15, chest(20, 15));
		step();
		const x = scene.player.x;
		press();
		step();
		expect(scene.walk.target).toBeNull();
		expect(scene.player.x).toBeLessThan(x);
		scene.moveKeys.left = [];
		bridge.shared.pad = { x: 0, y: 0 } as any;
		bridge.shared.joy = { x: 0, y: 0 } as any;
		for (let i = 0; i < 300; i++) step();
		expect(events('used')).toEqual([]);
	});

	it('so does opening a panel', () => {
		click(20, 15, chest(20, 15));
		bridge.shared.uiBlocking = true;
		step();
		bridge.shared.uiBlocking = false;
		walk();
		expect(events('used')).toEqual([]);
	});

	it.each(['the interact key', 'A on the controller'])('using what is beside you with %s cancels it', (how) => {
		click(20, 15, chest(20, 15));
		const beside = { x: scene.player.x, y: scene.player.y, label: 'gate', action: () => bridge.emit('used', 'beside') };
		Object.assign(scene, {
			nearestInteractable: () => beside,
			highlight: sprite(),
			tileCursor: sprite(),
			syncRingPulse: () => {},
		});
		if (how.startsWith('A')) scene.padInteract = true;
		else scene.moveKeys.interact = [{ just: true, isDown: true }];
		scene.handleInteraction();
		walk();
		expect(events('used')).toEqual(['beside']);
	});
});
