import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { serverSource } from '../serverSource';
import { DOG_BREEDS } from '../../src/dogs';
import { completionTracks } from '../../src/completion';

// Every counter the server keeps has a name on the dashboard. An unlabeled
// counter still draws, under its raw key, so nothing breaks; this is about the
// day a new system ships and its numbers turn up as camelCase in the action
// charts. Tallies that ride on another counter (META_COUNTERS in
// server/metrics.ts) are recorded but not actions, and are exempt.

const root = process.cwd();
const DASH = readFileSync(resolve(root, 'public/dashboard.html'), 'utf8');
const SERVER = serverSource();

const block = (start: string, end = '};') => {
	const from = DASH.indexOf(start);
	expect(from, `${start} should be in the dashboard`).toBeGreaterThan(-1);
	return DASH.slice(from, DASH.indexOf(end, from));
};

describe('dashboard coverage of the action counters', () => {
	const labels = block('const ACTION_LABELS = {');
	const meta = /const META_COUNTERS = new Set\(\[([^\]]*)\]\)/.exec(SERVER)?.[1] || '';

	it('labels every counter the server bumps, apart from tallies', () => {
		const bumped = new Set<string>();
		for (const m of SERVER.matchAll(/bumpMetrics\([^,]+,\s*\{([^}]*)\}/g))
			for (const k of m[1].matchAll(/(?:^|[\s{,])([a-zA-Z]+):\s/g)) bumped.add(k[1]);
		expect(bumped.size).toBeGreaterThan(10);
		const missing = [...bumped].filter((k) => !labels.includes(`${k}:`) && !meta.includes(`'${k}'`));
		expect(missing, `counters with no dashboard label: ${missing.join(', ')}`).toEqual([]);
	});

	it('names the five new systems, and keeps the per-breed tally out of the action charts', () => {
		for (const k of ['stationUpgrades', 'dogsAdopted', 'specimensFound', 'floraGrown', 'lessonsCompleted'])
			expect(labels).toContain(`${k}:`);
		expect(block('const HIDDEN_COUNTER_PREFIXES', ';')).toContain(`'dog:'`);
	});

	it('draws every breed in the Dogs chosen card, in its own biome pair', () => {
		const pairs = block('const DOG_PAIRS = [', '];');
		for (const b of DOG_BREEDS) expect(pairs, b.id).toContain(`'${b.id}'`);
		const biomes = [...pairs.matchAll(/\['([A-Z][a-z]+)', \[/g)].map((m) => m[1]);
		expect(biomes).toHaveLength(6);
	});
});

describe('the per-caretaker Perfection card', () => {
	it('files every completion track under the group the game uses', () => {
		const data: any = {
			biomes: [{ id: 'meadow', explorable: true }],
			animals: [1],
			recipes: [{ output: { itemId: 'x' } }],
			habitatObjects: [{ id: 'p', plantable: true }],
			tools: [{ id: 'basket', tiers: [1] }],
			achievements: [{ id: 'a' }],
		};
		const groups = block('const COMPLETION_TRACK_GROUPS = {');
		for (const t of completionTracks(data, { player: {} }))
			expect(groups, `${t.id} should be in ${t.group}`).toContain(`${t.id}: '${t.group}'`);
	});

	it('dates only milestones that are real achievements', () => {
		const ids = new Set(
			(JSON.parse(readFileSync(resolve(root, 'data/achievements.json'), 'utf8')).records as { id: string }[]).map(
				(a) => a.id,
			),
		);
		const listed = [...block('const PERFECTION_MILESTONES = [', '];').matchAll(/\['([a-z-]+)', '/g)].map((m) => m[1]);
		expect(listed.length).toBeGreaterThan(5);
		for (const id of listed) expect(ids.has(id), id).toBe(true);
	});
});
