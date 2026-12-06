import { describe, it, expect, beforeEach } from 'vitest';
import {
	DOG_BIOMES,
	DOG_BREEDS,
	DOG_POWERS,
	DOG_SOURCES,
	breedsIn,
	dogPower,
	dogPowersOf,
	dogsToAnnounce,
	dogsUnlocked,
	dogsWaiting,
	capacityWithDogs,
	comfortFloor,
	returnsPerChange,
	gatherExtra,
	harvestExtra,
	nodeRegenSecondsFor,
	regrowScaleFor,
	ridesLight,
	walkScale,
} from '../../src/dogs';
import { APPROACH_MAX, approachMaxFor, roundUpPick } from '../../src/game/worldRules';
import { hearthAbilitiesOf } from '../../src/homeAbilities';
import { harvestReadyAt } from '../../src/types';
import { DOG_NAME_MAX, cleanDogName, getDogName, setDogName } from '../../src/dogNames';
import resources from '../../data/resources.json';
import en from '../../src/i18n/en/panels.json';
import es from '../../src/i18n/es/panels.json';

// The dogs (src/dogs.ts): twelve real breeds, two per biome, each with a power
// drawn from what it was bred to do. Owning a dog is what grants its power, and
// powers stack.

describe('the breeds', () => {
	it('are exactly the twelve agreed breeds, two per biome, in pair order', () => {
		expect(DOG_BREEDS.map((b) => `${b.biome}:${b.id}`)).toEqual([
			'meadow:great-pyrenees',
			'meadow:border-collie',
			'forest:australian-shepherd',
			'forest:german-shepherd',
			'wetland:portuguese-water-dog',
			'wetland:chesapeake-bay-retriever',
			'desert:australian-cattle-dog',
			'desert:dalmatian',
			'alpine:siberian-husky',
			'alpine:saint-bernard',
			'coastal:newfoundland',
			'coastal:nova-scotia-duck-tolling-retriever',
		]);
		for (const b of DOG_BIOMES) expect(breedsIn(b), b).toHaveLength(2);
	});

	it('gives every breed a power of its own', () => {
		const powers = DOG_BREEDS.map((b) => b.power);
		expect(new Set(powers).size).toBe(12);
		expect(Object.keys(DOG_POWERS).sort()).toEqual([...powers].sort());
	});

	it('only names resources that exist', () => {
		const ids = new Set((resources as any).records.map((r: any) => r.id));
		const missing = Object.values(DOG_POWERS)
			.flatMap((p) => p.resources || [])
			.filter((r) => !ids.has(r));
		expect(missing).toEqual([]);
	});

	it('has every name, story and power in English and Spanish, with no em dashes', () => {
		const missing: string[] = [];
		for (const [lang, cat] of Object.entries({ en, es }) as [string, any][]) {
			for (const b of DOG_BREEDS)
				for (const k of [
					'name',
					'bredFor',
					'origin',
					'size',
					'fact',
					'group',
					'lifespan',
					'coat',
					'history',
					'temperament',
					'care',
				])
					if (typeof cat.dogs?.breeds?.[b.id]?.[k] !== 'string') missing.push(`${lang} ${b.id}.${k}`);
			for (const p of Object.keys(DOG_POWERS))
				for (const k of ['name', 'blurb'])
					if (typeof cat.dogs?.powers?.[p]?.[k] !== 'string') missing.push(`${lang} ${p}.${k}`);
			expect(JSON.stringify(cat.dogs)).not.toContain('—');
			expect(JSON.stringify(cat.journalDogs)).not.toContain('—');
		}
		expect(missing).toEqual([]);
	});

	it('lists where every breed entry was checked, as real https links', () => {
		for (const b of DOG_BREEDS) {
			const sources = DOG_SOURCES[b.id] || [];
			expect(sources.length, b.id).toBeGreaterThan(0);
			for (const s of sources) {
				expect(s.name, b.id).toBeTruthy();
				expect(new URL(s.url).protocol, s.url).toBe('https:');
			}
		}
		expect(Object.keys(DOG_SOURCES).sort()).toEqual(DOG_BREEDS.map((b) => b.id).sort());
	});
});

