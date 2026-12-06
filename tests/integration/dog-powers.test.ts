import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeWorld, appearance, type Db } from './harness';

// The dog powers on the server (src/dogs.ts, server/biome.ts,
// server/endpoints-game.ts): each changes only its own system, only for a save
// that owns the dog, and only by a little.
//
// Imports the TS SOURCE directly, like dogs-adopt.test.ts.

const holder: { db: Db } = { db: makeWorld() };
let mods: { endpoints: Record<string, any>; biome: any } | null = null;

async function loadTsServer() {
	if (mods) return mods;
	const g = globalThis as any;
	g.Resource = class {
		_id: any;
		constructor(id?: any) {
			this._id = id;
		}
		getId() {
			return this._id;
		}
	};
	g.databases = {
		get wildwillows() {
			return holder.db;
		},
	};
	const endpoints = (await import('../../server/resources')) as Record<string, any>;
	const biome = await import('../../server/biome');
	mods = { endpoints, biome };
	return mods;
}

let m: NonNullable<typeof mods>;
const post = (cls: string, body: any) => new m.endpoints[cls]().post(body);
let pid: string;
const own = (biome: string, breed: string) => ({ [biome]: { breed, adoptedAt: 1 } });
const collect = (resourceId: string, nodeId = 'n1', biomeId = 'meadow') =>
	post('CollectResource', { playerId: pid, biomeId, nodeId, resourceId });

beforeEach(async () => {
	m = await loadTsServer();
	holder.db = makeWorld();
	pid = (await post('CreatePlayer', { name: 'Handler', passcode: '1234', appearance })).playerId;
});
afterEach(() => vi.restoreAllMocks());

describe('the basket', () => {
	it('Hard Worker adds a tenth to capacity, and nothing without the dog', async () => {
		const player = await holder.db.Player.get(pid);
		const base = m.biome.inventoryCapacity(player);
		const withDog = m.biome.inventoryCapacity({ ...player, dogs: own('desert', 'australian-cattle-dog') });
		expect(withDog).toBe(Math.floor(base * 1.1));
	});

	it('Sled Team makes stones, clay and sand ride light, and nothing else', async () => {
		const player = { ...(await holder.db.Player.get(pid)), dogs: own('alpine', 'siberian-husky') };
		const d = await (await import('../../server/worlds')).defs();
		expect(m.biome.itemWeight('stones', d, player)).toBe(1);
		expect(m.biome.itemWeight('sand', d, player)).toBe(1);
		expect(m.biome.itemWeight('mud', d, player)).toBe(2);
		expect(m.biome.itemWeight('stones', d, { ...player, dogs: {} })).toBe(2);
	});
});

