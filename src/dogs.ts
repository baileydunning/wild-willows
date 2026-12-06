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
}

export const DOG_POWERS: Record<DogPowerId, DogPowerDef> = {
	/** Returned animals grow comfortable faster (Discovery comfort), by this fraction. */
	steadyGuardian: { id: 'steadyGuardian', amount: 0.25 },
	/** Gathering spots come back this much sooner after you use them. */
	workDrive: { id: 'workDrive', amount: 0.25 },
	/** As you walk, ready gathering spots right beside your path are collected for
	 *  you, within the basket's room. `amount` is the reach, in tiles. */
	roundUp: { id: 'roundUp', amount: 1 },
	/** Ready gathering spots and unsketched specimens in your area are marked, out
	 *  to this many tiles. */
	keenNose: { id: 'keenNose', amount: 12 },
	/** One extra from gathering at the water's edge. */
	waterWork: { id: 'waterWork', amount: 1, resources: ['reeds', 'mud', 'clay', 'clean-water', 'water'] },
	/** One extra when harvesting a grown plant. */
	retrieve: { id: 'retrieve', amount: 1 },
	/** The basket holds this much more. */
	hardWorker: { id: 'hardWorker', amount: 0.15 },
	/** You walk this much faster everywhere. */
	coachDog: { id: 'coachDog', amount: 0.1 },
	/** Stone, clay and sand weigh this much less in the basket. */
	sledTeam: { id: 'sledTeam', amount: 0.5, resources: ['stones', 'clay', 'sand'] },
	/** Weather collectors (rain basin, fog net, lightning rod, cistern, wrack rack)
	 *  refill this much sooner. */
	stormSteady: { id: 'stormSteady', amount: 0.3 },
	/** One extra from gathering along the shore. */
	netHauler: { id: 'netHauler', amount: 1, resources: ['kelp', 'shells', 'driftwood', 'sea-glass'] },
	/** This many more animals settle around you when you sit still. */
	tolling: { id: 'tolling', amount: 2 },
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

/** The station tier at which a station biome's pair of dogs becomes available. */
export const DOG_STATION_TIER = 2;

/**
 * Whether this biome's dogs can be adopted yet: the meadow's once the house is
 * built (a dog needs a home), every other biome's once its station reaches
 * Tier 2.
 */
export function dogsUnlocked(save: DogSave | null | undefined, biome: string): boolean {
	if (!save || !isDogBiome(biome)) return false;
	if (biome === 'meadow') return !!save.home?.styleLocked;
	return stationTier(save, biome) >= DOG_STATION_TIER;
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
