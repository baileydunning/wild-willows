import { useEffect, useState } from 'react';
import { useGame } from '../state';
import { useI18n } from '../i18n/react';
import { content as contentOf } from '../i18n';
import { stationArea, stationTier, tierDef } from '../stations';
import { DOG_UNLOCK_TIER, dogsWaiting } from '../dogs';
import { stationSpriteDataUri } from '../game/sprites';
import { Icon, ResourceIcon } from './icons';

/**
 * The first walk into the Meadow Ecology Center: three short pages on what a
 * station is, how it grows, and why growing it brings a dog home.
 *
 * Stations and dogs arrived in 0.5.0 with nothing in the game saying how they
 * fit together, so a player could walk past the sign by the door for hours and
 * never learn that it leads to a dog. The meadow's is the first station anyone
 * reaches, so it is the one that explains them all.
 *
 * It is a menu panel rather than a card over the world: the station interior is
 * a quiet room with nothing to do while reading, a panel takes the main tutorial
 * card out of the way on its own (Tutorial.tsx steps aside for any open menu),
 * and controller navigation and Escape work the way they do in every menu.
 */

const BIOME = 'meadow' as const;
const PAGES = 3;

/** Shown once per save. Kept on this device, like the menus' first-open hints
 *  (CoachTips.tsx): a save played on a second device sees it one more time,
 *  which is harmless for three pages that are skipped with one button. */
const seenKey = (playerId: string) => `wild-willows:station-intro:${playerId}`;
function seen(playerId: string): boolean {
	try {
		return localStorage.getItem(seenKey(playerId)) === '1';
	} catch {
		return true; // no storage: never risk opening it on every visit
	}
}
/** Exported for the renderer benchmark (src/bench.ts), which must not have the
 *  intro open over the canvas while it measures. */
export function markSeen(playerId: string) {
	try {
		localStorage.setItem(seenKey(playerId), '1');
	} catch {
		/* private mode */
	}
}

/**
 * Opens the intro the first time the caretaker is inside the meadow's station
 * with nothing else open. Marked seen as it opens, so closing it early does not
 * bring it back. A save that has already adopted the meadow's dog has plainly
 * worked all of this out and is never shown it.
 */
export function StationIntroWatcher() {
	const { state, panel, setPanel, helpOpen } = useGame();
	const playerId = state?.player?.id || null;
	const inside = state?.player?.area === stationArea(BIOME);
	const adopted = !!state?.player?.dogs?.[BIOME];

	useEffect(() => {
		if (!playerId || !inside || adopted || panel || helpOpen || seen(playerId)) return;
		// A beat after the door, so the room is drawn before the panel covers it.
		const id = window.setTimeout(() => {
			markSeen(playerId);
			setPanel('stationIntro');
		}, 600);
		return () => window.clearTimeout(id);
	}, [playerId, inside, adopted, panel, helpOpen, setPanel]);

	return null;
}

export function StationIntroPanel() {
	const { data, state, setPanel, openDogAdoption } = useGame();
	const { t } = useI18n();
	const [page, setPage] = useState(0);
	if (!data || !state) return null;

	const close = () => setPanel(null);
	const biomeDef = data.biomes.find((b) => b.id === BIOME);
	const biome = biomeDef ? contentOf('biome', biomeDef.id, 'name', biomeDef.name) : BIOME;
	const name = t(`panels.stations.${BIOME}.name`);
	const tier = Math.max(1, stationTier(state.player, BIOME));
	const dogTier = DOG_UNLOCK_TIER[BIOME];
	const next = tierDef(BIOME, dogTier);
	const health = next.gate?.minHealth ?? 0;
	const mats = Object.entries(next.materials || {});
	const dogsReady = dogsWaiting(state.player).includes(BIOME);
	const resName = (id: string) => {
		const r = data.resources.find((rr) => rr.id === id);
		return r ? contentOf('resource', r.id, 'name', r.name) : id;
	};

	return (
		<div className="panel-backdrop" onClick={close}>
			<div
				className="panel panel-wide station-intro"
				role="dialog"
				aria-modal="true"
				aria-labelledby="station-intro-title"
				onClick={(e) => e.stopPropagation()}
			>
				<div className="panel-head">
					<h2 id="station-intro-title">
						<Icon name={page === 2 ? 'paw' : 'home'} size={20} />{' '}
						{t(`panels.stationIntro.p${page + 1}.title`, { name })}
					</h2>
					<button className="icon-btn" onClick={close} aria-label={t('panels.common.close')}>
						<Icon name="close" />
					</button>
				</div>
				<div className="panel-body">
					{page === 0 && (
						<>
							<img className="station-intro-art" src={stationSpriteDataUri(`station-${BIOME}-${tier}`) || ''} alt="" />
							<p>{t('panels.stationIntro.p1.what', { biome })}</p>
							<p>{t('panels.stationIntro.p1.activities')}</p>
						</>
					)}
					{page === 1 && (
						<>
							<p>{t('panels.stationIntro.p2.tiers')}</p>
							<p>{t('panels.stationIntro.p2.sign', { biome, health, tier: dogTier })}</p>
							{tier < dogTier && mats.length > 0 && (
								<div className="station-intro-mats">
									<span className="muted small">{t('panels.stationIntro.p2.costs', { tier: dogTier })}</span>
									<ul>
										{mats.map(([id, qty]) => (
											<li key={id}>
												<ResourceIcon id={id} size={18} /> {qty} {resName(id)}
											</li>
										))}
									</ul>
								</div>
							)}
						</>
					)}
					{page === 2 && (
						<>
							<p>{t('panels.stationIntro.p3.room', { tier: dogTier })}</p>
							<p>{t('panels.stationIntro.p3.why')}</p>
							<p>{t('panels.stationIntro.p3.power')}</p>
							<p className="muted small">{t('panels.stationIntro.p3.wildlife')}</p>
						</>
					)}
					<div className="lesson-nav">
						<button onClick={() => setPage((p) => p - 1)} disabled={page === 0}>
							<Icon name="back" size={14} /> {t('panels.stationIntro.back')}
						</button>
						<span className="grow station-intro-dots" aria-hidden="true">
							{Array.from({ length: PAGES }, (_, i) => (
								<span key={i} className={`dot ${i === page ? 'now' : i < page ? 'done' : ''}`} />
							))}
						</span>
						{page < PAGES - 1 ? (
							<button className="on" onClick={() => setPage((p) => p + 1)}>
								{t('panels.stationIntro.next')} <Icon name="forward" size={14} />
							</button>
						) : dogsReady ? (
							<button className="on" onClick={() => openDogAdoption(BIOME)}>
								<Icon name="paw" size={14} /> {t('panels.dogAdopt.meetButton')}
							</button>
						) : (
							<button className="on" onClick={close}>
								{t('panels.stationIntro.done')}
							</button>
						)}
					</div>
				</div>
			</div>
		</div>
	);
}
