/**
 * Dogs: twelve real breeds, two per biome. Shared by the server, which records an
 * adoption (AdoptDog), and the client, which offers the choice and draws the dog.
 *
 * The rules, from ARCHITECTURE.md:
 *
 * - One dog per biome, chosen once. The pair is where the choice lives; the
 *   journal still teaches both breeds.
 * - A dog's power is derived from owning it, and powers stack. Nothing about a
 *   power is stored, so retuning one needs no migration.
 * - Dogs never chase or approach wildlife. No power sends a dog after an animal.
 * - A dog's name is the player's own free text and never leaves the device: the
 *   server stores the breed, the client keeps the name (src/dogNames.ts).
 *
 * Each power follows something its breed was really bred to do. The numbers are
 * read by the systems they change (gathering, harvests, the basket, walking) in
 * the update that switches them on; until then a power is a promise on the
 * adoption card.
 */

import { stationTier } from './stations';

export const DOG_BIOMES = ['meadow', 'forest', 'wetland', 'desert', 'alpine', 'coastal'] as const;
export type DogBiome = (typeof DOG_BIOMES)[number];

export type DogPowerId =
	| 'steadyGuardian'
	| 'workDrive'
	| 'roundUp'
	| 'keenNose'
	| 'waterWork'
	| 'retrieve'
	| 'hardWorker'
	| 'coachDog'
	| 'sledTeam'
	| 'stormSteady'
	| 'netHauler'
	| 'tolling';

export interface DogPowerDef {
	id: DogPowerId;
	/** The power's size, read by the system it changes. Its meaning is per power:
	 *  a fraction for speeds and capacity, a count for extra items. */
	amount: number;
	/** For powers that apply to some resources only. */
	resources?: string[];
	/** For the extra-item powers: the chance of the extra, per gather or harvest. */
	chance?: number;
	/** Animals that may come home on one change, beyond the usual one. */
	extraReturns?: number;
	/** For Keen Nose: how far out ready gathering spots are marked, in tiles. */
	reach?: number;
	/** For Round-Up: the wait after each pickup before the next, in ms. */
	everyMs?: number;
}

export const DOG_POWERS: Record<DogPowerId, DogPowerDef> = {
	/** A guardian keeping watch, so animals feel safe sooner: when one comes
	 *  home, one more that is ready comes home with it; and no returned animal's
	 *  comfort falls below `amount` (Settled starts at 50), however its habitat
	 *  changes. */
	steadyGuardian: { id: 'steadyGuardian', amount: 50, extraReturns: 1 },
	/** Gathering spots come back this much sooner after you use them. */
	workDrive: { id: 'workDrive', amount: 0.15 },
	/** Now and then as you walk, a ready gathering spot right beside your path is
	 *  collected for you, within the basket's room. `amount` is the reach, in
	 *  tiles; `everyMs` is the wait after each pickup, so it helps without doing
	 *  the gathering for you. */
	roundUp: { id: 'roundUp', amount: 1, everyMs: 20_000 },
	/** A nose for what is there: sometimes one extra from any gathering spot, and
	 *  ready spots are marked out to `reach` tiles so none get walked past. */
	keenNose: { id: 'keenNose', amount: 1, chance: 1 / 4, reach: 10 },
	/** Sometimes one extra from gathering at the water's edge. */
	waterWork: {
		id: 'waterWork',
		amount: 1,
		chance: 1 / 3,
		resources: ['reeds', 'mud', 'clay', 'clean-water', 'water'],
	},
	/** Sometimes one extra when harvesting a grown plant. */
	retrieve: { id: 'retrieve', amount: 1, chance: 1 / 3 },
	/** The basket holds this much more. */
	hardWorker: { id: 'hardWorker', amount: 0.1 },
	/** You walk this much faster everywhere. */
	coachDog: { id: 'coachDog', amount: 0.08 },
	/** Stone, clay and sand ride light in the basket: they weigh what a seed
	 *  weighs. The same thing a house's Packed Well does, for three materials. */
	sledTeam: { id: 'sledTeam', amount: 1, resources: ['stones', 'clay', 'sand'] },
	/** Weather collectors (rain basin, fog net, lightning rod, cistern, wrack rack)
	 *  refill this much sooner. */
	stormSteady: { id: 'stormSteady', amount: 0.2 },
	/** Sometimes one extra from gathering along the shore. */
	netHauler: {
		id: 'netHauler',
		amount: 1,
		chance: 1 / 3,
		resources: ['kelp', 'shells', 'driftwood', 'sea-glass'],
	},
	/** This many more animals settle around you when you sit still. */
	tolling: { id: 'tolling', amount: 1 },
};

