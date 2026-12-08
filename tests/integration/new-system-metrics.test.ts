import { describe, it, expect, beforeEach } from 'vitest';
import { freshWorld, appearance, type World } from './harness';

// The stations, dogs and journal update on the dashboard (MetricsSummary in
// server/endpoints-metrics.ts): who has tried each new system, which breed each
// adoption chose, and the two new activation steps. The breed tally rides on
// dogsAdopted, so it must not count as an action of its own.

let w: World;
beforeEach(async () => {
	w = await freshWorld();
});

describe('new-system metrics', () => {
	it('counts an adoption once as an action, and tallies the breed apart', async () => {
		const { playerId } = await w.post('CreatePlayer', { name: 'Pyr', passcode: '1234', appearance });
		await w.db.Player.patch(playerId, { stations: { meadow: 2 } });
		const before = (await w.get<any>('Metrics', playerId)).player;
		await w.post('AdoptDog', { playerId, biome: 'meadow', breed: 'great-pyrenees' });
		const after = (await w.get<any>('Metrics', playerId)).player;

		expect(after.counts.dogsAdopted).toBe(1);
		expect(after.counts['dog:great-pyrenees']).toBe(1);
		expect(after.totalActions - (before.totalActions || 0)).toBe(1);
	});

	it('reports each station, lesson and dog by biome in the metrics view the uplink sends', async () => {
		const { playerId } = await w.post('CreatePlayer', { name: 'Pyr', passcode: '1234', appearance });
		await w.db.Player.patch(playerId, {
			stations: { meadow: 2 },
			stationHistory: { meadow: { 2: 1_700_000_000_000 } },
			lessons: { done: { 'pollinator-board': 1_700_000_100_000 } },
		});
		await w.post('AdoptDog', { playerId, biome: 'meadow', breed: 'great-pyrenees' });
		const view = (await w.get<any>('Metrics', playerId)).player;

		// Meadow is open and at Tier 2; every other biome is still locked.
		expect(view.stations).toEqual({ meadow: 2, forest: 0, wetland: 0, desert: 0, alpine: 0, coastal: 0 });
		expect(view.stationHistory).toEqual({ meadow: { 2: 1_700_000_000_000 } });
		expect(view.lessonsDone).toEqual({ 'pollinator-board': 1_700_000_100_000 });
		expect(view.dogs.meadow.breed).toBe('great-pyrenees');
		expect(view.dogs.meadow.adoptedAt).toBeGreaterThan(0);
		// The breed only — a dog's name never leaves the device.
		expect(Object.keys(view.dogs.meadow).sort()).toEqual(['adoptedAt', 'breed']);
	});

	it('reports reach, depth and the breeds chosen in the summary', async () => {
		const uplink = (clientId: string, counts: Record<string, number>) =>
			w.post('SyncMetrics', {
				clientId,
				name: clientId,
				platform: 'desktop',
				os: 'mac',
				version: '0.3.0',
				snapshot: { name: clientId, playSeconds: 600, sessions: 1, totalActions: 20, lastSeenAt: Date.now(), counts },
			});
		await uplink('a', { dogsAdopted: 2, 'dog:great-pyrenees': 1, 'dog:newfoundland': 1, stationUpgrades: 3 });
		await uplink('b', { dogsAdopted: 1, 'dog:border-collie': 1 });
		await uplink('c', { resourcesCollected: 5 });

		const s = (await w.get<any>('MetricsSummary')).summary;
		expect(s.features.dogsAdopted).toMatchObject({ players: 2, total: 3, perPlayer: 1.5 });
		expect(s.features.stationUpgrades).toMatchObject({ players: 1, total: 3, perPlayer: 3 });
		expect(s.features.lessonsCompleted.players).toBe(0);
		expect(Object.keys(s.features).sort()).toEqual(
			['dogsAdopted', 'floraGrown', 'lessonsCompleted', 'stationUpgrades'].sort(),
		);
		expect(s.dogBreeds).toEqual({ 'great-pyrenees': 1, newfoundland: 1, 'border-collie': 1 });
		expect(s.funnel.adoptedDog).toBe(2);
		expect(s.funnel.upgradedStation).toBe(1);
	});
});
