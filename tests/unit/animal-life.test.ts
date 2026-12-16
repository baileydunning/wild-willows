import { describe, it, expect } from 'vitest';
import {
	classifyObject,
	errandChance,
	fireflyCount,
	pickErrand,
	shoreSpots,
	type ErrandAnimal,
	type ErrandPartner,
	type LifeSpot,
} from '../../src/game/animalLife';
import { mulberry32 } from '../../src/game/worldRules';
import objects from '../../data/habitat-objects.json';

const TILE = 32;
const animal = (over: Partial<ErrandAnimal> = {}): ErrandAnimal => ({
	id: 'prairie-vole',
	kind: 'mammal',
	x: 100,
	y: 100,
	needs: new Set(),
	...over,
});
const partner = (over: Partial<ErrandPartner> = {}): ErrandPartner => ({ ...animal(over), idle: true, ...over });
const spot = (kind: LifeSpot['kind'], x: number, y: number, objectId?: string): LifeSpot => ({
	kind,
	x,
	y,
	faceX: x + 20,
	objectId,
});
/** Run many rolls and count the actions that come out. */
const tally = (me: ErrandAnimal, spots: LifeSpot[], partners: ErrandPartner[] = [], n = 400) => {
	const rng = mulberry32(7);
	const out: Record<string, number> = {};
	for (let i = 0; i < n; i++) {
		const e = pickErrand(me, spots, partners, rng);
		const k = e ? e.action : 'none';
		out[k] = (out[k] || 0) + 1;
	}
	return out;
};

describe('classifyObject', () => {
	it('reads the meadow pieces a new caretaker places first', () => {
		expect(classifyObject('grass-patch', { matureHours: 2 })).toBe('plant');
		expect(classifyObject('small-pond')).toBe('water');
		expect(classifyObject('bird-bath')).toBe('water');
		expect(classifyObject('wildflower-patch')).toBe('flower');
		expect(classifyObject('log-shelter')).toBe('shelter');
	});
	it('keeps decor that shares a word with a habitat out', () => {
		for (const id of ['stone-lantern', 'flower-vase', 'flower-cart', 'flower-pots', 'wooden-bench', 'trail-signpost'])
			expect(classifyObject(id)).toBeNull();
	});
	it('a thicket named for a basin is a thicket, and a wallow is water', () => {
		expect(classifyObject('willow-basin-thicket', { matureHours: 4 })).toBe('plant');
		expect(classifyObject('elk-wallow')).toBe('water');
	});
	it('gives every outdoor flower patch in the data a flower or plant reading', () => {
		const recs = (objects as any).records as { id: string; placement: string; matureHours?: number }[];
		for (const o of recs) {
			if (!/flower|popp|dais|lupine/.test(o.id) || /vase|cart|pots|planter/.test(o.id)) continue;
			expect(['flower', 'plant']).toContain(classifyObject(o.id, o));
		}
	});
});

describe('shoreSpots', () => {
	it('puts one spot on each dry tile touching the water, looking across it', () => {
		const water = new Set(['5,5']);
		const spots = shoreSpots(water, TILE);
		expect(spots).toHaveLength(4);
		for (const s of spots) {
			expect(water.has(`${Math.floor(s.x / TILE)},${Math.floor(s.y / TILE)}`)).toBe(false);
			expect(s.faceX).toBe(5 * TILE + 16);
		}
	});
	it('never offers a bridge or blocked tile as a bank', () => {
		const spots = shoreSpots(new Set(['5,5', '6,5']), TILE, (tx, ty) => tx === 7 && ty === 5);
		expect(spots.some((s) => Math.floor(s.x / TILE) === 7 && Math.floor(s.y / TILE) === 5)).toBe(false);
	});
	it('caps a large lake', () => {
		const water = new Set<string>();
		for (let x = 0; x < 40; x++) for (let y = 0; y < 3; y++) water.add(`${x},${y + 4}`);
		expect(shoreSpots(water, TILE, () => false, 20)).toHaveLength(20);
	});
});

describe('pickErrand', () => {
	it('a thirsty walker near the pond goes to drink, and nowhere is far away', () => {
		const out = tally(animal(), [spot('water', 160, 110)]);
		expect(out.drink).toBe(400);
	});
	it('nothing within reach means wandering as usual', () => {
		expect(tally(animal(), [spot('water', 2000, 2000)])).toEqual({ none: 400 });
	});
	it('an animal goes back to the habitat it needs and nibbles at a plant one', () => {
		const out = tally(animal({ needs: new Set(['damp-leaf-corner']) }), [spot('plant', 140, 100, 'damp-leaf-corner')]);
		expect(out.graze).toBeGreaterThan(0);
		expect(out.none).toBeUndefined();
	});
	it('insects visit flowers and never drink or greet', () => {
		const out = tally(
			animal({ id: 'ladybug', kind: 'insect' }),
			[spot('flower', 130, 100), spot('water', 120, 100)],
			[partner({ id: 'ladybug', kind: 'insect', x: 120 })],
		);
		expect(Object.keys(out)).toEqual(['hover']);
	});
	it('greets only an idle neighbour it gets along with', () => {
		const me = animal({ id: 'cottontail', eats: [] });
		expect(tally(me, [], [partner({ id: 'cottontail', x: 160 })]).greet).toBe(400);
		expect(tally(me, [], [partner({ id: 'cottontail', x: 160, idle: false })])).toEqual({ none: 400 });
		// predator and prey do not stop to say hello
		expect(tally(me, [], [partner({ id: 'red-fox', x: 160, eats: ['cottontail'] })])).toEqual({ none: 400 });
		// nor do a bird and a mammal
		expect(tally(me, [], [partner({ id: 'robin', kind: 'bird', x: 160 })])).toEqual({ none: 400 });
	});
	it('stops beside the one it greets, facing it, and says which one', () => {
		const e = pickErrand(
			animal({ id: 'cottontail' }),
			[],
			[partner({ id: 'cottontail', x: 200, y: 100 })],
			mulberry32(3),
		)!;
		expect(e.action).toBe('greet');
		expect(e.partner).toBe(0);
		expect(e.x).toBeLessThan(200);
		expect(e.faceX).toBe(200);
	});
});

describe('recovery makes the world busier', () => {
	it('errands grow more frequent with health', () => {
		expect(errandChance(100)).toBeGreaterThan(errandChance(20));
		expect(errandChance(0)).toBeGreaterThan(0);
		expect(errandChance(100)).toBeLessThan(1);
	});
	it('fireflies come out once the biome has made a start, more as it heals', () => {
		expect(fireflyCount(5)).toBe(0);
		expect(fireflyCount(23)).toBeGreaterThan(0);
		expect(fireflyCount(90)).toBeGreaterThan(fireflyCount(23));
	});
});