describe('gathering', () => {
	it('Work Drive brings a spot back 15 percent sooner', async () => {
		await holder.db.Player.patch(pid, { dogs: own('meadow', 'border-collie') });
		const t0 = Date.now();
		const now = vi.spyOn(Date, 'now').mockReturnValue(t0);
		await collect('seeds');
		now.mockReturnValue(t0 + 1000); // a second later: still regrowing
		await expect(collect('seeds')).rejects.toMatchObject({ code: 'server.err.regrowing' });
		const { NODE_REGEN_SECONDS } = await import('../../server/core');
		now.mockReturnValue(t0 + NODE_REGEN_SECONDS * 1000 * 0.86);
		await expect(collect('seeds')).resolves.toMatchObject({ ok: true });
	});

	it('without the Border Collie the spot keeps its usual time', async () => {
		const t0 = Date.now();
		const now = vi.spyOn(Date, 'now').mockReturnValue(t0);
		await collect('seeds');
		const { NODE_REGEN_SECONDS } = await import('../../server/core');
		now.mockReturnValue(t0 + NODE_REGEN_SECONDS * 1000 * 0.86);
		await expect(collect('seeds')).rejects.toMatchObject({ code: 'server.err.regrowing' });
	});

	it('Water Work sometimes adds one at the water, never elsewhere', async () => {
		await holder.db.Player.patch(pid, {
			dogs: own('wetland', 'portuguese-water-dog'),
			unlockedBiomes: ['meadow', 'wetland'],
		});
		vi.spyOn(Math, 'random').mockReturnValue(0.1); // a lucky roll
		const reeds = await collect('reeds', 'r1', 'wetland');
		expect(reeds.dogBonus).toBe(1);
		const seeds = await collect('seeds', 's1');
		expect(seeds.dogBonus).toBeUndefined();
	});

	it('Water Work adds nothing on an unlucky roll', async () => {
		await holder.db.Player.patch(pid, {
			dogs: own('wetland', 'portuguese-water-dog'),
			unlockedBiomes: ['meadow', 'wetland'],
		});
		vi.spyOn(Math, 'random').mockReturnValue(0.9);
		expect((await collect('reeds', 'r1', 'wetland')).dogBonus).toBeUndefined();
	});

	it('Keen Nose sometimes adds one at any gathering spot, at a smaller chance', async () => {
		await holder.db.Player.patch(pid, { dogs: own('forest', 'german-shepherd') });
		const roll = vi.spyOn(Math, 'random').mockReturnValue(0.2); // under one in four
		expect((await collect('seeds', 's1')).dogBonus).toBe(1);
		roll.mockReturnValue(0.3); // a roll Water Work would win, Keen Nose does not
		expect((await collect('branches', 'b1')).dogBonus).toBeUndefined();
	});

	it('Net Hauler sometimes adds one along the shore, and nothing inland', async () => {
		await holder.db.Player.patch(pid, {
			dogs: own('coastal', 'newfoundland'),
			unlockedBiomes: ['meadow', 'forest', 'wetland', 'desert', 'alpine', 'coastal'],
		});
		vi.spyOn(Math, 'random').mockReturnValue(0.1);
		expect((await collect('kelp', 'k1', 'coastal')).dogBonus).toBe(1);
		expect((await collect('seeds', 's1')).dogBonus).toBeUndefined();
	});

	it('no dog, no extra, however lucky the roll', async () => {
		vi.spyOn(Math, 'random').mockReturnValue(0);
		expect((await collect('seeds', 's1')).dogBonus).toBeUndefined();
	});
});

describe('comfort', () => {
	const animal = { requirements: { objects: { 'berry-bush': 1, 'wildflower-patch': 1 } } };

	it('Steady Guardian keeps a returned animal at Settled when its habitat is taken away', () => {
		const bare = {}; // everything it relied on is gone
		expect(m.biome.computeComfort(animal, bare)).toBeLessThan(30); // rarely seen, on its own
		expect(m.biome.computeComfort(animal, bare, 50)).toBe(50); // Settled, with the guardian
	});

	it('never lowers or caps an animal already doing well', () => {
		const lavish = { 'berry-bush': 60, 'wildflower-patch': 60 };
		const thriving = m.biome.computeComfort(animal, lavish);
		expect(m.biome.computeComfort(animal, lavish, 50)).toBe(thriving);
		expect(thriving).toBeGreaterThan(75);
	});
});

describe('harvesting', () => {
	it('Retrieve sometimes brings one more from a grown plant', async () => {
		const d = await (await import('../../server/worlds')).defs();
		const plant = d.objects.find((o: any) => o.plantable && o.yield?.resourceId && !o.yield?.pool);
		await holder.db.Player.patch(pid, {
			dogs: own('wetland', 'chesapeake-bay-retriever'),
			unlockedBiomes: d.biomes.map((b: any) => b.id),
		});
		const id = `${pid}:${plant.biomes[0]}:pl_test`;
		await holder.db.Placement.put({
			id,
			worldId: pid,
			playerId: pid,
			objectId: plant.id,
			area: plant.biomes[0],
			x: 3,
			y: 3,
			placedAt: 1,
			plantedAt: 1,
		});
		vi.spyOn(Math, 'random').mockReturnValue(0.1);
		const r = await post('HarvestPlacement', { playerId: pid, placementId: id });
		expect(r.gained[plant.yield.resourceId]).toBe((plant.yield.qty || 1) + 1);
	});
});
