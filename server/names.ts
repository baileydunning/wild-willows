// Wild Willows — server: names
//
// Data definitions carry English names; every other language keys its own over
// them as content.<kind>.<id>.name. Anything a server message interpolates goes
// through here, otherwise a Spanish error reads "Requiere la Basic Shovel".

import { content } from '../src/i18n/server';

type NamedKind = 'animal' | 'biome' | 'habitatObject' | 'recipe' | 'resource' | 'tool' | 'achievement';

/** A definition's display name in the reader's language; `fallback` (normally the
 *  id) when there is no such definition. */
export function named(
	kind: NamedKind,
	def: { id: string; name: string } | null | undefined,
	fallback: string | undefined = '',
): string {
	return def ? content(kind, def.id, 'name', def.name) : fallback;
}

/** The name of one tier of a tool ("Broad Spade"), falling back to the tool's own. */
export function toolTierName(tool: any, tier: number, fallback = ''): string {
	const t = (tool?.tiers || []).find((x: any) => x.tier === tier);
	return t ? content('tool', tool.id, `tiers.${tier}.name`, t.name) : named('tool', tool, fallback);
}

/** A material named from its id alone. English has no overlay, so it reads the id. */
export const resourceName = (id: string): string => content('resource', id, 'name', id);

/** A weather type, season or time of day as it reads mid-sentence ("rain"). */
export const weatherWord = (id: string): string => content('weather', id, 'name', id).toLowerCase();
export const seasonWord = (id: string): string => content('weather', `season.${id}`, 'label', id).toLowerCase();
export const phaseWord = (id: string): string => content('weather', `dayPhase.${id}`, 'label', id).toLowerCase();
