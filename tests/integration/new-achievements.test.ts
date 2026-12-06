import { describe, it, expect, beforeEach } from 'vitest';
import { makeWorld, appearance, type Db } from './harness';

// The five achievements that came in with stations, dogs and flora
// (server/achievements.ts), earned from the save the same way the server earns
// every other one, and the five they replaced no longer awarded.
//
// Imports the TS SOURCE directly, like dogs-adopt.test.ts.

const holder: { db: Db } = { db: makeWorld() };
let mods: { endpoints: Record<string, any>; ach: any } | null = null;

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
	const ach = await import('../../server/achievements');
	mods = { endpoints, ach };
	return mods;
}

let m: NonNullable<typeof mods>;
let pid: string;
const post = (cls: string, body: any) => new m.endpoints[cls]().post(body);
const earned = async () => [...(await m.ach.earnedAchievementIds(pid))] as string[];
const ALL = ['meadow', 'forest', 'wetland', 'desert', 'alpine', 'coastal'];

beforeEach(async () => {
	m = await loadTsServer();
	holder.db = makeWorld();
	pid = (await post('CreatePlayer', { name: 'Keeper', passcode: '1234', appearance })).playerId;
});

describe('station achievements', () => {
	it('Building Up comes with the first station tier raised, Every Station Built with all at Tier 3', async () => {
		await holder.db.Player.patch(pid, { unlockedBiomes: ALL, stations: { forest: 2 } });
		await m.ach.awardAchievements(pid);
		let ids = await earned();
		expect(ids).toContain('first-upgrade');
		expect(ids).not.toContain('stations-complete');

		await holder.db.Player.patch(pid, {
			stations: { meadow: 3, forest: 3, wetland: 3, desert: 3, alpine: 3, coastal: 2 },
		});
		await m.ach.awardAchievements(pid);
		expect(await earned()).not.toContain('stations-complete');

		await holder.db.Player.patch(pid, {
			stations: { meadow: 3, forest: 3, wetland: 3, desert: 3, alpine: 3, coastal: 3 },
		});
		await m.ach.awardAchievements(pid);
		ids = await earned();
		expect(ids).toContain('stations-complete');
	});

	it('a station in a locked biome does not count', async () => {
		await holder.db.Player.patch(pid, { unlockedBiomes: ['meadow'], stations: { forest: 2 } });
		await m.ach.awardAchievements(pid);
		expect(await earned()).not.toContain('first-upgrade');
	});
});

describe('dog achievements', () => {
	it('Good Company comes with the first adoption, through the endpoint', async () => {
		await holder.db.Player.patch(pid, { home: { style: 'cabin', styleLocked: true } });
		await post('AdoptDog', { playerId: pid, biome: 'meadow', breed: 'border-collie' });
		const ids = await earned();
		expect(ids).toContain('first-dog');
		expect(ids).not.toContain('all-dogs');
	});

	it('The Whole Pack needs a dog in every biome', async () => {
		const dogs = (n: number) => Object.fromEntries(ALL.slice(0, n).map((b) => [b, { breed: 'x', adoptedAt: 1 }]));
		await holder.db.Player.patch(pid, { dogs: dogs(5) });
		await m.ach.awardAchievements(pid);
		expect(await earned()).not.toContain('all-dogs');
		await holder.db.Player.patch(pid, { dogs: dogs(6) });
		await m.ach.awardAchievements(pid);
		expect(await earned()).toContain('all-dogs');
	});
});

describe('Plant Collector', () => {
	it('counts plant species grown, and ignores ids that are not plants', async () => {
		const plants = (await import('../../data/habitat-objects.json')).records
			.filter((o: any) => o.plantable)
			.map((o: any) => o.id);
		const flora = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, 1]));
		await holder.db.Player.patch(pid, { found: { flora: { ...flora(plants.slice(0, 19)), bench: 1, gone: 1 } } });
		await m.ach.awardAchievements(pid);
		expect(await earned()).not.toContain('plant-collector');
		await holder.db.Player.patch(pid, { found: { flora: flora(plants.slice(0, 20)) } });
		await m.ach.awardAchievements(pid);
		expect(await earned()).toContain('plant-collector');
	});
});

describe('the retired five', () => {
	it('are no longer awarded, however far past them a save is', async () => {
		await holder.db.Player.patch(pid, {
			tools: { basket: 7, shovel: 7, 'watering-can': 7 },
			craftedEver: Object.fromEntries(Array.from({ length: 90 }, (_, i) => [`item-${i}`, 1])),
			metrics: { counts: { objectsPlaced: 500, terraformActions: 500, animalsObserved: 500 } },
		});
		await m.ach.awardAchievements(pid);
		const ids = await earned();
		for (const gone of ['fully-equipped', 'field-notes', 'master-builder', 'landscaper', 'recipe-collector'])
			expect(ids).not.toContain(gone);
		expect(ids).toContain('perfectly-equipped'); // kept
	});
});
