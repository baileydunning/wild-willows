/**
 * Animal life — what an animal does between wander legs, when it does something.
 *
 * Wandering on its own reads as animals drifting about at random. A playtester
 * asked for the world to feel more alive: animals drinking from ponds, resting
 * near plants, paying attention to each other. This is the deciding half of
 * that. Every so often, instead of a random leg, an animal goes somewhere on
 * purpose (an errand) and does one small thing when it gets there:
 *
 *   drink  walks to the edge of open water (a dug pond or a placed pool or
 *          bath) and dips its head
 *   graze  goes to a piece of the habitat it came back for and nibbles at it
 *   rest   settles beside a plant or a shelter for a while
 *   hover  an insect visits a flower patch
 *   greet  two animals that get along stop and face each other
 *
 * Errands get more frequent as the biome recovers, so a restored meadow is a
 * busier one. Nothing is recorded, nothing is unlocked and no text is shown:
 * the payoff is only what you see, the same rule the bench gathering follows.
 *
 * Like worldRules.ts this file never touches Phaser, so it can be tested. The
 * scene owns the sprites and the tweens and asks in here for the decision.
 */

export type SpotKind = 'water' | 'flower' | 'plant' | 'shelter';

/** A place in the area worth going to, in world px. `faceX` is where an animal
 *  standing at (x, y) looks: the water it drinks from, the plant it leans on. */
export interface LifeSpot {
	x: number;
	y: number;
	kind: SpotKind;
	faceX: number;
	/** The habitat object this spot belongs to, if it is a placement. */
	objectId?: string;
}

export type ErrandAction = 'drink' | 'graze' | 'rest' | 'hover' | 'greet';

export interface Errand {
	action: ErrandAction;
	x: number;
	y: number;
	faceX: number;
	/** greet only: index into the partners list that was passed in. */
	partner?: number;
}

// Decor that happens to share a word with a habitat ("stone lantern", "flower
// cart") is not somewhere an animal goes. Checked first.
const DECOR =
	/lantern|path|bridge|fence|chest|bench|arch|sign|gnome|telescope|tarot|chime|totem|sundial|flag|mirror|crate|rod|boardwalk|rail|blind|marker|waymark|court|display|vase|cart|pots|pinwheel|picnic|hammock|gazebo|campfire|journal|tent|planter|glass|crystal|quartz|obsidian|ramada|sifting|silt-trap|fog-net|string|lights|wall$|scrape-closure|lightning/;
// Woody or leafy before watery: "willow-basin-thicket" is a thicket, not a basin.
const LEAFY = /thicket|tree|shrub|bush|grove|tussock|reed|cattail|bulrush|sedge/;
const WATER = /pond|pool|bath|spring|shallows|basin|cove|wallow|runnel/;
const FLOWER =
	/flower|popp|lupine|dais|clover|foxglove|sunflower|flax|pollinator|marigold|gentian|thrift|heather|chuparosa|nectar|thistle|stonecrop|mistletoe|aster/;
const SHELTER =
	/log|rock|stone|branch|brush|hotel|shelter|burrow|den|crevice|cavity|snag|stump|talus|scree|boulder|nest|hollow|cairn|perch|birdhouse|box|pile|mound|litter|drey/;

/**
 * What kind of place a habitat object is to an animal, or null if it is not
 * one. Decided from the id because the data has no such field, and the ids
 * are consistent enough across the six biomes to read this way.
 */
export function classifyObject(id: string, def?: { matureHours?: number }): SpotKind | null {
	if (DECOR.test(id)) return null;
	if (LEAFY.test(id)) return 'plant';
	if (WATER.test(id)) return 'water';
	if (FLOWER.test(id)) return 'flower';
	if (def?.matureHours) return 'plant'; // a living habitat: grass, ferns, cacti
	if (SHELTER.test(id)) return 'shelter';
	return null;
}

/**
 * Where an animal can stand to drink from dug open water: a point on each dry
 * tile that touches a water tile, a little in from the bank, looking across
 * it. One spot per dry tile, capped so a big lake does not make a huge list.
 *
 * `water` holds `x,y` tile keys (WorldScene.waterTiles). `blocked` says a dry
 * tile is not somewhere to stand (a bridge, outside the land).
 */