export interface DogBreedDef {
	id: string;
	biome: DogBiome;
	power: DogPowerId;
	/** Size class, for the sprite and how fast it trots. */
	size: 'medium' | 'large' | 'giant';
	/** Coat colors for the procedural sprite: base, then markings. */
	coat: [string, string];
}

/** The breeds, in each biome's pair order. The list is fixed: no substitutions. */
export const DOG_BREEDS: DogBreedDef[] = [
	{ id: 'great-pyrenees', biome: 'meadow', power: 'steadyGuardian', size: 'giant', coat: ['#f3efe4', '#ddd3bd'] },
	{ id: 'border-collie', biome: 'meadow', power: 'workDrive', size: 'medium', coat: ['#1f1d1c', '#f4f1ea'] },
	{ id: 'australian-shepherd', biome: 'forest', power: 'roundUp', size: 'medium', coat: ['#8a8f99', '#2a2522'] },
	{ id: 'german-shepherd', biome: 'forest', power: 'keenNose', size: 'large', coat: ['#b07a3e', '#231d18'] },
	{ id: 'portuguese-water-dog', biome: 'wetland', power: 'waterWork', size: 'medium', coat: ['#232120', '#f1ede4'] },
	{ id: 'chesapeake-bay-retriever', biome: 'wetland', power: 'retrieve', size: 'large', coat: ['#7a5a3a', '#5e4630'] },
	{ id: 'australian-cattle-dog', biome: 'desert', power: 'hardWorker', size: 'medium', coat: ['#6d7a8c', '#b5652f'] },
	{ id: 'dalmatian', biome: 'desert', power: 'coachDog', size: 'large', coat: ['#f7f5f0', '#1c1a19'] },
	{ id: 'siberian-husky', biome: 'alpine', power: 'sledTeam', size: 'medium', coat: ['#6f747c', '#f4f3f0'] },
	{ id: 'saint-bernard', biome: 'alpine', power: 'stormSteady', size: 'giant', coat: ['#a65a2a', '#f5efe4'] },
	{ id: 'newfoundland', biome: 'coastal', power: 'netHauler', size: 'giant', coat: ['#1d1b1a', '#2c2927'] },
	{
		id: 'nova-scotia-duck-tolling-retriever',
		biome: 'coastal',
		power: 'tolling',
		size: 'medium',
		coat: ['#c4682d', '#f3ede2'],
	},
];

/** A page a breed's journal entry was checked against. */
export interface DogSource {
	name: string;
	url: string;
}

const AKC = (title: string, path: string): DogSource => ({
	name: `American Kennel Club, ${title}`,
	url: `https://www.akc.org/${path}`,
});
const HILLS = (title: string, path: string): DogSource => ({
	name: `Hill's Pet Nutrition, ${title} breed guide`,
	url: `https://www.hillspet.com/dog-breeds/${path}`,
});
const VCA = (title: string, path: string): DogSource => ({
	name: `VCA Animal Hospitals, ${title}`,
	url: `https://vcahospitals.com/know-your-pet/${path}`,
});
const BRITANNICA = (title: string, path: string): DogSource => ({
	name: `Encyclopaedia Britannica, ${title}`,
	url: `https://www.britannica.com/animal/${path}`,
});

/**
 * The sources for each breed's journal page (origin, original work, size, the
 * fact, and its group, life span, coat, history, temperament and care): the
 * American Kennel Club's breed pages and histories, Britannica, the breed guides
 * of Hill's and VCA Animal Hospitals, a breed club, a park service or a state
 * archive. Every page was
 * read while the entry was written; tests/unit/dogs.test.ts checks each breed
 * has at least one.
 */
