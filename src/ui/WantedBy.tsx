import type { GameData, GameState, HabitatObjectDef } from '../types';
import { guideBiomeFor, hasExpandedGuide } from '../types';
import { stationAreaBiome } from '../stations';
import { animalSpriteDataUri } from '../game/sprites';
import { useI18n } from '../i18n/react';
import { animalProgress } from '../habitatProgress';

const MAX_THUMBS = 6;

/**
 * "Wanted by" on a crafting recipe: the animals of your open areas whose habitat
 * needs this thing. A playtester asked to have the field guide and the crafting
 * menu open together to match one against the other; this puts the match in the
 * recipe itself. Animals not met yet show as silhouettes with their kind, never
 * their name, exactly as the field guide shows them.
 *
 * Gated on the Expanded Guide. Which habitat an unmet animal needs is what that
 * upgrade sells (and what the guide's guessing prompt asks you to work out), so
 * before it the row lists only animals already back: it says what keeps them
 * comfortable and gives nothing away. Checked per animal, against its own area.
 *
 * Silhouettes are only for the biome you are crafting in. An unmet animal from
 * another area is no use as a hint here (you cannot bring it back from where
 * you stand) and filled the row with shapes that had nothing to do with the
 * land around you. Animals already back still show wherever they live.
 */
export function WantedBy({ data, state, def }: { data: GameData; state: GameState; def?: HabitatObjectDef }) {
	const { t, content } = useI18n();
	if (!def || def.placement === 'none') return null;
	const open = new Set(state.player.unlockedBiomes || []);
	const back = new Set(state.discoveries.map((d) => d.animalId));
	const tools = state.player.tools;
	const area = state.player.area;
	const here = stationAreaBiome(area) ?? guideBiomeFor(area);
	const wanting = data.animals.filter(
		(a) =>
			open.has(a.biome) &&
			(a.requirements?.objects || {})[def.id] != null &&
			(back.has(a.id) || (a.biome === here && hasExpandedGuide(tools, a.biome))),
	);
	if (!wanting.length) return null;
	// not back yet first (that's the useful part), closest to returning first
	const rows = wanting
		.map((a) => ({ a, p: back.has(a.id) ? null : animalProgress(state, a) }))
		.sort((x, y) => {
			if (!x.p !== !y.p) return x.p ? -1 : 1;
			if (!x.p || !y.p) return 0;
			return y.p.met / Math.max(1, y.p.total) - x.p.met / Math.max(1, x.p.total);
		});
	const shown = rows.slice(0, MAX_THUMBS);
	const more = rows.length - shown.length;
	return (
		<span className="wanted-by">
			<span className="area-tags-label">{t('panels.crafting.wantedBy')}</span>
			{shown.map(({ a, p }) => {
				const known = back.has(a.id);
				const kind = content('animal', a.id, 'kind', a.kind);
				const name = known ? content('animal', a.id, 'name', a.name) : t('app.habitat.unknown', { kind });
				const title = p
					? `${name}: ${p.ready ? t('panels.crafting.wantedReady') : t('app.habitat.needs', { met: p.met, total: p.total })}`
					: `${name}: ${t('panels.crafting.wantedBack')}`;
				return (
					<img
						key={a.id}
						className={`wanted-thumb ${known ? 'back' : ''}`}
						src={animalSpriteDataUri(a.id, a.kind, { silhouette: !known })}
						alt={title}
						title={title}
					/>
				);
			})}
			{more > 0 && <span className="wanted-more">+{more}</span>}
		</span>
	);
}
