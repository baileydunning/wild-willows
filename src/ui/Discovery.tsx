import { useGame } from '../state';
import { useI18n } from '../i18n/react';
import { Icon, ObjectIcon } from './icons';
import { placeById, placesIn, specimenById, specimensIn } from '../structures';

/**
 * The note for one place or specimen in the new east zones, opened by walking up
 * to it and pressing interact (see drawDiscoveries in WorldScene). The first look
 * also writes it into the notebook (openDiscovery in src/state.tsx).
 *
 * Laid out like a note taken down off the Board of Finds, and it borrows that
 * card's styles, because it is the same kind of thing: a short field note about
 * one thing you found, with the source it was checked against.
 *
 * Specimens are sketched, never picked up, and the note says so every time. That
 * is the Leave No Trace habit the game is teaching, and for most wild bird
 * feathers in the United States it is also the law.
 */
export function DiscoveryPanel() {
	const { data, state, setPanel, discovery } = useGame();
	const { t, content } = useI18n();
	if (!discovery || !data || !state) return null;

	const isPlace = discovery.kind === 'place';
	const def = isPlace ? placeById(discovery.id) : specimenById(discovery.id);
	if (!def) return null;

	const base = isPlace ? `narrative.places.${def.id}` : `narrative.specimens.${def.id}`;
	const name = t(`${base}.name`);
	const biome = data.biomes.find((b) => b.id === def.area);
	const areaName = biome ? content('biome', biome.id, 'name', biome.name) : def.area;

	// How much of this area has been found: places and specimens together, since
	// to the player they are one list of things to look for here.
	const found = state.player.found || {};
	const places = placesIn(def.area);
	const specimens = specimensIn(def.area);
	const foundHere =
		places.filter((p) => found.places?.includes(p.id)).length +
		specimens.filter((s) => found.specimens?.includes(s.id)).length;

	const close = () => setPanel(null);
	const shape = isPlace ? (placeById(discovery.id)?.shape ?? null) : null;

	return (
		<div className="panel-backdrop" onClick={close}>
			<div
				className="panel"
				role="dialog"
				aria-modal="true"
				aria-labelledby="discovery-title"
				onClick={(e) => e.stopPropagation()}
			>
				<div className="panel-head">
					<h2>
						<Icon name={isPlace ? 'pin' : 'leaf'} size={18} />{' '}
						{t(isPlace ? 'panels.discovery.placeTag' : 'panels.discovery.specimenTag')}
					</h2>
					<div className="panel-head-actions">
						<button className="icon-btn" onClick={close} aria-label={t('panels.discovery.close')}>
							<Icon name="close" />
						</button>
					</div>
				</div>
				<div className="panel-body">
					<div className="finds-detail">
						{shape ? <ObjectIcon shape={shape} size={88} /> : <Icon name="leaf" size={44} />}
						<h3 id="discovery-title" className="finds-detail-name">
							{name}
						</h3>
						<p className="finds-detail-meta">{areaName}</p>
						<div className="finds-fieldnote">
							<p>{t(`${base}.text`)}</p>
							<a className="finds-source" href={def.source.url} target="_blank" rel="noopener noreferrer">
								{t('panels.discovery.source')}: {def.source.name}
							</a>
						</div>
						<p className="muted small">{t(isPlace ? 'panels.discovery.noted' : 'panels.discovery.sketched')}</p>
						<p className="muted small">
							{t('panels.discovery.tally', {
								found: foundHere,
								total: places.length + specimens.length,
								area: areaName,
							})}
						</p>
					</div>
				</div>
			</div>
		</div>
	);
}
