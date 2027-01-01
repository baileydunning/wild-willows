// What a locked recipe is waiting on, in the reader's language.
//
// data/recipes.json carries a hand-written English `label` for each of its ~390
// unlocks. Translating those one by one would mean hundreds of sentences that go
// stale every time a threshold is tuned, so other languages build the line from
// the structured condition instead: the numbers come from the data, the names
// from the content overlay, and the wording from `server.unlockNeed.*`.
//
// Environment-free like i18n/core: the crafting menu and the server's "not
// unlocked yet" error both use it.

import { content, getLocale, hasKey, t } from './i18n/core';
import type { RecipeDef } from './types';

/** The requirement line for a recipe. English is the label in the data, as is. */
export function recipeUnlockText(recipe: Pick<RecipeDef, 'unlock' | 'unlockBiome'>): string {
	const u = recipe.unlock;
	if (!u) return '';
	if (getLocale() === 'en') return u.label;

	// A name this language doesn't have yet would leave a hole in the sentence;
	// in that case the whole English label is the better answer.
	let missing = false;
	const name = (kind: string, id: string, field = 'name') => {
		const s = content(kind, id, field, '');
		if (!s) missing = true;
		return s;
	};
	const need = (key: string, params: Record<string, string | number>) => t(`server.unlockNeed.${key}`, params);
	const biome = name('biome', recipe.unlockBiome);
	const parts: string[] = [];

	if (u.minHealth) parts.push(need('health', { biome, pct: u.minHealth }));
	if (u.minBalance) parts.push(need('balance', { biome, pct: u.minBalance }));
	if (u.requiresBiome)
		parts.push(need('health', { biome: name('biome', u.requiresBiome.biome), pct: u.requiresBiome.minHealth }));
	if (u.requiresAnimal) parts.push(need('animal', { biome, animal: name('animal', u.requiresAnimal) }));
	if (u.animalsReturned) parts.push(need('animals', { biome, count: u.animalsReturned }));
	if (u.requiresKind)
		parts.push(
			need('kind', {
				biome,
				count: u.requiresKind.count,
				kind: name('kind', u.requiresKind.kind, 'plural'),
			}),
		);
	if (u.totalAnimals) parts.push(need('totalAnimals', { count: u.totalAnimals }));
	if (u.requiresCrafted) parts.push(need('crafted', { item: name('habitatObject', u.requiresCrafted) }));
	if (u.craftedDistinct) parts.push(need('craftedDistinct', { count: u.craftedDistinct }));
	if (u.requiresPlaced)
		parts.push(
			need('placed', {
				biome,
				count: u.requiresPlaced.count,
				item: name('habitatObject', u.requiresPlaced.objectId),
			}),
		);
	if (u.requiresWater?.tiles) parts.push(need('water', { biome, count: u.requiresWater.tiles }));
	if (u.requiresWater?.lake) parts.push(need('lake', { biome, count: u.requiresWater.lake }));
	if (u.requiresWater?.river) parts.push(need('river', { biome, count: u.requiresWater.river }));
	if (u.requiresTool)
		parts.push(need('tool', { tool: name('tool', u.requiresTool.id, `tiers.${u.requiresTool.tier}.name`) }));
	if (u.requiresHome)
		parts.push(need('home', { track: t(`server.goal.track.${u.requiresHome.track}`), level: u.requiresHome.level }));
	if (u.requiresStation) {
		// Station names live in the UI catalog, which the hosted server doesn't load.
		const key = `panels.stations.${u.requiresStation.biome}.name`;
		if (!hasKey(key)) missing = true;
		parts.push(need('station', { station: t(key), tier: u.requiresStation.tier }));
	}
	if (u.homeBuilt) parts.push(need('homeBuilt', {}));
	if (u.phaseSeen?.length)
		parts.push(need('phase', { phase: name('weather', `dayPhase.${u.phaseSeen[0]}`, 'label').toLowerCase() }));
	if (u.requiresAchievement) parts.push(need('achievement', { name: name('achievement', u.requiresAchievement) }));
	if (u.biomesOpen) parts.push(need('biomesOpen', { count: u.biomesOpen }));

	if (missing || !parts.length) return u.label;
	const line = parts.join(t('server.list.and'));
	return line.charAt(0).toUpperCase() + line.slice(1);
}
