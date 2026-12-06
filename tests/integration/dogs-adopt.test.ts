import { describe, it, expect, beforeEach } from 'vitest';
import { makeWorld, appearance, type Db } from './harness';

// AdoptDog and DeferDog (server/endpoints-game.ts): one dog per biome, chosen
// once, from that biome's own pair, once its milestone is reached. The save
// keeps the breed and never a name.
//
// Imports the TS SOURCE directly, like station-upgrade.test.ts.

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
const adopt = (biome: string, breed: string, extra: Record<string, any> = {}) =>
	post('AdoptDog', { playerId: pid, biome, breed, ...extra });
const forestAtTier = (tier: number) =>
	holder.db.Player.patch(pid, { unlockedBiomes: ['meadow', 'forest'], stations: { forest: tier } });

beforeEach(async () => {
	mod = await loadTsServer();
	holder.db = makeWorld();
	pid = (await post('CreatePlayer', { name: 'Keeper', passcode: '1234', appearance })).playerId;
});

describe('AdoptDog', () => {
	it('refuses before the milestone: the house for the meadow, station Tier 2 elsewhere', async () => {
		await expect(adopt('meadow', 'great-pyrenees')).rejects.toMatchObject({ code: 'server.err.dogNotYet' });
		await forestAtTier(1);
		await expect(adopt('forest', 'german-shepherd')).rejects.toMatchObject({ code: 'server.err.dogNotYet' });
	});

	it("refuses a breed from another biome's pair, or no breed at all", async () => {
		await forestAtTier(2);
		await expect(adopt('forest', 'dalmatian')).rejects.toMatchObject({ code: 'server.err.unknownDog' });
		await expect(adopt('forest', 'poodle')).rejects.toMatchObject({ code: 'server.err.unknownDog' });
		await expect(adopt('volcano', 'german-shepherd')).rejects.toMatchObject({ code: 'server.err.unknownDog' });
	});

	it('adopts once, keeps the breed and the date, and refuses a second dog there', async () => {
		await forestAtTier(2);
		const r = await adopt('forest', 'australian-shepherd', { name: 'Scout' });
		expect(r.adopted).toEqual({ biome: 'forest', breed: 'australian-shepherd' });
		const row = await holder.db.Player.get(pid);
		expect(row.dogs.forest.breed).toBe('australian-shepherd');
		expect(typeof row.dogs.forest.adoptedAt).toBe('number');
		expect(JSON.stringify(row)).not.toContain('Scout'); // a name sent anyway is never stored
		await expect(adopt('forest', 'german-shepherd')).rejects.toMatchObject({
			code: 'server.err.dogAlreadyChosen',
		});
	});

	it('opens the meadow pair with the Meadow Ecology Center at Tier 2', async () => {
		await holder.db.Player.patch(pid, { home: { style: 'cabin', styleLocked: true } });
		await expect(adopt('meadow', 'great-pyrenees')).rejects.toMatchObject({ code: 'server.err.dogNotYet' });
		await holder.db.Player.patch(pid, { stations: { meadow: 2 } });
		expect((await adopt('meadow', 'great-pyrenees')).adopted.breed).toBe('great-pyrenees');
	});
});

describe('DeferDog', () => {
	it('remembers a biome put off, once, and adopting there clears it', async () => {
		await forestAtTier(2);
		expect((await post('DeferDog', { playerId: pid, biome: 'forest' })).dogsLater).toEqual(['forest']);
		expect((await post('DeferDog', { playerId: pid, biome: 'forest' })).dogsLater).toEqual(['forest']);
		const r = await adopt('forest', 'german-shepherd');
		expect(r.dogsLater).toEqual([]);
		expect((await holder.db.Player.get(pid)).dogsLater).toEqual([]);
	});

	it('refuses a biome that has no dogs', async () => {
		await expect(post('DeferDog', { playerId: pid, biome: 'volcano' })).rejects.toMatchObject({
			code: 'server.err.unknownDog',
		});
	});
});
