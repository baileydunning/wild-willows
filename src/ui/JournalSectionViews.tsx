import { useGame } from '../state';
import { useI18n } from '../i18n/react';
import { Icon, ObjectIcon } from './icons';
import { TierPips } from './Station';
import { STATION_BIOMES, SPECIMENS, specimenById, type StationBiome } from '../structures';
import { LIVE_STATIONS, STATIONS, fixturesAddedAt, stationTier } from '../stations';
import type { GameData } from '../types';
import { LESSONS, lessonTier, lessonsDone } from '../lessons';
import { LessonRunner } from './Lesson';
import { useState } from 'react';
import { DOG_BIOMES, DOG_SOURCES, breedById, breedsIn, dogsUnlocked, type DogBreedDef } from '../dogs';
import { dogSpriteDataUri, stationSpriteDataUri } from '../game/sprites';
import { getDogName } from '../dogNames';

// The journal's sections other than Animals (src/ui/journalSections.ts lists
// them). Each one is a list, and picking an entry opens it in place; the open
// entry is a stop on the journal's history trail, so Back returns to the list.
//
// Everything here is for reading. Stations are built at the sign beside their
// door and the home from its own menu, and specimens are sketched by walking up
// to them, so the journal shows the record and says where the doing happens.

const TRACK_ORDER = ['space', 'comfort', 'decor', 'light'];

const stationName = (t: (k: string, v?: any) => string, b: string) => t(`panels.stations.${b}.name`);

function biomeName(data: GameData, content: (...a: any[]) => string, id: string) {
	const b = data.biomes.find((bb) => bb.id === id);
	return b ? content('biome', b.id, 'name', b.name) : id;
}

/** The live stations in the order the biomes open, which is the order players meet them. */
function stationsInOrder(data: GameData): StationBiome[] {
	const order = new Map(data.biomes.map((b) => [b.id, b.order]));
	return STATION_BIOMES.filter((b) => LIVE_STATIONS.includes(b)).sort(
		(a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0),
	);
}

/**
 * Stations: the home first (ARCHITECTURE.md, "The home is not a tiered
 * station"), then each biome's station with its tier. Picking a station opens
 * its record: what it looks like now, when each tier went up, and what is
 * inside.
 */
export function StationsSection({ item, open }: { item?: string; open: (item?: string) => void }) {
	const { data, state, setPanel } = useGame();
	const { t, content } = useI18n();
	if (!data || !state) return null;
	const player = state.player;
	const unlocked = player.unlockedBiomes || [];

	const picked = item && (LIVE_STATIONS as readonly string[]).includes(item) ? (item as StationBiome) : null;
	if (picked && unlocked.includes(picked)) return <StationRecord biome={picked} back={() => open()} />;

	const home = player.home || { style: 'cabin', space: 1, comfort: 1, decor: 1, light: 1, styleLocked: false };
	const tracks = data.homeTracks || {};
	const style = data.homeStyles?.[home.style];

	return (
		<div className="journal-section">
			<p className="muted small">{t('panels.journalStations.intro')}</p>
			<div className="entry-list">
				<button className="journal-card" onClick={() => setPanel('home')}>
					<ObjectIcon shape={home.styleLocked ? `house-${home.style}` : 'trailtent'} size={44} />
					<div className="grow">
						<b>{home.styleLocked && style ? style.name : t('panels.journalStations.tent')}</b>
						<div className="muted small">
							{TRACK_ORDER.filter((k) => tracks[k])
								.map((k) =>
									t('panels.journalStations.track', {
										name: tracks[k].name,
										level: (home as any)[k] || 1,
										max: tracks[k].levels.length,
									}),
								)
								.join(' · ')}
						</div>
						<div className="muted small">{t('panels.journalStations.homeOpens')}</div>
					</div>
				</button>
				{stationsInOrder(data).map((b) => {
					const open_ = unlocked.includes(b);
					const tier = stationTier(player, b);
					const where = biomeName(data, content, b);
					if (!open_)
						return (
							<div className="journal-card journal-card-locked" key={b}>
								<Icon name="lock" size={20} />
								<div className="grow">
									<b>{stationName(t, b)}</b>
									<div className="muted small">{t('panels.journalStations.opensWith', { biome: where })}</div>
								</div>
							</div>
						);
					return (
						<button
							className="journal-card"
							key={b}
							onClick={() => open(b)}
							aria-label={`${stationName(t, b)}, ${t(`panels.station.tierName.${tier}`)}`}
						>
							<img className="journal-card-art" src={stationSpriteDataUri(`station-${b}-${tier}`) || ''} alt="" />
							<div className="grow">
								<b>{stationName(t, b)}</b>
								<div className="small">
									<TierPips tier={tier} /> {t(`panels.station.tierName.${tier}`)}
								</div>
								<div className="muted small">{where}</div>
							</div>
						</button>
					);
				})}
			</div>
		</div>
	);
}

