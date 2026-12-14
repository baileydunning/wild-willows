import { describe, it, expect, beforeEach } from 'vitest';
import { makeWorld, appearance, type Db } from './harness';
import { STATION_SITES, stationDoor } from '../../src/structures';

// Station grounds are reserved at their Tier 3 size from the moment a biome is
// open, so a station upgrade can never land on something the player built.
// The client greys the tiles out, but the server is the copy that counts, for
// placing, moving and shaping alike.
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

const grounds = STATION_SITES.forest.grounds;
const onGrounds = { x: grounds.x0 + 1, y: grounds.y1 };
// Two columns west of the grounds: new land, but not reserved.
const offGrounds = { x: grounds.x0 - 2, y: grounds.y1 };

const place = (x: number, y: number) => post('PlaceObject', { playerId: pid, objectId: 'shrub', area: 'forest', x, y });

beforeEach(async () => {
	mod = await loadTsServer();
	holder.db = makeWorld();
	pid = (await post('CreatePlayer', { name: 'Surveyor', passcode: '1234', appearance })).playerId;
	await holder.db.Player.patch(pid, {
		unlockedBiomes: ['meadow', 'forest'],
		craftedItems: { shrub: 5 },
		devUnlockAll: true,
	});
});

describe('station grounds', () => {
	it('refuse a placement', async () => {
		await expect(place(onGrounds.x, onGrounds.y)).rejects.toMatchObject({ code: 'server.err.reservedGround' });
	});

	it('allow the same placement just off the grounds, in the new land', async () => {
		const res = await place(offGrounds.x, offGrounds.y);
		expect(res.ok ?? true).toBeTruthy();
	});

	it('refuse a move onto them', async () => {
		const res = await place(offGrounds.x, offGrounds.y);
		const placementId = res.placement?.id || res.placementId;
		expect(placementId).toBeTruthy();
		await expect(
			post('MoveObject', { playerId: pid, placementId, x: onGrounds.x, y: onGrounds.y }),
		).rejects.toMatchObject({ code: 'server.err.reservedGround' });
	});

	it('take a path up to the door', async () => {
		await holder.db.Player.patch(pid, { craftedItems: { shrub: 5, 'gravel-path': 3 } });
		const door = stationDoor('forest', 1);
		const res = await post('PlaceObject', {
			playerId: pid,
			objectId: 'gravel-path',
			area: 'forest',
			x: door.x,
			y: door.y,
		});
		expect(res.ok ?? true).toBeTruthy();
		// …but never under the building as it stands
		const t1 = STATION_SITES.forest.footprint[1];
		await expect(
			post('PlaceObject', { playerId: pid, objectId: 'gravel-path', area: 'forest', x: t1.x0, y: t1.y0 }),
		).rejects.toMatchObject({ code: 'server.err.reservedGround' });
	});

	it('refuse digging', async () => {
		await expect(
			post('Terraform', { playerId: pid, area: 'forest', x: onGrounds.x, y: onGrounds.y, action: 'dig' }),
		).rejects.toMatchObject({ code: 'server.err.reservedGround' });
	});
});
