import { describe, it, expect, beforeEach } from 'vitest';
import { freshWorld, appearance, type World } from './harness';

// The crafted collectors added from playtest feedback: things you build that
// gather a material over time, the way the rain basin gathers water. Two of
// them needed new rules, pinned here:
//  - the Tideline Crate gives MIXED finds (a `pool` yield) rather than one thing;
//  - the Silt Trap has to stand beside open water (`nearWater`).

let w: World;
let pid: string;

beforeEach(async () => {
	w = await freshWorld();
	pid = (await w.post('CreatePlayer', { name: 'Collector', passcode: '1234', appearance })).playerId;
});

const standing = async (objectId: string, area: string) => {
	const placementId = `${pid}:pl_${objectId}`;
	await w.db.Placement.put({
		id: placementId,
		worldId: pid,
		playerId: pid,
		objectId,
		area,
		x: 6,
		y: 6,
		placedAt: Date.now() - 10 * 60_000,
	});
	return placementId;
};

const water = (area: string, x: number, y: number) =>
	w.db.TerrainTile.put({
		id: `${pid}:${area}:${x}:${y}`,
		worldId: pid,
		playerId: pid,
		area,
		x,
		y,
		type: 'water',
		updatedAt: Date.now(),
	});

describe('the tideline crate', () => {
	it('gives two finds, drawn from shells, driftwood and sea glass', async () => {
		const placementId = await standing('tideline-crate', 'coastal');
		const r = await w.post('HarvestPlacement', { playerId: pid, placementId });
		const kinds = Object.keys(r.gained);
		expect(Object.values(r.gained).reduce((n: number, q: any) => n + q, 0)).toBe(2);
		for (const k of kinds) expect(['shells', 'driftwood', 'sea-glass']).toContain(k);
		for (const k of kinds) expect(r.inventory[k]).toBeGreaterThanOrEqual(r.gained[k]);
	});

	it('never gives the kelp: it stays on the beach', async () => {
		for (let i = 0; i < 12; i++) {
			const placementId = await standing('tideline-crate', 'coastal');
			await w.db.Placement.patch(placementId, { lastHarvestAt: 0 });
			const r = await w.post('HarvestPlacement', { playerId: pid, placementId });
			expect(r.gained.kelp).toBeUndefined();
		}
	});
});

describe('the mossy log', () => {
	it('gives 2 moss', async () => {
		const placementId = await standing('mossy-log', 'forest');
		const r = await w.post('HarvestPlacement', { playerId: pid, placementId });
		expect(r.gained).toEqual({ moss: 2 });
	});
});

describe('the silt trap', () => {
	const place = (x: number, y: number) =>
		w.post('PlaceObject', { playerId: pid, objectId: 'silt-trap', area: 'meadow', x, y });

	beforeEach(async () => {
		await w.db.Player.patch(pid, { craftedItems: { 'silt-trap': 2 } });
	});

	it('will not go on dry ground', async () => {
		await expect(place(10, 10)).rejects.toThrow(/water/i);
	});

	it('goes beside open water', async () => {
		await water('meadow', 11, 10);
		const r = await place(10, 10);
		expect(r.ok ?? true).toBeTruthy();
	});

	it('a diagonal does not count as beside', async () => {
		await water('meadow', 11, 11);
		await expect(place(10, 10)).rejects.toThrow(/water/i);
	});

	it('gives 2 clay', async () => {
		const placementId = await standing('silt-trap', 'meadow');
		const r = await w.post('HarvestPlacement', { playerId: pid, placementId });
		expect(r.gained).toEqual({ clay: 2 });
	});
});

describe('the weather collectors', () => {
	const setWeather = (type: string) => w.db.Player.patch(pid, { devWeather: { type } });

	it('a fog net gives clean water in fog, and nothing in clear weather', async () => {
		const placementId = await standing('fog-net', 'meadow');
		await setWeather('clear');
		await expect(w.post('HarvestPlacement', { playerId: pid, placementId })).rejects.toThrow(/empty/i);
		await setWeather('fog');
		const r = await w.post('HarvestPlacement', { playerId: pid, placementId });
		expect(r.gained).toEqual({ 'clean-water': 2 });
	});

	it('a lightning rod gives stormglass in a storm, and only then', async () => {
		const placementId = await standing('lightning-rod', 'desert');
		await setWeather('heat');
		await expect(w.post('HarvestPlacement', { playerId: pid, placementId })).rejects.toThrow(/empty/i);
		await setWeather('storm');
		const r = await w.post('HarvestPlacement', { playerId: pid, placementId });
		expect(r.gained).toEqual({ stormglass: 1 });
	});
});

describe('crafted ponds', () => {
	it('a small pond gives water', async () => {
		const placementId = await standing('small-pond', 'meadow');
		const r = await w.post('HarvestPlacement', { playerId: pid, placementId });
		expect(r.gained).toEqual({ water: 1 });
	});

	it('a dammed pond gives more', async () => {
		const placementId = await standing('beaver-pond', 'wetland');
		const r = await w.post('HarvestPlacement', { playerId: pid, placementId });
		expect(r.gained).toEqual({ water: 2 });
	});

	it('a spring gives clean water', async () => {
		const placementId = await standing('fern-spring', 'forest');
		const r = await w.post('HarvestPlacement', { playerId: pid, placementId });
		expect(r.gained).toEqual({ 'clean-water': 1 });
	});
});
