import { describe, it, expect, beforeEach } from 'vitest';
import { freshWorld, appearance, type World } from './harness';

// Steady Guardian (src/dogs.ts, server/biome.ts): with the Great Pyrenees, a
// second animal that is already ready comes home with the first, where without
// it the second waits for the next change to the land.
//
// The pillbug and the ladybug each need one thing (a crumbling log, a clover
// patch) and both wait on the grasshopper, which comes home alone (nothing
// returns with it: everything else is gated behind it). So: set out both of
// their things first, bring the grasshopper home, and the next change finds
// two animals ready at once.

let w: World;

async function twoReady(withGuardian: boolean) {
	const pid = (await w.post('CreatePlayer', { name: withGuardian ? 'Pyr' : 'NoPyr', passcode: '1234', appearance }))
		.playerId;
	const p = await w.db.Player.get(pid);
	await w.db.Player.patch(pid, {
		craftedItems: { ...p.craftedItems, 'rotting-log-crumble': 1, 'clover-patch': 1, 'grass-patch': 4 },
		...(withGuardian ? { dogs: { meadow: { breed: 'great-pyrenees', adoptedAt: 1 } } } : {}),
	});
	const place = (objectId: string, x: number, y: number) =>
		w.post('PlaceObject', { playerId: pid, objectId, area: 'meadow', x, y });
	await place('rotting-log-crumble', 5, 9);
	await place('clover-patch', 8, 9);
	const first = await place('grass-patch', 6, 6); // the grasshopper, alone
	const next = await place('grass-patch', 10, 6); // two are ready now
	return {
		first: (first.newAnimals || []).map((a: any) => a.animalId),
		next: (next.newAnimals || []).map((a: any) => a.animalId).sort(),
	};
}

beforeEach(async () => {
	w = await freshWorld();
});

describe('Steady Guardian', () => {
	it('brings a second ready animal home with the first', async () => {
		const r = await twoReady(true);
		expect(r.first).toEqual(['grasshopper']);
		expect(r.next).toEqual(['ladybug', 'pillbug']);
	});

	it('without the dog, they come one change at a time', async () => {
		const r = await twoReady(false);
		expect(r.first).toEqual(['grasshopper']);
		expect(r.next).toHaveLength(1);
	});
});