/** One station's record in the journal. */
function StationRecord({ biome, back }: { biome: StationBiome; back: () => void }) {
	const { data, state } = useGame();
	const { t, content } = useI18n();
	if (!data || !state) return null;
	const tier = stationTier(state.player, biome);
	const history = state.player.stationHistory?.[biome] || {};
	const fixtures = STATIONS[biome].tiers
		.filter((td) => td.tier <= tier)
		.flatMap((td) => fixturesAddedAt(biome, td.tier));
	return (
		<div className="journal-section">
			<button className="link" onClick={back}>
				← {t('panels.journalStations.all')}
			</button>
			<div className="station-head">
				<img className="station-art" src={stationSpriteDataUri(`station-${biome}-${tier}`) || ''} alt="" />
				<div>
					<h3 className="station-tier">{stationName(t, biome)}</h3>
					<div className="small">
						<TierPips tier={tier} />{' '}
						{t('panels.station.tierLine', { tier, name: t(`panels.station.tierName.${tier}`) })}
					</div>
					<div className="muted small">{biomeName(data, content, biome)}</div>
				</div>
			</div>
			<p>{t(`panels.stations.${biome}.tiers.${tier}`)}</p>
			{[2, 3]
				.filter((n) => history[n])
				.map((n) => (
					<p className="muted small" key={n}>
						{t('panels.journalStations.built', {
							tier: n,
							date: new Date(history[n]).toLocaleDateString(),
						})}
					</p>
				))}
			<h3>{t('panels.station.insideNow')}</h3>
			<ul className="station-fixtures journal-fixtures">
				{fixtures.map((f) => (
					<li key={f.id}>
						<ObjectIcon shape={f.shape} size={26} />
						<div className="grow">
							<b>{t(`panels.stations.fixtures.${f.id}.name`)}</b>
							<div className="muted small">{t(`panels.stations.fixtures.${f.id}.blurb`)}</div>
						</div>
					</li>
				))}
			</ul>
			<p className="muted small">
				{tier < 3
					? t('panels.journalStations.buildAtSign')
					: t('panels.station.maxed', { name: stationName(t, biome) })}
			</p>
		</div>
	);
}

/**
 * Notebook: the specimens sketched in the east zones, biome by biome. A
 * specimen not yet sketched keeps its name to itself (finding it is the point)
 * and says only which biome it is in. Picking a sketched one opens its note.
 */
export function NotebookSection({ item, open }: { item?: string; open: (item?: string) => void }) {
	const { data, state } = useGame();
	const { t, content } = useI18n();
	if (!data || !state) return null;
	const sketched = new Set(state.player.found?.specimens || []);
	const unlocked = state.player.unlockedBiomes || [];

	const picked = item ? specimenById(item) : undefined;
	if (picked && sketched.has(picked.id)) {
		const base = `narrative.specimens.${picked.id}`;
		return (
			<div className="journal-section">
				<button className="link" onClick={() => open()}>
					← {t('panels.journalNotebook.all')}
				</button>
				<div className="finds-detail">
					<Icon name="leaf" size={44} />
					<h3 className="finds-detail-name">{t(`${base}.name`)}</h3>
					<p className="finds-detail-meta">{biomeName(data, content, picked.area)}</p>
					<div className="finds-fieldnote">
						<p>{t(`${base}.text`)}</p>
						<a className="finds-source" href={picked.source.url} target="_blank" rel="noopener noreferrer">
							{t('panels.discovery.source')}: {picked.source.name}
						</a>
					</div>
				</div>
			</div>
		);
	}

	const order = new Map(data.biomes.map((b) => [b.id, b.order]));
	const areas = [...new Set(SPECIMENS.map((s) => s.area))].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
	return (
		<div className="journal-section">
			<p className="muted small">{t('panels.journalNotebook.intro')}</p>
			{areas.map((area) => {
				const here = SPECIMENS.filter((s) => s.area === area);
				const done = here.filter((s) => sketched.has(s.id)).length;
				const where = biomeName(data, content, area);
				return (
					<div key={area}>
						<h3>
							{where}{' '}
							<span className="guide-count">
								({done}/{here.length})
							</span>
						</h3>
						{!unlocked.includes(area) ? (
							<p className="muted small">
								<Icon name="lock" size={11} /> {t('panels.journalNotebook.locked', { biome: where })}
							</p>
						) : (
							<ul className="station-fixtures">
								{here.map((s) =>
									sketched.has(s.id) ? (
										<li key={s.id}>
											<Icon name="leaf" size={14} />
											<button className="link" onClick={() => open(s.id)}>
												{t(`narrative.specimens.${s.id}.name`)}
											</button>
										</li>
									) : (
										<li key={s.id} className="muted small">
											<Icon name="leaf" size={14} /> {t('panels.journalNotebook.notYet')}
										</li>
									),
								)}
							</ul>
						)}
					</div>
				);
			})}
		</div>
	);
}

