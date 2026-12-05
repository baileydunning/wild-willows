import { useGame } from '../state';
import { useI18n } from '../i18n/react';
import { Icon } from './icons';
import { specimenById, specimensIn } from '../structures';

/**
 * The note for one specimen in the new east zones, opened by walking up to it
 * and pressing interact (see drawDiscoveries in WorldScene). The first look also
 * sketches it into the notebook (openDiscovery in src/state.tsx).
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
	const def = specimenById(discovery);
	if (!def) return null;

	const base = `narrative.specimens.${def.id}`;
	const biome = data.biomes.find((b) => b.id === def.area);
	const areaName = biome ? content('biome', biome.id, 'name', biome.name) : def.area;
	const here = specimensIn(def.area);
	const sketched = state.player.found?.specimens || [];
	const foundHere = here.filter((s) => sketched.includes(s.id)).length;
	const close = () => setPanel(null);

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
						<Icon name="leaf" size={18} /> {t('panels.discovery.specimenTag')}
					</h2>
					<div className="panel-head-actions">
						<button className="icon-btn" onClick={close} aria-label={t('panels.discovery.close')}>
							<Icon name="close" />
						</button>
					</div>
				</div>
				<div className="panel-body">
					<div className="finds-detail">
						<Icon name="leaf" size={44} />
						<h3 id="discovery-title" className="finds-detail-name">
							{t(`${base}.name`)}
						</h3>
						<p className="finds-detail-meta">{areaName}</p>
						<div className="finds-fieldnote">
							<p>{t(`${base}.text`)}</p>
							<a className="finds-source" href={def.source.url} target="_blank" rel="noopener noreferrer">
								{t('panels.discovery.source')}: {def.source.name}
							</a>
						</div>
						<p className="muted small">{t('panels.discovery.sketched')}</p>
						<p className="muted small">
							{t('panels.discovery.tally', { found: foundHere, total: here.length, area: areaName })}
						</p>
					</div>
				</div>
			</div>
		</div>
	);
}
