import { describe, it, expect, beforeEach } from 'vitest';
import { freshWorld, appearance, type World } from './harness';

// A Chest row keeps the capacity it was built with. When the chest definitions
// are retuned, the save repair (raiseChestCapacities) brings older chests up to
// the new number on the next login, and never lowers one.

let w: World;
let pid: string;

const chests = async () => (await w.get('GameState', pid)).chests as any[];

beforeEach(async () => {
	w = await freshWorld();
	pid = (await w.post('CreatePlayer', { name: 'Wren', passcode: '1234', appearance })).playerId;
});

describe('chest capacity', () => {
	it('gives a new save a starter chest at the small chest capacity', async () => {
		const [starter] = await chests();
		expect(starter).toMatchObject({ size: 'small-chest', capacity: 360 });
	});

	it('raises a chest built before the change on the next login', async () => {
		const [starter] = await chests();
		await w.db.Chest.patch(starter.id, { capacity: 120, contents: { seeds: 100 } });
		await w.db.Player.patch(pid, { repairRev: 0 });
		await w.post('LoginPlayer', { name: 'Wren', passcode: '1234' });
		const after = (await chests()).find((c) => c.id === starter.id);
		expect(after.capacity).toBe(360);
		expect(after.contents.seeds).toBe(100); // contents untouched
	});

	it('never lowers a chest that already holds more', async () => {
		const [starter] = await chests();
		await w.db.Chest.patch(starter.id, { capacity: 9999 });
		await w.post('LoginPlayer', { name: 'Wren', passcode: '1234' });
		expect((await chests()).find((c) => c.id === starter.id).capacity).toBe(9999);
	});
});