/**
 * Lessons: every lesson written so far, station by station. A finished one opens
 * to its takeaway and can be gone through again here. An unfinished one says
 * where it is, because lessons are done at the station's fixtures; the journal
 * keeps what you learned rather than standing in for the visit.
 */
export function LessonsSection({ item, open }: { item?: string; open: (item?: string) => void }) {
	const { data, state } = useGame();
	const { t } = useI18n();
	const [again, setAgain] = useState<string | null>(null);
	if (!data || !state) return null;
	const done = lessonsDone(state.player);
	const unlocked = state.player.unlockedBiomes || [];
	const name = (id: string) => t(`panels.stations.fixtures.${id}.name`);

	const picked = item && done[item] ? LESSONS.find((l) => l.id === item) : undefined;
	if (picked) {
		return (
			<div className="journal-section">
				<button
					className="link"
					onClick={() => {
						setAgain(null);
						open();
					}}
				>
					← {t('panels.journalLessons.all')}
				</button>
				<h3>{name(picked.id)}</h3>
				{again === picked.id ? (
					<LessonRunner id={picked.id} onFinish={() => setAgain(null)} />
				) : (
					<div className="lesson lesson-takeaway">
						<p className="muted small">
							{stationName(t, picked.biome)} ·{' '}
							{t('panels.lesson.finished', { date: new Date(done[picked.id]).toLocaleDateString() })}
						</p>
						<h3>{t('panels.lesson.takeawayTitle')}</h3>
						<p>{t(`narrative.lessons.${picked.id}.takeaway`)}</p>
						<div className="lesson-nav">
							<button onClick={() => setAgain(picked.id)}>{t('panels.lesson.again')}</button>
						</div>
					</div>
				)}
			</div>
		);
	}

	const biomes = stationsInOrder(data).filter((b) => LESSONS.some((l) => l.biome === b));
	return (
		<div className="journal-section">
			<p className="muted small">{t('panels.journalLessons.intro')}</p>
			{biomes.map((b) => {
				const here = LESSONS.filter((l) => l.biome === b).sort((x, y) => lessonTier(x.id) - lessonTier(y.id));
				const count = here.filter((l) => done[l.id]).length;
				return (
					<div key={b}>
						<h3>
							{stationName(t, b)}{' '}
							<span className="guide-count">
								({count}/{here.length})
							</span>
						</h3>
						<ul className="station-fixtures">
							{here.map((l) => (
								<li key={l.id} className={done[l.id] ? '' : 'muted'}>
									<Icon name={done[l.id] ? 'check' : 'journal'} size={14} />
									{done[l.id] ? (
										<button className="link" onClick={() => open(l.id)}>
											{name(l.id)}
										</button>
									) : (
										<span>
											{name(l.id)}{' '}
											<span className="small">
												{unlocked.includes(b)
													? t('panels.journalLessons.notYet', {
															station: stationName(t, b),
															tier: lessonTier(l.id),
														})
													: t('panels.journalLessons.notOpen', { station: stationName(t, b) })}
											</span>
										</span>
									)}
								</li>
							))}
						</ul>
					</div>
				);
			})}
		</div>
	);
}

/**
 * Flora: every plant that can be grown, biome by biome, with the ones grown at
 * least once opened up. A grown plant opens to its description, where it grows,
 * when it was first planted, and the animals that need it. Animals not back yet
 * are counted, not named, the same as everywhere else in the journal.
 *
 * A plant that grows in two biomes is listed under both, and counts once in the
 * section's total.
 */
