import { useState } from 'react';
import { useGame } from '../state';
import { useI18n } from '../i18n/react';
import { Icon } from './icons';
import { dogSpriteDataUri } from '../game/sprites';
import { breedById, breedsIn, type DogBiome } from '../dogs';
import { DOG_NAME_MAX, cleanDogName } from '../dogNames';

/**
 * Meeting a biome's dogs (src/dogs.ts). It comes up on its own the first time a
 * biome's pair becomes available (the house for the meadow, station Tier 2
 * elsewhere), so no dog stands around at a station waiting to be found. It can
 * also be opened again from the station, or the house, until a dog is chosen.
 *
 * Four steps:
 * 1. how dogs work: where the dog lives, coming along, petting, the menu, the power;
 * 2. the two breeds side by side, each with what it was bred for and its power;
 * 3. a name, kept on this device only (src/dogNames.ts);
 * 4. a welcome.
 *
 * "Choose later" puts it off (DeferDog): the card stops coming up on its own and
 * the dogs wait.
 */
export function DogAdoptionPanel() {
	const { state, setPanel, dogAdoptBiome, adoptDog, deferDog } = useGame();
	const { t } = useI18n();
	const [step, setStep] = useState<'intro' | 'choose' | 'name' | 'done'>('intro');
	const [breed, setBreed] = useState<string | null>(null);
	const [name, setName] = useState('');
	const [saving, setSaving] = useState(false);
	if (!state || !dogAdoptBiome) return null;
	const biome = dogAdoptBiome as DogBiome;
	const pair = breedsIn(biome);
	const chosen = breed ? breedById(breed) : undefined;
	const breedName = (id: string) => t(`panels.dogs.breeds.${id}.name`);
	const home = biome === 'meadow' ? t('panels.dogAdopt.atHouse') : t(`panels.stations.${biome}.name`);
	const close = () => setPanel(null);
	const later = async () => {
		await deferDog(biome);
		close();
	};
	const adopted = state.player.dogs?.[biome];
	// Already chosen (another tab, or a second open): there is nothing to choose.
	if (adopted && step !== 'done') return null;

	const finalName = cleanDogName(name) || (chosen ? breedName(chosen.id) : '');

	return (
		<div className="panel-backdrop">
			<div className="panel panel-wide dog-adopt" role="dialog" aria-modal="true" aria-labelledby="dog-adopt-title">
				<div className="panel-head">
					<h2 id="dog-adopt-title">
						<Icon name="paw" size={20} />{' '}
						{step === 'done' ? t('panels.dogAdopt.doneTitle', { name: finalName }) : t('panels.dogAdopt.title')}
					</h2>
					<button className="icon-btn" onClick={close} aria-label={t('panels.common.close')}>
						<Icon name="close" />
					</button>
				</div>
				<div className="panel-body">
					{step === 'intro' && (
						<>
							<div className="dog-pair-art">
								{pair.map((b) => (
									<figure key={b.id}>
										<img src={dogSpriteDataUri(b.id) || ''} alt="" />
										<figcaption className="small">{breedName(b.id)}</figcaption>
									</figure>
								))}
							</div>
							<p>{t('panels.dogAdopt.intro')}</p>
							<h3>{t('panels.dogAdopt.howTitle')}</h3>
							<ul className="dog-how">
								<li>
									<Icon name="home" size={14} /> {t('panels.dogAdopt.howHome', { place: home })}
								</li>
								<li>
									<Icon name="walk" size={14} /> {t('panels.dogAdopt.howCome')}
								</li>
								<li>
									<Icon name="paw" size={14} /> {t('panels.dogAdopt.howPet')}
								</li>
								<li>
									<Icon name="sparkle" size={14} /> {t('panels.dogAdopt.howPower')}
								</li>
								<li>
									<Icon name="leaf" size={14} /> {t('panels.dogAdopt.howWildlife')}
								</li>
							</ul>
							<p className="muted small">{t('panels.dogAdopt.oneOfTwo')}</p>
							<div className="lesson-nav">
								<button onClick={() => void later()}>{t('panels.dogAdopt.later')}</button>
								<span className="grow" />
								<button className="on" onClick={() => setStep('choose')}>
									{t('panels.dogAdopt.meet')}
								</button>
							</div>
						</>
					)}

					{step === 'choose' && (
						<>
							<div className="dog-choices">
								{pair.map((b) => (
									<div className="dog-card" key={b.id}>
										<img className="dog-card-art" src={dogSpriteDataUri(b.id) || ''} alt="" />
										<h3>{breedName(b.id)}</h3>
										<p className="small">{t(`panels.dogs.breeds.${b.id}.bredFor`)}</p>
										<div className="dog-power">
											<b>
												<Icon name="sparkle" size={13} /> {t(`panels.dogs.powers.${b.power}.name`)}
											</b>
											<p className="small">{t(`panels.dogs.powers.${b.power}.blurb`)}</p>
										</div>
										<button
											className="on"
											onClick={() => {
												setBreed(b.id);
												setStep('name');
											}}
										>
											{t('panels.dogAdopt.choose', { breed: breedName(b.id) })}
										</button>
									</div>
								))}
							</div>
							<div className="lesson-nav">
								<button onClick={() => setStep('intro')}>{t('panels.lesson.back')}</button>
								<span className="grow" />
								<button onClick={() => void later()}>{t('panels.dogAdopt.later')}</button>
							</div>
						</>
					)}

					{step === 'name' && chosen && (
						<>
							<div className="dog-pair-art">
								<img src={dogSpriteDataUri(chosen.id) || ''} alt="" />
							</div>
							<label className="dog-name-field">
								<span>{t('panels.dogAdopt.nameLabel', { breed: breedName(chosen.id) })}</span>
								<input
									type="text"
									value={name}
									maxLength={DOG_NAME_MAX * 2}
									placeholder={breedName(chosen.id)}
									autoComplete="off"
									onChange={(e) => setName(e.target.value)}
								/>
							</label>
							<p className="muted small">{t('panels.dogAdopt.nameNote')}</p>
							<p className="small">{t('panels.dogAdopt.forGood', { breed: breedName(chosen.id) })}</p>
							<div className="lesson-nav">
								<button onClick={() => setStep('choose')}>{t('panels.lesson.back')}</button>
								<span className="grow" />
								<button
									className="on"
									disabled={saving}
									onClick={() => {
										setSaving(true);
										void adoptDog(biome, chosen.id, name).then((ok) => {
											setSaving(false);
											if (ok) setStep('done');
										});
									}}
								>
									{t('panels.dogAdopt.adopt', { name: finalName })}
								</button>
							</div>
						</>
					)}

					{step === 'done' && chosen && (
						<>
							<div className="dog-pair-art">
								<img src={dogSpriteDataUri(chosen.id) || ''} alt="" />
							</div>
							<p>{t('panels.dogAdopt.doneHome', { name: finalName, place: home })}</p>
							<div className="dog-power">
								<b>
									<Icon name="sparkle" size={13} /> {t(`panels.dogs.powers.${chosen.power}.name`)}
								</b>
								<p className="small">{t(`panels.dogs.powers.${chosen.power}.blurb`)}</p>
							</div>
							<p className="muted small">{t('panels.dogAdopt.doneHow', { name: finalName })}</p>
							<div className="lesson-nav">
								<span className="grow" />
								<button className="on" onClick={close}>
									{t('panels.lesson.done')}
								</button>
							</div>
						</>
					)}
				</div>
			</div>
		</div>
	);
}
