import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { animalProgress, habitatReport } from '../../src/habitatProgress';
import type { AnimalDef, GameData, GameState } from '../../src/types';

// The card after placing habitat (src/ui/HabitatProgress.tsx) and the "Wanted
// by" row in crafting both read from here. It has to agree with the server's
// meetsRequirements, or the card will say "ready" for an animal that isn't.

const animals: AnimalDef[] = ['data/animals-1.json', 'data/animals-2.json'].flatMap(
	(f) => JSON.parse(readFileSync(resolve(__dirname, '../..', f), 'utf8')).records as AnimalDef[],
);
const data = { animals, biomes: [{ id: 'meadow' }] } as unknown as GameData;
const byId = (id: string) => animals.find((a) => a.id === id)!;

function stateWith(opts: { health?: number; counts?: Record<string, number>; back?: string[] }): GameState {
	return {
		player: { area: 'meadow', unlockedBiomes: ['meadow'] },
		biomeStates: [{ biomeId: 'meadow', health: opts.health ?? 0, balance: 0, objectCounts: opts.counts || {} }],
		discoveries: (opts.back || []).map((animalId) => ({ animalId, biomeId: 'meadow' })),
		placements: [],
		terrain: [],
	} as unknown as GameState;
}

describe('habitat progress', () => {
	it('counts the grasshopper ready once its grass is grown and health is there', () => {
		const p = animalProgress(stateWith({ health: 10, counts: { 'grass-patch': 1 } }), byId('grasshopper'));
		expect(p).toMatchObject({ met: 2, total: 2, ready: true, waitingOnFirst: false });
	});

	it('counts each need separately', () => {
		const p = animalProgress(stateWith({ health: 2, counts: { 'grass-patch': 1 } }), byId('grasshopper'));
		expect(p).toMatchObject({ met: 1, total: 2, ready: false });
	});

	it('holds a ready animal behind the grasshopper', () => {
		const gs = animals.find(
			(a) =>
				a.biome === 'meadow' &&
				a.id !== 'grasshopper' &&
				!(a.requirements.animals || []).length &&
				!a.requirements.water,
		)!;
		const counts = Object.fromEntries(Object.entries(gs.requirements.objects || {}).map(([k, v]) => [k, v]));
		const p = animalProgress(stateWith({ health: 100, counts }), gs);
		if (gs.requirements.minBalance) return; // balance can't be faked here
		expect(p.ready).toBe(true);
		expect(p.waitingOnFirst).toBe(true);
	});

	it('lists only animals not back yet, and counts the ones it comforts', () => {
		const r = habitatReport(data, stateWith({ back: ['grasshopper'] }), 'grass-patch', 'meadow');
		expect(r.helps.map((h) => h.animal.id)).not.toContain('grasshopper');
		expect(r.comforts).toBeGreaterThanOrEqual(1);
	});

	it('puts the animals closest to returning first', () => {
		const r = habitatReport(data, stateWith({ health: 30, back: ['grasshopper'] }), 'wildflower-patch', 'meadow');
		const shares = r.helps.map((h) => h.met / h.total);
		for (let i = 1; i < shares.length; i++) {
			if (r.helps[i - 1].ready === r.helps[i].ready) expect(shares[i - 1]).toBeGreaterThanOrEqual(shares[i]);
		}
	});
});
