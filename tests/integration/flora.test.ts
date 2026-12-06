import { describe, it, expect, beforeEach } from 'vitest';
import { makeWorld, appearance, type Db } from './harness';

// The journal's Flora section keeps the first time each plant species was
// grown (player.found.flora). Plant writes it; repairSave REV 11 backfills it
// for a save that grew plants before the section existed.
//
// Imports the TS SOURCE directly, like discoveries.test.ts.

const holder: { db: Db } = { db: makeWorld() };
let mods: { endpoints: Record<string, any>; worlds: any } | null = null;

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
	const worlds = await import('../../server/worlds');
	mods = { endpoints, worlds };
	return mods;
}

let m: NonNullable<typeof mods>;
const post = (cls: string, body: any) => new m.endpoints[cls]().post(body);
let pid: string;

const bed = (x: number, y: number) =>
	holder.db.TerrainTile.put({ id: `${pid}:meadow:${x}:${y}`, worldId: pid, area: 'meadow', x, y, type: 'watered' });
const plant = (x: number, y: number) =>
	post('Plant', { playerId: pid, area: 'meadow', x, y, plantId: 'wildflower-patch' });

beforeEach(async () => {
	m = await loadTsServer();
	holder.db = makeWorld();
	pid = (await post('CreatePlayer', { name: 'Grower', passcode: '1234', appearance })).playerId;
});

describe('Plant records flora', () => {
	it('records a species the first time it is grown, and returns it', async () => {
		await holder.db.Player.patch(pid, { inventory: { seeds: 10 } });
		await bed(3, 3);
		const r = await plant(3, 3);
		const at = r.found?.flora?.['wildflower-patch'];
		expect(typeof at).toBe('number');
		expect((await holder.db.Player.get(pid)).found.flora['wildflower-patch']).toBe(at);
	});

	it('keeps the first date when the same species is planted again', async () => {
		await holder.db.Player.patch(pid, { inventory: { seeds: 10 } });
		await bed(3, 3);
		await bed(5, 5);
		const first = (await plant(3, 3)).found.flora['wildflower-patch'];
		const again = await plant(5, 5);
		expect(again.found).toBeUndefined(); // nothing new to send
		expect((await holder.db.Player.get(pid)).found.flora['wildflower-patch']).toBe(first);
	});
});

describe('backfillFlora', () => {
	it('fills in species from the plantings standing in the world, earliest date first', async () => {
		const put = (id: string, objectId: string, plantedAt?: number) =>
			holder.db.Placement.put({
				id: `${pid}:meadow:${id}`,
				worldId: pid,
				playerId: pid,
				objectId,
				area: 'meadow',
				x: 1,
				y: 1,
				plantedAt,
			});
		await put('a', 'wildflower-patch', 2000);
		await put('b', 'wildflower-patch', 1000);
		await put('c', 'berry-bush', 3000);
		await put('d', 'workbench'); // not a plant
		const d = await m.worlds.defs();
		await m.worlds.backfillFlora(pid, pid, d);
		expect((await holder.db.Player.get(pid)).found.flora).toEqual({ 'wildflower-patch': 1000, 'berry-bush': 3000 });
	});

	it('keeps a date the save already has, and the specimens beside it', async () => {
		await holder.db.Player.patch(pid, {
			found: { specimens: ['owl-pellet'], flora: { 'wildflower-patch': 500 } },
		});
		await holder.db.Placement.put({
			id: `${pid}:meadow:a`,
			worldId: pid,
			playerId: pid,
			objectId: 'wildflower-patch',
			area: 'meadow',
			x: 1,
			y: 1,
			plantedAt: 9000,
		});
		await m.worlds.backfillFlora(pid, pid, await m.worlds.defs());
		const found = (await holder.db.Player.get(pid)).found;
		expect(found).toEqual({ specimens: ['owl-pellet'], flora: { 'wildflower-patch': 500 } });
	});
});
