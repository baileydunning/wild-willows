/**
 * What a piece of habitat is doing for the animals of its area.
 *
 * Playtesters placed patches, saw nothing come back, and couldn't tell whether
 * they were on the right track (six of fourteen got stuck there). This reads an
 * area's animals against what is standing in it, using the same rules as
 * server/biome.ts meetsRequirements: placed habitat (grown, not sprouts), open
 * water, area health and balance, and other animals that must be back first.
 *
 * Two rules from the server shape what "ready" means: nothing returns before the
 * grasshopper, and at most one animal returns per change to the area, so a
 * second animal whose needs are all met is waiting its turn, not missing
 * something. Weather/season/time gates are reported separately: they aren't a
 * thing you can build.
 */
import type { AnimalDef, GameData, GameState } from './types';
import { placedCount, waterShape } from './recipes';

export const FIRST_ANIMAL_ID = 'grasshopper';

export interface AnimalProgress {
	animal: AnimalDef;
	met: number;
	total: number;
	/** Every buildable need is met. */
	ready: boolean;
	/** Ready, but it only comes out in certain weather, seasons or times. */
	skyGated: boolean;
	/** Ready, but the grasshopper has to come home first. */
	waitingOnFirst: boolean;
}

export interface HabitatReport {
	/** Animals not back yet that want this object, closest to returning first. */
	helps: AnimalProgress[];
	/** Animals already back that like this object (it raises their comfort). */
	comforts: number;
}

/** Needs met / total for one animal, against the live state of its area. */
export function animalProgress(state: GameState, animal: AnimalDef): AnimalProgress {
	const req = animal.requirements || {};
	const bs = state.biomeStates.find((b) => b.biomeId === animal.biome);
	const health = bs?.health ?? 0;
	const balance = bs?.balance ?? 0;
	const water = waterShape(state, animal.biome);
	const back = new Set((state.discoveries || []).map((d) => d.animalId));
	let met = 0;
	let total = 0;
	const need = (ok: boolean) => {
		total++;
		if (ok) met++;
	};
	if (req.minHealth) need(health >= req.minHealth);
	if (req.minBalance) need(balance >= req.minBalance);
	if (req.water?.lake) need(water.lake >= req.water.lake);
	if (req.water?.river) need(water.river >= req.water.river);
	if (req.water?.tiles && !req.water.lake && !req.water.river) need(water.tiles >= req.water.tiles);
	for (const [id, qty] of Object.entries(req.objects || {})) need(placedCount(state, animal.biome, id) >= qty);
	for (const id of req.animals || []) need(back.has(id));
	const ready = met === total;
	const cond = req.conditions;
	const skyGated = !!(cond && (cond.weather?.length || cond.season?.length || cond.dayPhase?.length));
	const waitingOnFirst = animal.id !== FIRST_ANIMAL_ID && !back.has(FIRST_ANIMAL_ID);
	return { animal, met, total, ready, skyGated: ready && skyGated, waitingOnFirst: ready && waitingOnFirst };
}

/** What placing `objectId` in `area` does for that area's animals. `justBack`
 *  is the animals that very placement brought home: they have their own
 *  welcome, so they are not counted again as "already back". */
export function habitatReport(
	data: GameData,
	state: GameState,
	objectId: string,
	area: string,
	justBack: readonly string[] = [],
): HabitatReport {
	const back = new Set((state.discoveries || []).map((d) => d.animalId));
	const wanting = data.animals.filter((a) => a.biome === area && (a.requirements?.objects || {})[objectId] != null);
	const helps = wanting
		.filter((a) => !back.has(a.id))
		.map((a) => animalProgress(state, a))
		// closest first: ready ones, then by share of needs met, then fewest left
		.sort(
			(x, y) =>
				Number(y.ready) - Number(x.ready) ||
				y.met / Math.max(1, y.total) - x.met / Math.max(1, x.total) ||
				x.total - x.met - (y.total - y.met),
		);
	const fresh = new Set(justBack);
	return { helps, comforts: wanting.filter((a) => back.has(a.id) && !fresh.has(a.id)).length };
}
