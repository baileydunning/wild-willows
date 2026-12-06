import { describe, it, expect, beforeEach } from 'vitest';
import {
	DOG_BIOMES,
	DOG_BREEDS,
	DOG_POWERS,
	breedsIn,
	dogPower,
	dogPowersOf,
	dogsToAnnounce,
	dogsUnlocked,
	dogsWaiting,
} from '../../src/dogs';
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
				for (const k of ['name', 'bredFor'])
					if (typeof cat.dogs?.breeds?.[b.id]?.[k] !== 'string') missing.push(`${lang} ${b.id}.${k}`);
			for (const p of Object.keys(DOG_POWERS))
				for (const k of ['name', 'blurb'])
					if (typeof cat.dogs?.powers?.[p]?.[k] !== 'string') missing.push(`${lang} ${p}.${k}`);
			expect(JSON.stringify(cat.dogs)).not.toContain('—');
		}
		expect(missing).toEqual([]);
	});
});

describe('when dogs can be adopted', () => {
	const open = (extra: Record<string, any> = {}) => ({
		unlockedBiomes: ['meadow', 'forest', 'wetland'],
		...extra,
	});

	it('opens the meadow pair once the house is built', () => {
		expect(dogsUnlocked(open(), 'meadow')).toBe(false);
		expect(dogsUnlocked(open({ home: { styleLocked: true } }), 'meadow')).toBe(true);
	});

	it('opens a station biome pair at station Tier 2, and never in a locked biome', () => {
		expect(dogsUnlocked(open(), 'forest')).toBe(false);
		expect(dogsUnlocked(open({ stations: { forest: 2 } }), 'forest')).toBe(true);
		expect(dogsUnlocked(open({ stations: { desert: 3 } }), 'desert')).toBe(false); // desert not open
		expect(dogsUnlocked(open(), 'nowhere')).toBe(false);
	});

	it('lists the dogs waiting, and leaves out the ones put off when announcing', () => {
		const save = open({ home: { styleLocked: true }, stations: { forest: 2, wetland: 3 }, dogsLater: ['forest'] });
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
