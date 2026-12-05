import { describe, it, expect, beforeEach } from 'vitest';
import { makeWorld, appearance, type Db } from './harness';
import { SCENERY_WATER } from '../../src/structures';

// The specimens of the expanded east zones, and the scenery water laid
// down with them (src/structures.ts).
//
// Imports the TS SOURCE directly, like bed-doorway.test.ts, so this is covered
// without waiting on `npm run build:server`.

const holder: { db: Db } = { db: makeWorld() };
let mods: { endpoints: Record<string, any>; worlds: any; biome: any } | null = null;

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
	const biome = await import('../../server/biome');
	mods = { endpoints, worlds, biome };
	return mods;
}

let m: NonNullable<typeof mods>;
const post = (cls: string, body: any) => new m.endpoints[cls]().post(body);
let pid: string;

const find = (id: string) => post('RecordFind', { playerId: pid, id });

beforeEach(async () => {
	m = await loadTsServer();
	holder.db = makeWorld();
	pid = (await post('CreatePlayer', { name: 'Finder', passcode: '1234', appearance })).playerId;
});

describe('RecordFind', () => {
	it('refuses a specimen in an area that is not open yet', async () => {
		await expect(find('owl-pellet')).rejects.toMatchObject({ code: 'server.err.biomeLocked' });
	});

	it('refuses an id it does not know', async () => {
		await holder.db.Player.patch(pid, { unlockedBiomes: ['meadow', 'forest'] });
		await expect(find('no-such-thing')).rejects.toMatchObject({ code: 'server.err.unknownFind' });
	});

	it('sketches a specimen once, and a second look changes nothing', async () => {
		await holder.db.Player.patch(pid, { unlockedBiomes: ['meadow', 'forest'] });
		const first = await find('owl-pellet');
		expect(first.first).toBe(true);
		expect(first.found.specimens).toEqual(['owl-pellet']);
		const again = await find('owl-pellet');
		expect(again.first).toBe(false);
		expect(again.found.specimens).toEqual(['owl-pellet']);
		expect((await holder.db.Player.get(pid)).found).toEqual({ specimens: ['owl-pellet'] });
	});
});

describe('scenery water', () => {
	it('counts toward nothing in the water analysis', () => {
		const tiles = [
			{ x: 1, y: 1, type: 'water', scenery: true },
			{ x: 2, y: 1, type: 'water', scenery: true },
			{ x: 5, y: 5, type: 'water' },
		];
		expect(m.biome.analyzeWater(tiles).tiles).toBe(1);
		expect(m.biome.analyzeWater(tiles, true).tiles).toBe(1);
	});

	it('is laid down by the save repair for an area opened before the expansion', async () => {
		const wid = pid; // a solo world's id is its player's
		await holder.db.BiomeState.put({
			id: `${wid}:wetland`,
			worldId: wid,
			playerId: pid,
			biomeId: 'wetland',
			unlocked: true,
			health: 40,
		});
		await holder.db.Player.patch(pid, { unlockedBiomes: ['meadow', 'forest', 'wetland'], repairRev: 9 });
		await m.worlds.repairSave(wid, pid, await m.worlds.defs());

		const marsh = SCENERY_WATER.wetland!;
		for (const c of marsh) {
			const row = await holder.db.TerrainTile.get(`${wid}:wetland:${c.x}:${c.y}`);
			expect(row, `${c.x},${c.y}`).toMatchObject({ type: 'water', scenery: true, area: 'wetland' });
		}
		expect((await holder.db.Player.get(pid)).repairRev).toBe(m.worlds.REPAIR_REV);
	});

	it('never overwrites a tile the save already has', async () => {
		const wid = pid;
		const c = SCENERY_WATER.wetland![0];
		await holder.db.TerrainTile.put({
			id: `${wid}:wetland:${c.x}:${c.y}`,
			worldId: wid,
			playerId: pid,
			area: 'wetland',
			x: c.x,
			y: c.y,
			type: 'tilled',
		});
		await m.biome.seedSceneryTerrain(wid, pid, 'wetland');
		expect(await holder.db.TerrainTile.get(`${wid}:wetland:${c.x}:${c.y}`)).toMatchObject({ type: 'tilled' });
	});

	it('cannot be dug or cleared', async () => {
		const wid = pid;
		await holder.db.Player.patch(pid, { unlockedBiomes: ['meadow', 'forest', 'wetland'] });
		await m.biome.seedSceneryTerrain(wid, pid, 'wetland');
		const c = SCENERY_WATER.wetland![0];
		await expect(
			post('Terraform', { playerId: pid, area: 'wetland', x: c.x, y: c.y, action: 'dig' }),
		).rejects.toMatchObject({ code: 'server.err.sceneryTerrain' });
	});
});
