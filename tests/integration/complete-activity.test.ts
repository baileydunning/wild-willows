import { describe, it, expect, beforeEach } from 'vitest';
import { makeWorld, appearance, type Db } from './harness';

// CompleteActivity (server/endpoints-game.ts): recording a station lesson as
// finished. It takes no answers and checks none (lessons never grade); it
// checks only that the station has the lesson's fixture yet.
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
const complete = (id: string) => post('CompleteActivity', { playerId: pid, id });
const openForest = (stations: Record<string, number> = {}) =>
	holder.db.Player.patch(pid, { unlockedBiomes: ['meadow', 'forest'], stations });

beforeEach(async () => {
	mod = await loadTsServer();
	holder.db = makeWorld();
	pid = (await post('CreatePlayer', { name: 'Learner', passcode: '1234', appearance })).playerId;
});

describe('CompleteActivity', () => {
	it('refuses an id that is not a lesson', async () => {
		await openForest();
		await expect(complete('nonsense')).rejects.toMatchObject({ code: 'server.err.unknownLesson' });
		await expect(complete('observation-board')).rejects.toMatchObject({ code: 'server.err.unknownLesson' });
	});

	it('refuses a lesson in a biome that is still locked', async () => {
		await expect(complete('track-plate')).rejects.toMatchObject({ code: 'server.err.biomeLocked' });
	});

	it('refuses a lesson the station does not have yet', async () => {
		await openForest();
		await expect(complete('night-scope')).rejects.toMatchObject({ code: 'server.err.lessonNotYet' });
	});

	it('records a lesson once, with the date, and a second run changes nothing', async () => {
		await openForest();
		const r = await complete('track-plate');
		expect(r.first).toBe(true);
		const at = (await holder.db.Player.get(pid)).lessons.done['track-plate'];
		expect(typeof at).toBe('number');
		const again = await complete('track-plate');
		expect(again.first).toBe(false);
		expect((await holder.db.Player.get(pid)).lessons.done['track-plate']).toBe(at);
	});

	it('opens Tier 3 lessons once the station is built up', async () => {
		await openForest({ forest: 3 });
		expect((await complete('night-scope')).first).toBe(true);
		expect(Object.keys((await holder.db.Player.get(pid)).lessons.done)).toEqual(['night-scope']);
	});
});