describe('when dogs can be adopted', () => {
	const open = (extra: Record<string, any> = {}) => ({
		unlockedBiomes: ['meadow', 'forest', 'wetland'],
		...extra,
	});

	it("opens the meadow pair with the Meadow Ecology Center's first upgrade, not the house", () => {
		expect(dogsUnlocked(open({ home: { styleLocked: true } }), 'meadow')).toBe(false);
		expect(dogsUnlocked(open({ stations: { meadow: 2 } }), 'meadow')).toBe(true);
	});

	it('opens the meadow, forest and wetland pairs at Tier 2, the rest at Tier 3, and never in a locked biome', () => {
		const all = { unlockedBiomes: ['meadow', 'forest', 'wetland', 'desert', 'alpine', 'coastal'] };
		for (const b of ['meadow', 'forest', 'wetland']) {
			expect(dogsUnlocked({ ...all, stations: { [b]: 1 } }, b), b).toBe(false);
			expect(dogsUnlocked({ ...all, stations: { [b]: 2 } }, b), b).toBe(true);
		}
		for (const b of ['desert', 'alpine', 'coastal']) {
			expect(dogsUnlocked({ ...all, stations: { [b]: 2 } }, b), b).toBe(false);
			expect(dogsUnlocked({ ...all, stations: { [b]: 3 } }, b), b).toBe(true);
		}
		expect(dogsUnlocked(open({ stations: { desert: 3 } }), 'desert')).toBe(false); // desert not open
		expect(dogsUnlocked(open(), 'nowhere')).toBe(false);
	});

	it('lists the dogs waiting, and leaves out the ones put off when announcing', () => {
		const save = open({ stations: { meadow: 2, forest: 2, wetland: 3 }, dogsLater: ['forest'] });
		expect(dogsWaiting(save)).toEqual(['meadow', 'forest', 'wetland']);
		expect(dogsToAnnounce(save)).toEqual(['meadow', 'wetland']);
		const adopted = { ...save, dogs: { meadow: { breed: 'border-collie', adoptedAt: 1 } } };
		expect(dogsWaiting(adopted)).toEqual(['forest', 'wetland']);
	});
});

describe('powers', () => {
	it('come from the dogs owned, and stack', () => {
		const save = {
			dogs: {
				forest: { breed: 'australian-shepherd', adoptedAt: 1 },
				desert: { breed: 'dalmatian', adoptedAt: 2 },
				alpine: { breed: 'not-a-breed', adoptedAt: 3 },
			},
		};
		expect([...dogPowersOf(save)].sort()).toEqual(['coachDog', 'roundUp']);
		expect(dogPower(save, 'coachDog')).toBe(DOG_POWERS.coachDog.amount);
		expect(dogPower(save, 'hardWorker')).toBe(0);
		expect(dogPowersOf(null).size).toBe(0);
	});
});

describe('dog names stay on the device', () => {
	beforeEach(() => localStorage.clear());

	it('tidies a typed name', () => {
		expect(cleanDogName('  Willow   the   brave ')).toBe('Willow the brave');
		expect(Array.from(cleanDogName('x'.repeat(50)))).toHaveLength(DOG_NAME_MAX);
	});

	it('remembers a name per save and biome, and clears it when emptied', () => {
		expect(setDogName('p1', 'meadow', ' Willow ')).toBe('Willow');
		expect(getDogName('p1', 'meadow')).toBe('Willow');
		expect(getDogName('p2', 'meadow')).toBeNull();
		expect(localStorage.getItem('wild-willows:dog-name:p1:meadow')).toBe('Willow');
		setDogName('p1', 'meadow', '   ');
		expect(getDogName('p1', 'meadow')).toBeNull();
	});
});