export function shoreSpots(
	water: ReadonlySet<string>,
	tile: number,
	blocked: (tx: number, ty: number) => boolean = () => false,
	cap = 80,
): LifeSpot[] {
	const out: LifeSpot[] = [];
	const seen = new Set<string>();
	const half = tile / 2;
	// Sorted so the list (and the cap) does not depend on insertion order.
	const keys = [...water].sort();
	for (const k of keys) {
		const [wx, wy] = k.split(',').map(Number);
		for (const [dx, dy] of [
			[1, 0],
			[-1, 0],
			[0, 1],
			[0, -1],
		]) {
			const lx = wx + dx;
			const ly = wy + dy;
			const lk = `${lx},${ly}`;
			if (water.has(lk) || seen.has(lk) || blocked(lx, ly)) continue;
			seen.add(lk);
			// A little way from the land tile's middle toward the water, so the
			// animal stands on the bank with its nose over the edge.
			out.push({
				x: lx * tile + half - dx * tile * 0.3,
				y: ly * tile + half - dy * tile * 0.3,
				kind: 'water',
				faceX: wx * tile + half,
			});
		}
	}
	if (out.length <= cap) return out;
	const step = out.length / cap;
	return Array.from({ length: cap }, (_, i) => out[Math.floor(i * step)]);
}

/** A spot beside a placed habitat object, on the side it is approached from. */
export function besideObject(
	ox: number,
	oy: number,
	kind: SpotKind,
	objectId: string,
	side: 1 | -1,
	tall = false,
): LifeSpot {
	// A tree is wide at the crown and stands on its trunk well below its middle:
	// the spot is out past the crown's edge and level with the trunk's foot, so
	// the animal is never drawn standing inside the trunk.
	return tall
		? { x: ox + side * 30, y: oy + 22, kind, faceX: ox, objectId }
		: { x: ox + side * 20, y: oy + 6, kind, faceX: ox, objectId };
}

/**
 * How likely an animal is, at the end of any one leg, to set off on an errand
 * rather than wander. Grows with the biome's health: at the start of the game
 * an animal does something on purpose now and then, and in a restored area
 * about every other time it moves.
 */
export function errandChance(health: number): number {
	const h = Math.max(0, Math.min(100, health)) / 100;
	return 0.22 + h * 0.3;
}

export interface ErrandAnimal {
	id: string;
	kind: string;
	x: number;
	y: number;
	/** Habitat object ids the species needs (requirements.objects). */
	needs: ReadonlySet<string>;
	eats?: readonly string[];
}

export interface ErrandPartner extends ErrandAnimal {
	/** Standing still and free: not mid-leg, not on its own errand, not with you. */
	idle: boolean;
}

const REACH: Record<string, number> = { bird: 320, insect: 200 };
const reachOf = (kind: string) => REACH[kind] ?? 220;
/** How near another animal has to be to stop and greet it. */
export const GREET_RANGE = 150;

const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

/** Predator and prey do not stop to say hello. */
function getsAlong(a: ErrandAnimal, b: ErrandAnimal): boolean {
	if (a.id === b.id) return true;
	if (a.kind !== b.kind) return false;
	return !(a.eats || []).includes(b.id) && !(b.eats || []).includes(a.id);
}

/** One of the nearest few, nearer ones likelier, so animals do not all walk
 *  to the single closest spot and do not cross the map for a far one. */
function pickNear<T>(items: T[], d: (t: T) => number, rng: () => number): T | null {
	if (!items.length) return null;
	const near = [...items].sort((a, b) => d(a) - d(b)).slice(0, 3);
	const w = near.map((_, i) => 1 / (i + 1));
	let r = rng() * w.reduce((s, x) => s + x, 0);
	for (let i = 0; i < near.length; i++) {
		r -= w[i];
		if (r <= 0) return near[i];
	}
	return near[near.length - 1];
}

/**
 * Pick an errand for this animal, or null to wander as usual. Every option
 * that is available gets a weight; one is drawn. The caller has already rolled
 * errandChance.
 *
 * Fish and other swimmers never get one (the scene does not ask): their water
 * is the whole of their world already.
 */
