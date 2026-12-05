import { describe, it, expect, beforeEach } from 'vitest';
import { makeWorld, appearance, type Db } from './harness';

// Stations (src/stations.ts): Tier 1 stands as soon as its biome is open, and
// UpgradeStation buys Tiers 2 and 3 against the station's own biome.
//
// Imports the TS SOURCE directly, like bed-doorway.test.ts, so this is covered
// without waiting on `npm run build:server`.

const holder: { db: Db } = { db: makeWorld() };
let endpoints: Record<string, any> | null = null;

async function loadTsServer(): Promise<Record<string, any>> {
	if (endpoints) return endpoints;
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
	endpoints = (await import('../../server/resources')) as Record<string, any>;
	return endpoints;
}

let mod: Record<string, any>;
const post = (cls: string, body: any) => new (mod as any)[cls]().post(body);
let pid: string;

const upgrade = (biome = 'forest') => post('UpgradeStation', { playerId: pid, biome });

/** Open the forest at a given health and returned-animal count. */
async function forestAt(health: number, returnedCount = 0) {
	await holder.db.Player.patch(pid, { unlockedBiomes: ['meadow', 'forest'] });
	await holder.db.BiomeState.put({
		id: `${pid}:forest`,
		worldId: pid,
		playerId: pid,
		biomeId: 'forest',
		unlocked: true,
		health,
		returnedCount,
	});
}

const T2 = { branches: 20, bark: 12, stones: 8 };
const T3 = { bark: 20, pinecones: 12, moss: 10, clay: 8 };

beforeEach(async () => {
	mod = await loadTsServer();
	holder.db = makeWorld();
	pid = (await post('CreatePlayer', { name: 'Ranger', passcode: '1234', appearance })).playerId;
});

describe('UpgradeStation', () => {
	it('refuses a station whose biome is still locked', async () => {
		await expect(upgrade()).rejects.toMatchObject({ code: 'server.err.biomeLocked' });
	});

	it('refuses a biome with no station, or one not built yet', async () => {
		await expect(upgrade('meadow')).rejects.toMatchObject({ code: 'server.err.unknownStation' });
		await expect(upgrade('desert')).rejects.toMatchObject({ code: 'server.err.unknownStation' });
	});

	it('refuses Tier 2 below 45% forest health', async () => {
		await forestAt(44);
		await holder.db.Player.patch(pid, { inventory: { ...T2 } });
		await expect(upgrade()).rejects.toMatchObject({ code: 'server.err.stationGateHealth' });
	});

	it('refuses Tier 2 without the materials, and spends nothing', async () => {
		await forestAt(50);
		await holder.db.Player.patch(pid, { inventory: { branches: 20, bark: 12, stones: 7 } });
		await expect(upgrade()).rejects.toMatchObject({ code: 'server.err.notEnough' });
		expect((await holder.db.Player.get(pid)).inventory).toEqual({ branches: 20, bark: 12, stones: 7 });
	});

	it('builds Tier 2: charges the materials and writes the tier and the date', async () => {
		await forestAt(50);
		await holder.db.Player.patch(pid, { inventory: { ...T2, seeds: 3 } });
		const r = await upgrade();
		expect(r.upgraded).toEqual({ biome: 'forest', tier: 2 });
		const row = await holder.db.Player.get(pid);
		expect(row.stations).toEqual({ forest: 2 });
		expect(typeof row.stationHistory.forest[2]).toBe('number');
		expect(row.inventory).toEqual({ seeds: 3 });
	});

	it('Tier 3 also wants 15 forest animals back', async () => {
		await forestAt(80, 14);
		await holder.db.Player.patch(pid, { stations: { forest: 2 }, inventory: { ...T3 } });
		await expect(upgrade()).rejects.toMatchObject({ code: 'server.err.stationGateAnimals' });
		await forestAt(80, 15);
		await holder.db.Player.patch(pid, { stations: { forest: 2 } });
		expect((await upgrade()).upgraded.tier).toBe(3);
	});

	it('refuses past Tier 3', async () => {
		await forestAt(100, 25);
		await holder.db.Player.patch(pid, { stations: { forest: 3 } });
		await expect(upgrade()).rejects.toMatchObject({ code: 'server.err.stationMaxed' });
	});
});

describe('stepping inside', () => {
	it('lets the caretaker into an open station', async () => {
		await forestAt(10);
		await post('SyncPlayer', { playerId: pid, area: 'station-forest', x: 15, y: 10 });
		expect((await holder.db.Player.get(pid)).area).toBe('station-forest');
	});

	it('refuses a station in a locked biome', async () => {
		await expect(post('SyncPlayer', { playerId: pid, area: 'station-forest' })).rejects.toMatchObject({
			code: 'server.err.biomeLocked',
		});
	});

	it('refuses placing anything inside a station', async () => {
		await forestAt(10);
		await holder.db.Player.patch(pid, { craftedItems: { 'home-bed': 1 } });
		await expect(
			post('PlaceObject', { playerId: pid, objectId: 'home-bed', area: 'station-forest', x: 14, y: 9 }),
		).rejects.toMatchObject({ code: 'server.err.unknownArea' });
	});
});
