import { useState } from 'react';
import { useGame } from '../state';
import { useI18n } from '../i18n/react';
import { Icon } from './icons';
import { dogSpriteDataUri } from '../game/sprites';
import { bridge } from '../game/bridge';
import { breedById } from '../dogs';
import { DOG_NAME_MAX, getCompanion, getDogName, setCompanion, setDogName } from '../dogNames';

/**
 * A dog's own menu, opened by holding interact (or A, or a long press) beside it.
 * Its name, which can be changed here, its breed and its power, and the one
 * thing to decide about a dog day to day: whether it comes along or stays home.
 *
 * Coming along and the name are both details of play on this device
 * (src/dogNames.ts): neither is sent to the server.
 */
export function DogMenuPanel() {
	const { state, setPanel, dogMenuBiome, notify } = useGame();
	const { t } = useI18n();
	const pid = state?.player.id || '';
	const biome = dogMenuBiome || '';
	const owned = state?.player.dogs?.[biome];
	const breed = owned ? breedById(owned.breed) : undefined;
	const [draft, setDraft] = useState(() => (pid && biome ? getDogName(pid, biome) || '' : ''));
	const [along, setAlong] = useState(() => (pid ? getCompanion(pid) : null));
	if (!state || !owned || !breed) return null;

	const breedName = t(`panels.dogs.breeds.${breed.id}.name`);
	const name = getDogName(pid, biome) || breedName;
	const home = biome === 'meadow' ? t('panels.dogAdopt.atHouse') : t(`panels.stations.${biome}.name`);
	const otherAlong = along && along !== biome ? along : null;
	const otherName = otherAlong
		? getDogName(pid, otherAlong) || t(`panels.dogs.breeds.${state.player.dogs?.[otherAlong]?.breed || ''}.name`)
		: '';
	const close = () => setPanel(null);

	const saveName = () => {
		const saved = setDogName(pid, biome, draft);
		setDraft(saved || '');
		bridge.emit('dogs-changed');
	};
	const comeAlong = () => {
		setCompanion(pid, biome);
		setAlong(biome);
		bridge.emit('dog-companion-changed');
		notify(t('app.toast.dogComing', { name }), 'info');
		close();
	};
	const goHome = () => {
		setCompanion(pid, null);
		setAlong(null);
		bridge.emit('dog-companion-changed');
		notify(t('app.toast.dogHome', { name, place: home }), 'info');
		close();
	};

	return (
		<div className="panel-backdrop">
			<div className="panel dog-menu" role="dialog" aria-modal="true" aria-labelledby="dog-menu-title">
				<div className="panel-head">
					<h2 id="dog-menu-title">
						<Icon name="paw" size={20} /> {name}
					</h2>
					<button className="icon-btn" onClick={close} aria-label={t('panels.common.close')}>
						<Icon name="close" />
					</button>
				</div>
				<div className="panel-body">
					<div className="dog-pair-art">
						<img src={dogSpriteDataUri(breed.id) || ''} alt="" />
					</div>
					<p className="muted small">
						{breedName} · {t('panels.dogMenu.livesAt', { place: home })}
					</p>
					<div className="dog-power">
						<b>
							<Icon name="sparkle" size={13} /> {t(`panels.dogs.powers.${breed.power}.name`)}
						</b>
						<p className="small">{t(`panels.dogs.powers.${breed.power}.blurb`)}</p>
					</div>
					<label className="dog-name-field">
						<span>{t('panels.dogMenu.nameLabel')}</span>
						<span className="dog-name-row">
							<input
								type="text"
								value={draft}
								maxLength={DOG_NAME_MAX * 2}
								placeholder={breedName}
								autoComplete="off"
								onChange={(e) => setDraft(e.target.value)}
							/>
							<button onClick={saveName}>{t('panels.dogMenu.saveName')}</button>
						</span>
					</label>
					<p className="muted small">{t('panels.dogAdopt.nameNote')}</p>
					<div className="lesson-nav">
						<span className="muted small">{t('panels.dogMenu.howTo')}</span>
						<span className="grow" />
						{along === biome ? (
							<button className="on" onClick={goHome}>
								<Icon name="home" size={14} /> {t('panels.dogMenu.goHome')}
							</button>
						) : (
							<button className="on" onClick={comeAlong}>
								<Icon name="walk" size={14} /> {t('panels.dogMenu.comeAlong')}
							</button>
						)}
					</div>
					{otherAlong && along !== biome && (
						<p className="muted small">{t('panels.dogMenu.swap', { other: otherName })}</p>
					)}
				</div>
			</div>
		</div>
	);
}
