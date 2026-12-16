import type { AnimalDef, GameData, GameState } from '../types';
import { t, content } from '../i18n';
import { placedCount, waterShape } from '../recipes';

/** One line of an animal's habitat checklist. */
export interface RequirementStep {
	key: string;
	text: string;
	done: boolean;
	/** How far along a counted need is ("2 of 3"), when it isn't done. */
	tail?: string;
}

/**
 * An animal's habitat checklist, read against the live preserve.
 *
 * Shared by the journal entry (RequirementHints) and the Next visitor card on
 * the HUD, so a ticked box means the same thing in both. The reads go through
 * placedCount/waterShape rather than the snapshot's own rows, because the
 * snapshot only carries the area on screen.
 */
export function requirementSteps(
	animal: AnimalDef,
	data: GameData | null | undefined,
	state: GameState | null | undefined,
): RequirementStep[] {
	const req = animal.requirements || {};
	const seen = new Set((state?.discoveries || []).map((d) => d.animalId));
	const bs = state?.biomeStates.find((b) => b.biomeId === animal.biome);
	const health = bs?.health ?? 0;
	const balance = bs?.balance ?? 0;
	const water = state ? waterShape(state, animal.biome) : { tiles: 0, lake: 0, river: 0 };
	const pct = (value: number) => t('panels.journal.reqNowPct', { value: Math.round(value) });
	const outOf = (have: number, need: number) => t('panels.journal.reqHave', { have, need });
	const steps: RequirementStep[] = [];
	if (req.minHealth) {
		const done = health >= req.minHealth;
		steps.push({
			key: 'health',
			text: t('panels.journal.minHealth', { value: req.minHealth }),
			done,
			tail: done ? undefined : pct(health),
		});
	}
	if (req.minBalance) {
		const done = balance >= req.minBalance;
		steps.push({
			key: 'balance',
			text: t('panels.journal.minBalance', { value: req.minBalance }),
			done,
			tail: done ? undefined : pct(balance),
		});
	}
	/* Open water you have to dig. Only the shapes the player can actually
	   terraform are listed: coastal `ocean`/`deep` are part of the map from
	   the start, so printing them would read as a chore that isn't one. */
	if (req.water?.lake) {
		steps.push({
			key: 'lake',
			text: t('panels.journal.waterLake', { tiles: req.water.lake }),
			done: water.lake >= req.water.lake,
			tail: water.lake >= req.water.lake ? undefined : outOf(water.lake, req.water.lake),
		});
	}
	if (req.water?.river) {
		steps.push({
			key: 'river',
			text: t('panels.journal.waterRiver', { tiles: req.water.river }),
			done: water.river >= req.water.river,
			tail: water.river >= req.water.river ? undefined : outOf(water.river, req.water.river),
		});
	}
	if (req.water?.tiles && !req.water?.lake && !req.water?.river) {
		steps.push({
			key: 'water',
			text: t('panels.journal.waterTiles', { tiles: req.water.tiles }),
			done: water.tiles >= req.water.tiles,
			tail: water.tiles >= req.water.tiles ? undefined : outOf(water.tiles, req.water.tiles),
		});
	}
	for (const [id, qty] of Object.entries(req.objects || {})) {
		const o = data?.habitatObjects.find((oo) => oo.id === id);
		const have = state ? placedCount(state, animal.biome, id) : 0;
		const done = have >= qty;
		steps.push({
			key: `object-${id}`,
			text: t('panels.journal.objectReq', { qty, name: o ? content('habitatObject', o.id, 'name', o.name) : id }),
			done,
			// One of a thing is a yes-or-no: the box already says it.
			tail: done || qty <= 1 ? undefined : outOf(have, qty),
		});
	}
	for (const id of req.animals || []) {
		const a = data?.animals.find((aa) => aa.id === id);
		steps.push({
			key: `animal-${id}`,
			// Don't leak the name of an animal the player hasn't discovered yet —
			// show its kind instead (e.g. "another bird needs to return first").
			text:
				a && !seen.has(id)
					? t('panels.journal.animalReqUnknown', { kind: content('animal', a.id, 'kind', a.kind) })
					: t('panels.journal.animalReq', { name: a ? content('animal', a.id, 'name', a.name) : id }),
			done: seen.has(id),
		});
	}
	return steps;
}
