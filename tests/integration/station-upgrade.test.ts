import { describe, it, expect, beforeEach } from 'vitest';
import { makeWorld, appearance, type Db } from './harness';
import { stationYard } from '../../src/structures';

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

	it('refuses an area with no station', async () => {
		await expect(upgrade('home')).rejects.toMatchObject({ code: 'server.err.unknownStation' });
	});

	it('the meadow has a station of its own, gated by the meadow', async () => {
		await expect(upgrade('meadow')).rejects.toMatchObject({ code: 'server.err.stationGateHealth' });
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

	it('spends nothing and changes no tier whenever it refuses', async () => {
		const plenty = { ...T2, ...T3, branches: 40, stones: 20, bark: 40 };
		const unchanged = async (stations: Record<string, number> | undefined) => {
			const row = await holder.db.Player.get(pid);
			expect(row.inventory).toEqual(plenty);
			expect(row.stations).toEqual(stations);
		};
		// locked biome
		await holder.db.Player.patch(pid, { inventory: { ...plenty } });
		await expect(upgrade()).rejects.toMatchObject({ code: 'server.err.biomeLocked' });
		await unchanged(undefined);
		// health gate
		await forestAt(44);
		await expect(upgrade()).rejects.toMatchObject({ code: 'server.err.stationGateHealth' });
		await unchanged(undefined);
		// animals gate
		await forestAt(80, 14);
		await holder.db.Player.patch(pid, { stations: { forest: 2 } });
		await expect(upgrade()).rejects.toMatchObject({ code: 'server.err.stationGateAnimals' });
		await unchanged({ forest: 2 });
		// already at the top
		await forestAt(100, 25);
		await holder.db.Player.patch(pid, { stations: { forest: 3 } });
		await expect(upgrade()).rejects.toMatchObject({ code: 'server.err.stationMaxed' });
		await unchanged({ forest: 3 });
	});

	it('builds one tier for a repeated request, even with the materials and gates for the next', async () => {
		await forestAt(100, 25);
		await holder.db.Player.patch(pid, { inventory: { ...T2, ...T3, bark: 32 } });
		const press = () => post('UpgradeStation', { playerId: pid, biome: 'forest', fromTier: 1 });
		const [first, second] = await Promise.allSettled([press(), press()]);
		expect(first).toMatchObject({ status: 'fulfilled', value: { upgraded: { biome: 'forest', tier: 2 } } });
		expect(second).toMatchObject({ status: 'rejected', reason: { code: 'server.err.stationAlreadyBuilt' } });
		const row = await holder.db.Player.get(pid);
		expect(row.stations).toEqual({ forest: 2 });
		// the Tier 3 materials are all still there
		expect(row.inventory).toEqual({ ...T3 });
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

/** Open `biome` at a health and returned count, and hand over `inventory`. */
async function biomeAt(biome: string, health: number, returnedCount: number, extra: Record<string, any> = {}) {
	await holder.db.Player.patch(pid, { unlockedBiomes: ['meadow', biome], ...extra });
	await holder.db.BiomeState.put({
		id: `${pid}:${biome}`,
		worldId: pid,
		playerId: pid,
		biomeId: biome,
		unlocked: true,
		health,
		returnedCount,
	});
}

async function placementsOf(objectId: string) {
	const out: any[] = [];
	for await (const p of holder.db.Placement.search()) if (p.worldId === pid && p.objectId === objectId) out.push(p);
	return out;
}

describe('what a station builds for itself', () => {
	it('alpine Tier 2 puts gear lockers in the Gear Room, as a chest', async () => {
		await biomeAt('alpine', 50, 0, { inventory: { stones: 22, moss: 10, branches: 12 } });
		await upgrade('alpine');
		const [lockers, ...more] = await placementsOf('gear-lockers');
		expect(more).toHaveLength(0);
		expect(lockers.area).toBe('station-alpine');
		const chest = await holder.db.Chest.get(lockers.id);
		expect(chest).toMatchObject({ area: 'station-alpine', capacity: 250 });
	});

	it('coastal Tier 3 puts the Wrack Rack in the yard, once', async () => {
		await biomeAt('coastal', 80, 15, {
			stations: { coastal: 2 },
			inventory: { driftwood: 26, 'sea-glass': 10, shells: 16, kelp: 10 },
		});
		await upgrade('coastal');
		const racks = await placementsOf('wrack-rack');
		expect(racks).toHaveLength(1);
		expect(racks[0]).toMatchObject({ area: 'coastal', ...stationYard('coastal') });
	});

	it('will not move or remove a station-made thing', async () => {
		await biomeAt('alpine', 50, 0, { inventory: { stones: 22, moss: 10, branches: 12 } });
		await upgrade('alpine');
		const [lockers] = await placementsOf('gear-lockers');
		await expect(post('MoveObject', { playerId: pid, placementId: lockers.id, x: 3, y: 3 })).rejects.toMatchObject({
			code: 'server.err.stationMadeStays',
		});
		await expect(post('RemoveObject', { playerId: pid, placementId: lockers.id })).rejects.toMatchObject({
			code: 'server.err.stationMadeStays',
		});
	});
});

describe('the Seed Library', () => {
	const bed = async (x: number, y: number) =>
		holder.db.TerrainTile.put({ id: `${pid}:desert:${x}:${y}`, worldId: pid, area: 'desert', x, y, type: 'watered' });

	it('charges no seeds for a desert native at Tier 3, and refunds only what was paid', async () => {
		await biomeAt('desert', 80, 15, { stations: { desert: 3 }, inventory: { sand: 1 } });
		await bed(5, 5);
		await post('Plant', { playerId: pid, area: 'desert', x: 5, y: 5, plantId: 'palo-verde-tree' });
		const [tree] = await placementsOf('palo-verde-tree');
		expect(tree.plantCostPaid).toEqual({ sand: 1 });
		expect((await holder.db.Player.get(pid)).inventory.seeds || 0).toBe(0);
		await post('RemoveObject', { playerId: pid, placementId: tree.id });
		const inv = (await holder.db.Player.get(pid)).inventory;
		expect(inv.sand).toBe(1);
		expect(inv.seeds || 0).toBe(0);
	});

	it('still charges seeds below Tier 3', async () => {
		await biomeAt('desert', 80, 15, { stations: { desert: 2 }, inventory: { sand: 1 } });
		await bed(6, 6);
		await expect(
			post('Plant', { playerId: pid, area: 'desert', x: 6, y: 6, plantId: 'palo-verde-tree' }),
		).rejects.toMatchObject({ code: 'server.err.notEnough' });
	});
});