export function pickErrand(
	me: ErrandAnimal,
	spots: readonly LifeSpot[],
	partners: readonly ErrandPartner[],
	rng: () => number,
): Errand | null {
	const reach = reachOf(me.kind);
	const inReach = spots.filter((s) => dist(me.x, me.y, s.x, s.y) <= reach);
	const d = (s: LifeSpot) => dist(me.x, me.y, s.x, s.y);
	const insect = me.kind === 'insect';
	const options: { w: number; make: () => Errand | null }[] = [];
	const at = (s: LifeSpot, action: ErrandAction): Errand => ({ action, x: s.x, y: s.y, faceX: s.faceX });

	if (insect) {
		const flowers = inReach.filter((s) => s.kind === 'flower' || (s.kind === 'plant' && me.needs.has(s.objectId!)));
		if (flowers.length)
			options.push({
				w: 5,
				// At the flower itself, not beside it. Just in front of the flower's
				// middle so it sorts in front of the patch: placed above the middle,
				// it went behind the flowers it came to visit.
				make: () => {
					const s = pickNear(flowers, d, rng)!;
					return { action: 'hover', x: s.faceX, y: s.y + 2, faceX: s.faceX };
				},
			});
	} else {
		const water = inReach.filter((s) => s.kind === 'water');
		if (water.length) options.push({ w: 3, make: () => at(pickNear(water, d, rng)!, 'drink') });
		const home = inReach.filter((s) => s.objectId && me.needs.has(s.objectId) && s.kind !== 'water');
		if (home.length)
			options.push({
				w: 3,
				make: () => {
					const s = pickNear(home, d, rng)!;
					return at(s, s.kind === 'plant' || s.kind === 'flower' ? 'graze' : 'rest');
				},
			});
		const cover = inReach.filter((s) => s.kind === 'plant' || s.kind === 'shelter' || s.kind === 'flower');
		if (cover.length) options.push({ w: 1.5, make: () => at(pickNear(cover, d, rng)!, 'rest') });
		const friends = partners
			.map((p, i) => ({ p, i }))
			.filter(({ p }) => p.idle && p.kind !== 'insect' && p.kind !== 'fish' && getsAlong(me, p))
			.filter(({ p }) => dist(me.x, me.y, p.x, p.y) <= GREET_RANGE && dist(me.x, me.y, p.x, p.y) > 12);
		if (friends.length)
			options.push({
				w: friends.some(({ p }) => p.id === me.id) ? 3 : 2,
				make: () => {
					const { p, i } = pickNear(friends, ({ p }) => dist(me.x, me.y, p.x, p.y), rng)!;
					// Stop a body-length short, on the side it is coming from.
					const side = me.x < p.x ? -1 : 1;
					return { action: 'greet', x: p.x + side * 22, y: p.y + (rng() - 0.5) * 6, faceX: p.x, partner: i };
				},
			});
	}
	if (!options.length) return null;
	let r = rng() * options.reduce((s, o) => s + o.w, 0);
	for (const o of options) {
		r -= o.w;
		if (r <= 0) return o.make();
	}
	return options[options.length - 1].make();
}

/** How long an errand holds the animal once it gets there, in ms. */
export function errandHoldMs(action: ErrandAction, rng: () => number): number {
	switch (action) {
		case 'drink':
			return 2600 + rng() * 1200;
		case 'graze':
			return 2400 + rng() * 1600;
		case 'rest':
			return 4500 + rng() * 4000;
		case 'hover':
			return 1800 + rng() * 1400;
		case 'greet':
			return 1800 + rng() * 600;
	}
}

/** After an errand, how long before the same animal can start another. */
export function errandCooldownMs(rng: () => number): number {
	return 9000 + rng() * 14000;
}

/**
 * Fireflies out after dark in a biome at this health: none until it has made
 * a real start, then more as it recovers.
 */
export function fireflyCount(health: number): number {
	if (health < 15) return 0;
	return Math.round(3 + ((Math.min(100, health) - 15) / 85) * 13);
}
