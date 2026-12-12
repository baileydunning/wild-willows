import { describe, it, expect, beforeEach } from 'vitest';
import { makeWorld, appearance, type Db } from './harness';
import { SCENERY_WATER, STATION_SITES } from '../../src/structures';

// The scenery water laid down with the expanded east zones (src/structures.ts).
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

beforeEach(async () => {
	m = await loadTsServer();
	holder.db = makeWorld();
	pid = (await post('CreatePlayer', { name: 'Finder', passcode: '1234', appearance })).playerId;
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

describe('clearMeadowStationGrounds', () => {
	it('moves what a save built on the Meadow Ecology Center grounds next door, and turns dug ground back to grass', async () => {
		const g = STATION_SITES.meadow.grounds;
		const put = (id: string, x: number, y: number) =>
			holder.db.Placement.put({
				id: `${pid}:meadow:${id}`,
				worldId: pid,
				playerId: pid,
				objectId: 'wildflower-patch',
				area: 'meadow',
				x,
				y,
			});
		await put('in1', g.x0 + 2, g.y0 + 2);
		await put('in2', g.x0 + 3, g.y0 + 2);
		await put('out', g.x1 + 3, g.y0); // already clear, stays put
		await holder.db.TerrainTile.put({
			id: `${pid}:meadow:${g.x0 + 1}:${g.y0 + 1}`,
			worldId: pid,
			playerId: pid,
			area: 'meadow',
			x: g.x0 + 1,
			y: g.y0 + 1,
			type: 'water',
		});
		await holder.db.Player.patch(pid, { repairRev: 11 });
		await m.worlds.repairSave(pid, pid, await m.worlds.defs());

		const inside = (p: any) => p.x >= g.x0 && p.x <= g.x1 && p.y >= g.y0 && p.y <= g.y1;
		const a = await holder.db.Placement.get(`${pid}:meadow:in1`);
		const b = await holder.db.Placement.get(`${pid}:meadow:in2`);
		const c = await holder.db.Placement.get(`${pid}:meadow:out`);
		expect(inside(a)).toBe(false);
		expect(inside(b)).toBe(false);
		expect(`${a.x},${a.y}`).not.toBe(`${b.x},${b.y}`); // never two on one tile
		expect([c.x, c.y]).toEqual([g.x1 + 3, g.y0]);
		expect(await holder.db.TerrainTile.get(`${pid}:meadow:${g.x0 + 1}:${g.y0 + 1}`)).toBeFalsy();
		expect((await holder.db.Player.get(pid)).repairRev).toBe(m.worlds.REPAIR_REV);
	});

	it('moves a chest on the grounds with its contents, keeping the chest record on the same tile', async () => {
		const g = STATION_SITES.meadow.grounds;
		const id = `${pid}:meadow:chest-on-grounds`;
		const at = { x: g.x0 + 1, y: g.y0 + 1 };
		await holder.db.Placement.put({ id, worldId: pid, playerId: pid, objectId: 'medium-chest', area: 'meadow', ...at });
		await holder.db.Chest.put({
			id,
			worldId: pid,
			playerId: pid,
			area: 'meadow',
			...at,
			size: 'medium-chest',
			// Above the medium chest's definition, so raiseChestCapacities leaves it
			// alone and this number proves the record itself came along.
			capacity: 900,
			contents: { branches: 7, seeds: 3 },
		});
		await holder.db.Player.patch(pid, { repairRev: 11 });
		await m.worlds.repairSave(pid, pid, await m.worlds.defs());

		const placed = await holder.db.Placement.get(id);
		const chest = await holder.db.Chest.get(id);
		expect(placed.x >= g.x0 && placed.x <= g.x1 && placed.y >= g.y0 && placed.y <= g.y1).toBe(false);
		expect([chest.x, chest.y]).toEqual([placed.x, placed.y]);
		expect(chest).toMatchObject({ size: 'medium-chest', capacity: 900, contents: { branches: 7, seeds: 3 } });
	});

	it('never moves anything onto open water', async () => {
		const g = STATION_SITES.meadow.grounds;
		const id = `${pid}:meadow:by-the-pond`;
		await holder.db.Placement.put({
			id,
			worldId: pid,
			playerId: pid,
			objectId: 'wildflower-patch',
			area: 'meadow',
			x: g.x1,
			y: g.y0,
		});
		// a ring of water all round the grounds, two tiles deep
		for (let x = g.x0 - 2; x <= g.x1 + 2; x++)
			for (let y = g.y0 - 2; y <= g.y1 + 2; y++) {
				const ring = x < g.x0 || x > g.x1 || y < g.y0 || y > g.y1;
				if (ring)
					await holder.db.TerrainTile.put({
						id: `${pid}:meadow:${x}:${y}`,
						worldId: pid,
						playerId: pid,
						area: 'meadow',
						x,
						y,
						type: 'water',
					});
			}
		await holder.db.Player.patch(pid, { repairRev: 11 });
		await m.worlds.repairSave(pid, pid, await m.worlds.defs());
		const placed = await holder.db.Placement.get(id);
		const tile = await holder.db.TerrainTile.get(`${pid}:meadow:${placed.x}:${placed.y}`);
		expect(tile?.type === 'water').toBe(false);
		expect(placed.x >= g.x0 && placed.x <= g.x1 && placed.y >= g.y0 && placed.y <= g.y1).toBe(false);
	});

	it('leaves the repair open when a full meadow has nowhere to put a piece, and finishes once there is room', async () => {
		const g = STATION_SITES.meadow.grounds;
		const defs = await m.worlds.defs();
		const id = `${pid}:meadow:no-room`;
		await holder.db.Placement.put({
			id,
			worldId: pid,
			playerId: pid,
			objectId: 'wildflower-patch',
			area: 'meadow',
			x: g.x0,
			y: g.y0,
		});
		// every other tile of the meadow already has something on it
		const fillers: string[] = [];
		for (let x = 0; x < 44; x++)
			for (let y = 0; y < 26; y++) {
				if (x >= g.x0 && x <= g.x1 && y >= g.y0 && y <= g.y1) continue;
				const fid = `${pid}:meadow:fill-${x}-${y}`;
				fillers.push(fid);
				await holder.db.Placement.put({
					id: fid,
					worldId: pid,
					playerId: pid,
					objectId: 'wildflower-patch',
					area: 'meadow',
					x,
					y,
				});
			}
		await holder.db.Player.patch(pid, { repairRev: 11 });
		await m.worlds.repairSave(pid, pid, defs);
		expect(await holder.db.Placement.get(id)).toMatchObject({ x: g.x0, y: g.y0 });
		expect((await holder.db.Player.get(pid)).repairRev).toBe(11); // tried again on the next write

		// the player clears a tile: the next pass moves the piece and closes the repair
		await holder.db.Placement.delete(fillers[Math.floor(fillers.length / 2)]);
		await m.worlds.repairSave(pid, pid, defs);
		const placed = await holder.db.Placement.get(id);
		expect(placed.x >= g.x0 && placed.x <= g.x1 && placed.y >= g.y0 && placed.y <= g.y1).toBe(false);
		expect((await holder.db.Player.get(pid)).repairRev).toBe(m.worlds.REPAIR_REV);
	});
});