export const DOG_SOURCES: Record<string, DogSource[]> = {
	'great-pyrenees': [
		HILLS('Great Pyrenees', 'great-pyrenees'),
		BRITANNICA('Great Pyrenees', 'Great-Pyrenees'),
		AKC('Great Pyrenees', 'dog-breeds/great-pyrenees/'),
		AKC('Great Pyrenees history', 'expert-advice/dog-breeds/great-pyrenees-history/'),
	],
	'border-collie': [
		VCA('Border Collie', 'border-collie'),
		AKC('Border Collie', 'dog-breeds/border-collie/'),
		AKC('Border Collie history', 'expert-advice/dog-breeds/border-collie-history/'),
	],
	'australian-shepherd': [
		VCA('Australian Shepherd', 'australian-shepherd'),
		BRITANNICA('Australian Shepherd', 'Australian-shepherd'),
		BRITANNICA('Herding dog', 'herding-dog'),
	],
	'german-shepherd': [
		BRITANNICA('German Shepherd', 'German-shepherd'),
		AKC('Herding Group', 'dog-breeds/herding/'),
		HILLS('German Shepherd', 'german-shepherd'),
	],
	'portuguese-water-dog': [
		VCA('Portuguese Water Dog', 'portuguese-water-dog'),
		AKC('Portuguese Water Dog', 'dog-breeds/portuguese-water-dog/'),
		AKC('Portuguese Water Dog history', 'expert-advice/dog-breeds/portuguese-water-dog-history/'),
	],
	'chesapeake-bay-retriever': [
		HILLS('Chesapeake Bay Retriever', 'chesapeake-bay-retriever'),
		AKC('Chesapeake Bay Retriever history', 'expert-advice/dog-breeds/chesapeake-bay-retriever-history/'),
		{
			name: 'Maryland State Archives, Maryland State Dog',
			url: 'https://msa.maryland.gov/msa/mdmanual/01glance/html/symbols/dog.html',
		},
	],
	'australian-cattle-dog': [
		VCA('Australian Cattle Dog', 'australian-cattle-dog'),
		BRITANNICA('Australian Cattle Dog', 'Australian-cattle-dog'),
		{
			name: 'Encyclopaedia Britannica, What dog breed is closest to a dingo?',
			url: 'https://www.britannica.com/science/What-Dog-Breed-Is-Closest-to-a-Dingo',
		},
	],
	dalmatian: [
		HILLS('Dalmatian', 'dalmatian'),
		AKC('Dalmatian', 'dog-breeds/dalmatian/'),
		AKC('Dalmatian history', 'expert-advice/dog-breeds/dalmatian-history/'),
		AKC('Dalmatian facts', 'expert-advice/lifestyle/fun-facts-dalmation/'),
	],
	'siberian-husky': [
		HILLS('Siberian Husky', 'siberian-husky'),
		AKC('Siberian Husky', 'dog-breeds/siberian-husky/'),
		{ name: 'National Park Service, Togo', url: 'https://www.nps.gov/people/togo.htm' },
		{
			name: "National Park Service, Alaska's history",
			url: 'https://www.nps.gov/anch/learn/historyculture/alaska-s-history.htm',
		},
		{ name: 'Siberian Husky Club of America, AKC standard', url: 'https://www.shca.org/siberian-husky-standard' },
	],
	'saint-bernard': [
		HILLS('Saint Bernard', 'saint-bernard'),
		AKC('Saint Bernard', 'dog-breeds/st-bernard/'),
		AKC('Saint Bernard history', 'expert-advice/dog-breeds/saint-bernard-history-rescue-dogs-swiss/'),
	],
	newfoundland: [
		VCA('Newfoundland', 'newfoundland'),
		AKC('Newfoundland history', 'expert-advice/dog-breeds/newfoundland-history/'),
		AKC('Newfoundland facts', 'expert-advice/lifestyle/facts-newfoundland/'),
	],
	'nova-scotia-duck-tolling-retriever': [
		VCA('Nova Scotia Duck Tolling Retriever', 'nova-scotia-duck-tolling-retriever'),
		AKC(
			'Nova Scotia Duck Tolling Retriever facts',
			'expert-advice/lifestyle/fun-facts-nova-scotia-duck-tolling-retriever/',
		),
		BRITANNICA('Nova Scotia Duck Tolling Retriever', 'Nova-Scotia-Duck-Tolling-Retriever'),
		{
			name: 'The Canadian Encyclopedia, Nova Scotia Duck Tolling Retriever',
			url: 'https://thecanadianencyclopedia.ca/en/article/nova-duck-tolling-retriever',
		},
	],
};

const BY_ID = new Map(DOG_BREEDS.map((b) => [b.id, b]));

export function breedById(id: string): DogBreedDef | undefined {
	return BY_ID.get(id);
}

export function breedsIn(biome: string): DogBreedDef[] {
	return DOG_BREEDS.filter((b) => b.biome === biome);
}

export function isDogBiome(b: unknown): b is DogBiome {
	return typeof b === 'string' && (DOG_BIOMES as readonly string[]).includes(b);
}

/** A dog the save has adopted. The name is not here: it stays on the device. */
export interface OwnedDog {
	breed: string;
	adoptedAt: number;
}

export interface DogSave {
	unlockedBiomes?: string[];
	stations?: Partial<Record<string, number>>;
	home?: { styleLocked?: boolean } | null;
	dogs?: Partial<Record<string, OwnedDog>>;
	/** Biomes whose adoption the player put off ("choose later"). */
	dogsLater?: string[];
}

/**
 * The station tier at which each biome's pair of dogs can be met: the first
 * upgrade (Tier 2) in the meadow, the forest and the wetland, and the second
 * (Tier 3, the top) in the desert, the mountains and on the coast, so the later
 * dogs come with the later work.
 */
export const DOG_UNLOCK_TIER: Record<DogBiome, number> = {
	meadow: 2,
	forest: 2,
	wetland: 2,
	desert: 3,
	alpine: 3,
	coastal: 3,
};