export function FloraSection({ item, open }: { item?: string; open: (item?: string) => void }) {
	const { data, state } = useGame();
	const { t, content } = useI18n();
	if (!data || !state) return null;
	const grown = state.player.found?.flora || {};
	const unlocked = state.player.unlockedBiomes || [];
	const plants = data.habitatObjects.filter((o) => o.plantable);
	const plantName = (o: (typeof plants)[number]) => content('habitatObject', o.id, 'name', o.name);

	const picked = item && grown[item] ? plants.find((o) => o.id === item) : undefined;
	if (picked) {
		const back = new Set(state.discoveries.map((d) => d.animalId));
		const needers = data.animals.filter((a) => a.requirements?.objects?.[picked.id]);
		const known = needers.filter((a) => back.has(a.id));
		const unknown = needers.length - known.length;
		return (
			<div className="journal-section">
				<button className="link" onClick={() => open()}>
					← {t('panels.journalFlora.all')}
				</button>
				<div className="station-head">
					<ObjectIcon shape={picked.shape} color={picked.color} size={64} />
					<div>
						<h3 className="station-tier">{plantName(picked)}</h3>
						<div className="muted small">
							{(picked.biomes || []).map((b) => biomeName(data, content, b)).join(' · ')}
						</div>
						<div className="muted small">
							{t('panels.journalFlora.firstGrown', { date: new Date(grown[picked.id]).toLocaleDateString() })}
						</div>
					</div>
				</div>
				<p>{content('habitatObject', picked.id, 'description', picked.description || '')}</p>
				<h3>{t('panels.journalFlora.neededBy')}</h3>
				{needers.length === 0 ? (
					<p className="muted small">{t('panels.journalFlora.neededByNone')}</p>
				) : (
					<ul className="station-fixtures">
						{known.map((a) => (
							<li key={a.id}>
								<Icon name="paw" size={14} /> {content('animal', a.id, 'name', a.name)}
							</li>
						))}
						{unknown > 0 && (
							<li className="muted small">
								<Icon name="paw" size={14} /> {t('panels.journalFlora.notBack', { count: unknown })}
							</li>
						)}
					</ul>
				)}
			</div>
		);
	}

	const biomes = [...data.biomes].sort((a, b) => a.order - b.order);
	return (
		<div className="journal-section">
			<p className="muted small">{t('panels.journalFlora.intro')}</p>
			{biomes.map((b) => {
				const here = plants.filter((o) => (o.biomes || []).includes(b.id));
				if (!here.length) return null;
				const done = here.filter((o) => grown[o.id]).length;
				const where = content('biome', b.id, 'name', b.name);
				return (
					<div key={b.id}>
						<h3>
							{where}{' '}
							<span className="guide-count">
								({done}/{here.length})
							</span>
						</h3>
						{!unlocked.includes(b.id) ? (
							<p className="muted small">
								<Icon name="lock" size={11} /> {t('panels.journalFlora.locked', { biome: where })}
							</p>
						) : (
							<ul className="station-fixtures">
								{here.map((o) =>
									grown[o.id] ? (
										<li key={o.id}>
											<ObjectIcon shape={o.shape} color={o.color} size={22} />
											<button className="link" onClick={() => open(o.id)}>
												{plantName(o)}
											</button>
										</li>
									) : (
										<li key={o.id} className="muted small">
											<ObjectIcon shape={o.shape} color={o.color} size={22} /> {plantName(o)} ·{' '}
											{t('panels.journalFlora.notYet')}
										</li>
									),
								)}
							</ul>
						)}
					</div>
				);
			})}
		</div>
	);
}

/** Where a biome's pair of dogs waits to be met: the house for the meadow, its station otherwise. */
function dogPlace(t: (k: string, v?: any) => string, biome: string) {
	return biome === 'meadow' ? t('panels.dogAdopt.atHouse') : stationName(t, biome);
}

/**
 * Dogs: the twelve breeds in biome pairs. A pair can be read about once it has
 * been met, whichever of the two the player took home, so the journal teaches
 * both. Each breed's entry is checked against the pages in DOG_SOURCES and
 * lists them.
 */