describe('what each power changes', () => {
	const owns = (biome: string, breed: string) => ({ dogs: { [biome]: { breed, adoptedAt: 1 } } });
	const none = { dogs: {} };

	it('changes nothing for a save without the dog', () => {
		expect(nodeRegenSecondsFor(none, 60)).toBe(60);
		expect(capacityWithDogs(none, 200)).toBe(200);
		expect(ridesLight(none, 'stones')).toBe(false);
		expect(comfortFloor(none)).toBe(0);
		expect(returnsPerChange(none)).toBe(1);
		expect(regrowScaleFor(none, { harvestWeather: ['rain'] })).toBe(1);
		expect(walkScale(none)).toBe(1);
		expect(gatherExtra(none, 'reeds', 0)).toBe(0);
		expect(harvestExtra(none, true, 0)).toBe(0);
		expect(approachMaxFor({})).toBe(approachMaxFor({ tolling: 0 }));
	});

	it('changes only its own system, a little, for a save with the dog', () => {
		expect(nodeRegenSecondsFor(owns('meadow', 'border-collie'), 60)).toBeCloseTo(51);
		expect(capacityWithDogs(owns('desert', 'australian-cattle-dog'), 200)).toBe(220);
		expect(ridesLight(owns('alpine', 'siberian-husky'), 'clay')).toBe(true);
		expect(ridesLight(owns('alpine', 'siberian-husky'), 'mud')).toBe(false);
		expect(comfortFloor(owns('meadow', 'great-pyrenees'))).toBe(50);
		expect(returnsPerChange(owns('meadow', 'great-pyrenees'))).toBe(2);
		const storm = owns('alpine', 'saint-bernard');
		expect(regrowScaleFor(storm, { harvestWeather: ['snow'] })).toBeCloseTo(0.8);
		expect(regrowScaleFor(storm, {})).toBe(1); // not a weather collector
		expect(walkScale(owns('desert', 'dalmatian'))).toBeCloseTo(1.08);
		expect(approachMaxFor({ tolling: 1 })).toBe(approachMaxFor({}) + 1);
	});

	it('gives Tolling from owning the dog alone, before any house is built', () => {
		const tolling = owns('coastal', 'nova-scotia-duck-tolling-retriever');
		// still in the tent: no house style chosen, so none of the house's abilities
		expect(hearthAbilitiesOf({ ...tolling, home: null }, null)).toEqual({ tolling: 1 });
		expect(hearthAbilitiesOf({ ...tolling, home: { styleLocked: false } }, {})).toEqual({ tolling: 1 });
		expect(approachMaxFor(hearthAbilitiesOf({ ...tolling, home: null }, null))).toBe(APPROACH_MAX + 1);
		// and without the dog, nothing extra
		expect(hearthAbilitiesOf({ dogs: {}, home: null }, null)).toEqual({});
		expect(approachMaxFor(hearthAbilitiesOf({ dogs: {}, home: null }, null))).toBe(APPROACH_MAX);
	});

	it('gives the extra-item powers on a lucky roll, for their own materials only', () => {
		const water = owns('wetland', 'portuguese-water-dog');
		expect(gatherExtra(water, 'reeds', 0.2)).toBe(1);
		const nose = owns('forest', 'german-shepherd');
		expect(gatherExtra(nose, 'seeds', 0.2)).toBe(1); // any gathering spot
		expect(gatherExtra(nose, 'stones', 0.3)).toBe(0);
		expect(gatherExtra(water, 'reeds', 0.5)).toBe(0);
		expect(gatherExtra(water, 'kelp', 0.2)).toBe(0);
		expect(gatherExtra(owns('coastal', 'newfoundland'), 'kelp', 0.2)).toBe(1);
		const retriever = owns('wetland', 'chesapeake-bay-retriever');
		expect(harvestExtra(retriever, true, 0.2)).toBe(1);
		expect(harvestExtra(retriever, false, 0.2)).toBe(0); // a collector, not a plant
	});

	it('Storm Steady shortens a collector refill on the client the same way', () => {
		const def: any = { yield: { regrowSeconds: 100 }, harvestWeather: ['rain'] };
		expect(harvestReadyAt(def, { lastHarvestAt: 1000 }, 0.8)).toBe(1000 + 80_000);
		expect(harvestReadyAt(def, { lastHarvestAt: 1000 })).toBe(1000 + 100_000);
	});

	it('stays modest: no power more than a fifth, no extra more than a one-in-three chance', () => {
		const chancy = Object.values(DOG_POWERS).filter((p) => p.chance !== undefined);
		expect(chancy.map((p) => p.id).sort()).toEqual(['keenNose', 'netHauler', 'retrieve', 'waterWork']);
		expect(chancy.every((p) => (p.chance ?? 0) <= 1 / 3 + 1e-9 && p.amount === 1)).toBe(true);
		for (const id of ['workDrive', 'hardWorker', 'coachDog', 'stormSteady'] as const)
			expect(DOG_POWERS[id].amount, id).toBeLessThanOrEqual(0.2);
		expect(DOG_POWERS.steadyGuardian.amount).toBeLessThanOrEqual(50); // a floor at Settled, never a lift to Thriving
		expect(DOG_POWERS.tolling.amount).toBeLessThanOrEqual(1);
		expect(DOG_POWERS.roundUp.amount).toBeLessThanOrEqual(1);
		expect(DOG_POWERS.roundUp.everyMs).toBeGreaterThanOrEqual(15_000); // one spot now and then, not everything you pass
		expect(DOG_POWERS.keenNose.chance).toBeLessThanOrEqual(1 / 4); // on everything, so smaller than the shore and water ones
	});
});

describe('Round-Up', () => {
	const nodes = [
		{ id: 'far', tx: 10, ty: 10, resourceId: 'seeds' },
		{ id: 'dip-3-4', tx: 3, ty: 4, resourceId: 'water' },
		{ id: 'side', tx: 4, ty: 5, resourceId: 'stones' },
		{ id: 'beside', tx: 3, ty: 5, resourceId: 'seeds' },
	];
	const opts = (over: Partial<Parameters<typeof roundUpPick>[2]> = {}) => ({
		reach: 1,
		ready: () => true,
		askedAt: new Map<string, number>(),
		now: 10_000,
		room: 10,
		weight: (id: string) => (id === 'stones' ? 2 : 1),
		...over,
	});

	it('picks a ready spot right beside you, never dug water, never far away', () => {
		expect(roundUpPick(nodes, { tx: 3, ty: 4 }, opts())?.id).toBe('side');
		expect(roundUpPick(nodes, { tx: 20, ty: 20 }, opts())).toBeNull();
	});

	it('skips a spot it just asked for, one still regrowing, or one the basket has no room for', () => {
		expect(roundUpPick(nodes, { tx: 3, ty: 4 }, opts({ askedAt: new Map([['side', 9000]]) }))?.id).toBe('beside');
		expect(roundUpPick(nodes, { tx: 3, ty: 4 }, opts({ ready: (n) => n.id !== 'side' }))?.id).toBe('beside');
		expect(roundUpPick(nodes, { tx: 3, ty: 4 }, opts({ room: 1 }))?.id).toBe('beside'); // stones weigh 2
		expect(roundUpPick(nodes, { tx: 3, ty: 4 }, opts({ room: 0 }))).toBeNull();
	});
});