/** Whether this biome's dogs can be adopted yet: its station is at DOG_UNLOCK_TIER. */
export function dogsUnlocked(save: DogSave | null | undefined, biome: string): boolean {
	if (!save || !isDogBiome(biome)) return false;
	return stationTier(save, biome) >= DOG_UNLOCK_TIER[biome];
}

/** The biomes with a dog ready to adopt and not adopted yet, in DOG_BIOMES order. */
export function dogsWaiting(save: DogSave | null | undefined): DogBiome[] {
	return DOG_BIOMES.filter((b) => dogsUnlocked(save, b) && !save?.dogs?.[b]);
}

/** The waiting biomes the player has not put off: the ones to announce. */
export function dogsToAnnounce(save: DogSave | null | undefined): DogBiome[] {
	const later = new Set(save?.dogsLater || []);
	return dogsWaiting(save).filter((b) => !later.has(b));
}

/** Every power this save's dogs give. Derived, never stored. */
export function dogPowersOf(save: DogSave | null | undefined): Set<DogPowerId> {
	const out = new Set<DogPowerId>();
	for (const owned of Object.values(save?.dogs || {})) {
		const breed = owned && breedById(owned.breed);
		if (breed) out.add(breed.power);
	}
	return out;
}

/** The power's amount if this save has it, else 0: the form the systems read. */
export function dogPower(save: DogSave | null | undefined, id: DogPowerId): number {
	return dogPowersOf(save).has(id) ? DOG_POWERS[id].amount : 0;
}

// ─── what each system asks ───
// One small question per system, so the server and the client read every power
// the same way. Each is a no-op for a save without the dog.

/** Seconds before a gathering spot is ready again (Work Drive). */
export function nodeRegenSecondsFor(save: DogSave | null | undefined, base: number): number {
	return base * (1 - dogPower(save, 'workDrive'));
}

/** Basket capacity with Hard Worker. Rounded down, so it is always a whole number. */
export function capacityWithDogs(save: DogSave | null | undefined, base: number): number {
	return Math.floor(base * (1 + dogPower(save, 'hardWorker')));
}

/** True if Sled Team makes this resource ride light. */
export function ridesLight(save: DogSave | null | undefined, resourceId: string): boolean {
	return dogPower(save, 'sledTeam') > 0 && !!DOG_POWERS.sledTeam.resources?.includes(resourceId);
}

/** How many animals may come home on one change to the land: one, or two with
 *  a guardian keeping watch (Steady Guardian). Only animals whose needs are
 *  already met ever come; this only stops them waiting in line. */
export function returnsPerChange(save: DogSave | null | undefined): number {
	return 1 + (dogPower(save, 'steadyGuardian') > 0 ? DOG_POWERS.steadyGuardian.extraReturns || 0 : 0);
}

/** The lowest a returned animal's comfort can fall (Steady Guardian), or 0. */
export function comfortFloor(save: DogSave | null | undefined): number {
	return dogPower(save, 'steadyGuardian');
}

/** How much of a collector's usual refill time it takes (Storm Steady): 1 for
 *  anything that is not a weather collector. */
export function regrowScaleFor(
	save: DogSave | null | undefined,
	def: { harvestWeather?: string[] } | undefined,
): number {
	return def?.harvestWeather?.length ? 1 - dogPower(save, 'stormSteady') : 1;
}

/** Walking speed multiplier (Coach Dog). */
export function walkScale(save: DogSave | null | undefined): number {
	return 1 + dogPower(save, 'coachDog');
}

/**
 * The extra a gather earns from Water Work or Net Hauler: 1 on a lucky roll for
 * a resource the dog works with, else 0. `roll` is a number in [0, 1), passed in
 * so the server rolls and tests can choose.
 */
export function gatherExtra(save: DogSave | null | undefined, resourceId: string, roll: number): number {
	for (const id of ['waterWork', 'netHauler'] as const) {
		const p = DOG_POWERS[id];
		if (dogPower(save, id) && p.resources?.includes(resourceId) && roll < (p.chance ?? 1)) return p.amount;
	}
	// Keen Nose works on every gathering spot, at a smaller chance. One extra at
	// most: with two of these dogs, a lucky roll still finds one more, not two.
	const nose = DOG_POWERS.keenNose;
	if (dogPower(save, 'keenNose') && roll < (nose.chance ?? 0)) return nose.amount;
	return 0;
}

/** The extra a harvest earns from Retrieve: 1 on a lucky roll for a grown plant. */
export function harvestExtra(save: DogSave | null | undefined, plantable: boolean, roll: number): number {
	const p = DOG_POWERS.retrieve;
	return plantable && dogPower(save, 'retrieve') && roll < (p.chance ?? 1) ? p.amount : 0;
}