export function DogsSection({ item, open }: { item?: string; open: (item?: string) => void }) {
	const { data, state, openDogMenu, openDogAdoption } = useGame();
	const { t, content } = useI18n();
	if (!data || !state) return null;
	const player = state.player;
	const pid = player.id || '';
	const owned = player.dogs || {};

	const picked = item ? breedById(item) : undefined;
	if (picked && dogsUnlocked(player, picked.biome)) {
		return (
			<DogRecord
				breed={picked}
				mine={owned[picked.biome]?.breed === picked.id ? owned[picked.biome] : undefined}
				pairTaken={!!owned[picked.biome]}
				name={getDogName(pid, picked.biome)}
				back={() => open()}
				openMenu={() => openDogMenu(picked.biome)}
			/>
		);
	}

	return (
		<div className="journal-section">
			<p className="muted small">{t('panels.journalDogs.intro')}</p>
			{DOG_BIOMES.map((biome) => {
				const pair = breedsIn(biome);
				const met = dogsUnlocked(player, biome);
				const mine = owned[biome];
				return (
					<div key={biome}>
						<h3>{biomeName(data, content, biome)}</h3>
						{!met ? (
							<p className="muted small">
								<Icon name="lock" size={11} />{' '}
								{biome === 'meadow'
									? t('panels.journalDogs.milestoneHouse')
									: t('panels.journalDogs.milestoneStation', { station: stationName(t, biome) })}
							</p>
						) : (
							<>
								<ul className="station-fixtures">
									{pair.map((b) => (
										<li key={b.id}>
											<img className="dog-journal-art" src={dogSpriteDataUri(b.id) || ''} alt="" />
											<button className="link" onClick={() => open(b.id)}>
												{t(`panels.dogs.breeds.${b.id}.name`)}
											</button>
											{mine?.breed === b.id && (
												<span className="muted small">
													{' · '}
													{getDogName(pid, biome) || t('panels.journalDogs.yourDog')}
												</span>
											)}
										</li>
									))}
								</ul>
								{!mine && (
									<p className="small">
										{t('panels.journalDogs.waiting')}{' '}
										<button className="link" onClick={() => openDogAdoption(biome)}>
											{t('panels.dogAdopt.meetButton')}
										</button>
									</p>
								)}
							</>
						)}
					</div>
				);
			})}
		</div>
	);
}

function DogRecord({
	breed,
	mine,
	pairTaken,
	name,
	back,
	openMenu,
}: {
	breed: DogBreedDef;
	mine?: { breed: string; adoptedAt?: number };
	/** A dog of this pair has been adopted, this one or the other. */
	pairTaken?: boolean;
	name: string | null;
	back: () => void;
	openMenu: () => void;
}) {
	const { t } = useI18n();
	const k = `panels.dogs.breeds.${breed.id}`;
	const breedName = t(`${k}.name`);
	const shown = name || breedName;
	return (
		<div className="journal-section">
			<button className="link" onClick={back}>
				← {t('panels.journalDogs.all')}
			</button>
			<div className="station-head">
				<img className="dog-journal-art dog-journal-art-big" src={dogSpriteDataUri(breed.id) || ''} alt="" />
				<div>
					<h3 className="station-tier">{breedName}</h3>
					{mine ? (
						<div className="small">
							{mine.adoptedAt
								? t('panels.journalDogs.yours', {
										name: shown,
										date: new Date(mine.adoptedAt).toLocaleDateString(),
									})
								: t('panels.journalDogs.yoursNoDate', { name: shown })}
						</div>
					) : null}
					{/* Where it is: yours lives at the house or station; one still to choose
					    waits there; the one of a pair you did not take is not anywhere. */}
					{mine ? (
						<div className="muted small">
							{t('panels.journalDogs.lives', { name: shown, place: dogPlace(t, breed.biome) })}
						</div>
					) : !pairTaken ? (
						<div className="muted small">{t('panels.journalDogs.waitsAt', { place: dogPlace(t, breed.biome) })}</div>
					) : null}
				</div>
			</div>
			<dl className="dog-facts">
				<dt>{t('panels.journalDogs.origin')}</dt>
				<dd>{t(`${k}.origin`)}</dd>
				<dt>{t('panels.journalDogs.bredFor')}</dt>
				<dd>{t(`${k}.bredFor`)}</dd>
				<dt>{t('panels.journalDogs.size')}</dt>
				<dd>
					{t(`${k}.size`)}
					<div className="muted small">{t('panels.journalDogs.sizeNote')}</div>
				</dd>
				<dt>{t('panels.journalDogs.fact')}</dt>
				<dd>{t(`${k}.fact`)}</dd>
			</dl>
			<div className="dog-power">
				<strong>
					{t('panels.journalDogs.power')}: {t(`panels.dogs.powers.${breed.power}.name`)}
				</strong>
				<p className="small">{t(`panels.dogs.powers.${breed.power}.blurb`)}</p>
			</div>
			{mine && (
				<p>
					<button className="btn" onClick={openMenu}>
						{t('panels.journalDogs.openMenu', { name: shown })}
					</button>
				</p>
			)}
			<h3>{t('panels.journalDogs.sources')}</h3>
			<ul className="dog-sources small">
				{(DOG_SOURCES[breed.id] || []).map((src) => (
					<li key={src.url}>
						<a href={src.url} target="_blank" rel="noopener noreferrer">
							{src.name}
						</a>
					</li>
				))}
			</ul>
		</div>
	);
}
