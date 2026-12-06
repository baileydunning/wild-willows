import { describe, it, expect } from 'vitest';
import achievementsData from '../../data/achievements.json';
import { makeWorld, type Db } from './harness';

// Every achievement lives twice: its `req` in data/achievements.json, which is
// what the Achievements panel tells the player to do, and its trigger in
// server/achievements.ts, which is what actually awards it. This holds the two
// together: for each achievement it builds a save that meets the `req` exactly
// and one that falls one step short, and asks the trigger about both.

const holder: { db: Db } = { db: makeWorld() };

async function loadAch() {
	const g = globalThis as any;
	g.Resource ??= class {
		_id: any;
		constructor(id?: any) {
			this._id = id;
		}
		getId() {
			return this._id;
		}
	};
	g.databases ??= {
		get wildwillows() {
			return holder.db;
		},
	};
	return import('../../server/achievements');
}

type Req = Record<string, any> & { t: string };
const records = ((achievementsData as any).records ?? achievementsData) as { id: string; req?: Req }[];
const ALL = ['meadow', 'forest', 'wetland', 'desert', 'alpine', 'coastal'];

/** A save with nothing done, as the trigger context sees it. */
function blank(): any {
	return {
		counts: {},
		health: () => 0,
		returned: () => 0,
		disc: () => null,
		totalReturned: 0,
		kindReturned: () => 0,
		tool: () => 0,
		biomeIds: ALL,
		unlockedCount: 1,
		stationsAt: () => 0,
		dogs: 0,
		floraGrown: 0,
		tutorialStep: 0,
		water: () => ({ tiles: 0, lake: 0, river: 0 }),
		biomesAtHealth: () => 0,
		unlockedHealthy: () => false,
	};
}

const COUNTERS: Record<string, string> = {
	collect: 'resourcesCollected',
	craft: 'itemsCrafted',
	plant: 'plantsPlanted',
	terraform: 'terraformActions',
};

/** Saves for a `req`: each one in `met` meets it exactly; each in `short` misses by one step. */
function savesFor(req: Req, guideMax: number): { met: any[]; short: any[] } {
	const at = (k: number, set: (c: any, k: number) => void) => {
		const c = blank();
		set(c, k);
		return c;
	};
	const pair = (set: (c: any, k: number) => void, n = req.n) => ({ met: [at(n, set)], short: [at(n - 1, set)] });
	const seen = (ids: string[]) => at(0, (c) => (c.disc = (id: string) => (ids.includes(id) ? { id } : null)));
	switch (req.t) {
		case 'collect':
		case 'craft':
		case 'plant':
		case 'terraform':
			return pair((c, k) => (c.counts = { [COUNTERS[req.t]]: k }));
		case 'returned':
			return pair((c, k) => (c.returned = (b: string) => (b === req.biome ? k : 0)));
		case 'kindReturned':
			return pair(
				(c, k) => (c.kindReturned = (b: string, kind: string) => (b === req.biome && kind === req.kind ? k : 0)),
			);
		case 'health':
			return pair((c, k) => (c.health = (b: string) => (b === req.biome ? k : 0)));
		case 'lake':
			return pair((c, k) => (c.water = (b: string) => ({ tiles: k, lake: b === req.biome ? k : 0, river: 0 })));
		case 'flora':
			return pair((c, k) => (c.floraGrown = k));
		case 'tools':
			return pair((c, k) => (c.tool = () => k));
		case 'journals':
			return pair(
				(c, k) => (c.tool = (id: string) => (id.includes('guide') || id.includes('journal') ? k : 0)),
				guideMax,
			);
		case 'stations':
			return pair((c, k) => (c.stationsAt = (tier: number) => (tier <= req.tier ? k : 0)));
		case 'unlocked':
			return pair((c, k) => (c.unlockedCount = k));
		case 'dogs':
			return pair((c, k) => (c.dogs = k));
		case 'total':
			return pair((c, k) => (c.totalReturned = k));
		case 'biomesAtHealth':
			return pair((c, k) => (c.biomesAtHealth = (h: number) => (h <= req.h ? k : 0)));
		case 'healthyOpen': {
			const make = (count: number, healthy: boolean) =>
				at(0, (c) => {
					c.unlockedCount = count;
					c.unlockedHealthy = (h: number) => healthy && h <= req.h;
				});
			return { met: [make(req.min, true)], short: [make(req.min - 1, true), make(req.min, false)] };
		}
		case 'animal': {
			const ids: string[] = req.ids;
			if (req.mode === 'any' && ids.length > 1) return { met: ids.map((id) => seen([id])), short: [seen([])] };
			return { met: [seen(ids)], short: ids.map((_, i) => seen(ids.filter((__, j) => j !== i))) };
		}
		case 'animalChain': {
			const all: string[] = req.all;
			const any: string[] = req.any;
			return {
				met: any.map((a) => seen([...all, a])),
				short: [seen(any), ...all.map((_, i) => seen([...all.filter((__, j) => j !== i), ...any]))],
			};
		}
	}
	throw new Error(`no saves for requirement type ${req.t}`);
}

describe('achievement parity', () => {
	it('gives every achievement a trigger, and every trigger an achievement', async () => {
		const { ACHIEVEMENT_TRIGGERS } = await loadAch();
		const inData = records.map((r) => r.id).sort();
		expect(Object.keys(ACHIEVEMENT_TRIGGERS).sort()).toEqual(inData);
		expect(new Set(inData).size).toBe(inData.length);
		for (const r of records) expect(r.req, r.id).toBeTruthy();
	});

	it('awards each achievement exactly when its requirement is met, and not one step before', async () => {
		const { ACHIEVEMENT_TRIGGERS } = await loadAch();
		const { GUIDE_MAX } = await import('../../server/player');
		for (const r of records) {
			const trigger = ACHIEVEMENT_TRIGGERS[r.id];
			const { met, short } = savesFor(r.req!, GUIDE_MAX);
			met.forEach((c, i) => expect(trigger(c), `${r.id} with its requirement met (case ${i + 1})`).toBe(true));
			short.forEach((c, i) => expect(trigger(c), `${r.id} one step short (case ${i + 1})`).toBe(false));
		}
	});
});
