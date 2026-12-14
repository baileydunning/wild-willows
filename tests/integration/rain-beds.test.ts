import { describe, it, expect, beforeEach } from 'vitest';
import { freshWorld, appearance, type World } from './harness';

// Rain waters the soil. While rain or a storm is falling on an area, a bed dug
// there comes out already watered (Terraform), and beds dug earlier are watered
// on the next heartbeat (the rain pass in Heartbeat). Rain never floods a bed
// into open water, and the heartbeat only looks once per in-game day.

let w: World;
let pid: string;

beforeEach(async () => {
	w = await freshWorld();
	pid = (await w.post<any>('CreatePlayer', { name: 'Rainy', passcode: '1234', appearance })).playerId;
});

const setWeather = (type: string) => w.db.Player.patch(pid, { devWeather: { type } });
const tileAt = (x: number, y: number) => w.db.TerrainTile.get(`${pid}:meadow:${x}:${y}`);
const putTile = (x: number, y: number, type: string) =>
	w.db.TerrainTile.put({
		id: `${pid}:meadow:${x}:${y}`,
		worldId: pid,
		playerId: pid,
		area: 'meadow',
		x,
		y,
		type,
		updatedAt: Date.now(),
	});

/** Dig the first open square in a row of candidates; returns the tile it made. */
async function digSomewhere(): Promise<any> {
	for (let x = 14; x < 26; x++) {
		const r = await w
			.post<any>('Terraform', { playerId: pid, area: 'meadow', x, y: 14, action: 'dig' })
			.catch(() => null);
		if (r?.tile) return r.tile;
	}
	throw new Error('nowhere to dig');
}

describe('rain and the soil', () => {
	it('a bed dug in clear weather is dry, and one dug in the rain is already watered', async () => {
		await setWeather('clear');
		expect((await digSomewhere()).type).toBe('tilled');
		await setWeather('rain');
		expect((await digSomewhere()).type).toBe('watered');
		await setWeather('storm');
		expect((await digSomewhere()).type).toBe('watered');
	});

	it('rain waters the beds already dug, and leaves open water and other areas alone', async () => {
		await setWeather('clear');
		await putTile(15, 16, 'tilled');
		await putTile(16, 16, 'tilled');
		await putTile(17, 16, 'water');
		await w.post('Heartbeat', { playerId: pid });
		expect((await tileAt(15, 16)).type).toBe('tilled'); // no rain, no change

		await setWeather('rain');
		const r = await w.post<any>('Heartbeat', { playerId: pid });
		expect(r.rainSoaked).toEqual([{ area: 'meadow', count: 2 }]);
		expect((await tileAt(15, 16)).type).toBe('watered');
		expect((await tileAt(16, 16)).type).toBe('watered');
		expect((await tileAt(17, 16)).type).toBe('water'); // never floods or touches open water
	});

	it('looks once per in-game day, not on every beat', async () => {
		await setWeather('rain');
		await w.post('Heartbeat', { playerId: pid });
		// A bed that appears later the same day without going through Terraform is
		// not picked up by a second beat: the day has already been looked at.
		await putTile(18, 16, 'tilled');
		const again = await w.post<any>('Heartbeat', { playerId: pid });
		expect(again.rainSoaked).toBeUndefined();
		expect((await tileAt(18, 16)).type).toBe('tilled');
	});
});
