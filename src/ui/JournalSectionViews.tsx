import { useGame } from '../state';
import { useI18n } from '../i18n/react';
import { Icon, ObjectIcon } from './icons';
import { STATION_BIOMES, SPECIMENS, specimenById, type StationBiome } from '../structures';
import { LIVE_STATIONS, STATIONS, fixturesAddedAt, stationTier } from '../stations';
import type { GameData } from '../types';
import { LESSONS, lessonTier, lessonsDone } from '../lessons';
import { LessonRunner } from './Lesson';
import { useState, type ReactNode } from 'react';
import { DOG_BIOMES, DOG_SOURCES, breedById, breedsIn, dogsUnlocked, type DogBreedDef } from '../dogs';
import { dogPortraitDataUri, dogSpriteDataUri, stationSpriteDataUri } from '../game/sprites';
import { getDogName } from '../dogNames';

// The journal's sections other than Animals (src/ui/journalSections.ts lists
// them). Each one is a list, and picking an entry opens it in place; the open
// entry is a stop on the journal's history trail, so Back returns to the list.
//
// Everything here is for reading. Stations are built at the sign beside their
// door and the home from its own menu, and specimens are sketched by walking up
// to them, so the journal shows the record and says where the doing happens.

const TRACK_ORDER = ['space', 'comfort', 'decor', 'light'];

/**
 * One square in a journal grid: its picture over its name. A tile with nothing
 * to open is drawn as the picture's silhouette with no name at all, so what is
 * still to find stays a surprise and the grid shows only how many are left.
 */
function Tile({
	art,
	name,
	sub,
	onClick,
	hidden,
	badge,
}: {
	art: ReactNode;
	name?: string;
	sub?: ReactNode;
	onClick?: () => void;
	hidden?: boolean;
	badge?: ReactNode;
}) {
	const inner = (
		<>
			<span className="journal-tile-art">
				{art}
				{badge && <span className="journal-tile-badge">{badge}</span>}
			</span>
			{!hidden && name && <span className="journal-tile-name">{name}</span>}
			{!hidden && sub && <span className="journal-tile-sub muted small">{sub}</span>}
		</>
	);
	if (hidden)
		return (
			<li className="journal-tile journal-tile-hidden" aria-label="?">
				{inner}
			</li>
		);
	return (
		<li className="journal-tile">
			{onClick ? (
				<button className="journal-tile-btn" onClick={onClick}>
					{inner}
				</button>
			) : (
				<div className="journal-tile-btn">{inner}</div>
			)}
		</li>
	);
}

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
	const { data, state } = useGame();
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
				<div className="journal-card">
					<ObjectIcon shape={home.styleLocked ? `house-${home.style}` : 'trailtent'} size={44} />
					<div className="grow">
						<b>{home.styleLocked && style ? style.name : t('panels.journalStations.tent')}</b>
						<div className="muted small">
							{TRACK_ORDER.filter((k) => tracks[k])
								.map((k) =>
									t('panels.journalStations.track', {
										name: tracks[k].name,
										level: (home as any)[k] || 1,
									}),
								)
								.join(' · ')}
						</div>
					</div>
				</div>
				{stationsInOrder(data)
					.filter((b) => unlocked.includes(b))
					.map((b) => {
						const tier = stationTier(player, b);
						const where = biomeName(data, content, b);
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
									<div className="small">{t(`panels.station.tierName.${tier}`)}</div>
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
			<p className="muted small">{t('panels.journalStations.buildAtSign')}</p>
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
							<ul className="journal-grid">
								{here.map((s) =>
									sketched.has(s.id) ? (
										<Tile
											key={s.id}
											art={<Icon name="leaf" size={34} />}
											name={t(`narrative.specimens.${s.id}.name`)}
											onClick={() => open(s.id)}
										/>
									) : (
										<Tile key={s.id} hidden art={<Icon name="leaf" size={34} />} />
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

	// Only lessons a station already holds are listed: what a higher tier adds is
	// found by building it, not read about here first.
	const biomes = stationsInOrder(data).filter((b) => unlocked.includes(b));
	const available = (b: StationBiome) =>
		LESSONS.filter((l) => l.biome === b && lessonTier(l.id) <= stationTier(state.player, b)).sort(
			(x, y) => lessonTier(x.id) - lessonTier(y.id),
		);
	const any = biomes.some((b) => available(b).length);
	return (
		<div className="journal-section">
			<p className="muted small">{t('panels.journalLessons.intro')}</p>
			{!any && <p className="muted small">{t('panels.journalLessons.none')}</p>}
			{biomes.map((b) => {
				const here = available(b);
				if (!here.length) return null;
				return (
					<div key={b}>
						<h3>{stationName(t, b)}</h3>
						<ul className="journal-grid">
							{here.map((l) => {
								const shape = STATIONS[b].tiers.flatMap((td) => td.fixtures).find((f) => f.id === l.id)?.shape;
								return done[l.id] ? (
									<Tile
										key={l.id}
										art={<ObjectIcon shape={shape} size={44} />}
										name={name(l.id)}
										onClick={() => open(l.id)}
										badge={<Icon name="check" size={12} />}
									/>
								) : (
									// Waiting at the station: named, so you know what to look for,
									// but greyed until you have done it there.
									<Tile
										key={l.id}
										art={<ObjectIcon shape={shape} size={44} className="journal-tile-dim" />}
										name={name(l.id)}
									/>
								);
							})}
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
							<ul className="journal-grid">
								{here.map((o) =>
									grown[o.id] ? (
										<Tile
											key={o.id}
											art={<ObjectIcon shape={o.shape} color={o.color} size={44} />}
											name={plantName(o)}
											onClick={() => open(o.id)}
										/>
									) : (
										<Tile key={o.id} hidden art={<ObjectIcon shape={o.shape} color={o.color} size={44} />} />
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

	// The dogs you have, face first: the quickest answer to "which dogs are mine?"
	const yours = DOG_BIOMES.flatMap((biome) => {
		const b = owned[biome] && breedById(owned[biome].breed);
		return b ? [{ biome, breed: b, name: getDogName(pid, biome) || t(`panels.dogs.breeds.${b.id}.name`) }] : [];
	});

	return (
		<div className="journal-section">
			<p className="muted small">{t('panels.journalDogs.intro')}</p>
			{yours.length > 0 && (
				<>
					<h3>{t('panels.journalDogs.yourDogs')}</h3>
					<ul className="dog-faces">
						{yours.map((d) => (
							<li key={d.biome}>
								<button className="dog-face" onClick={() => open(d.breed.id)}>
									<img className="dog-portrait" src={dogPortraitDataUri(d.breed.id) || ''} alt="" />
									<span className="dog-face-name">{d.name}</span>
									<span className="muted small">{t(`panels.dogs.breeds.${d.breed.id}.name`)}</span>
								</button>
							</li>
						))}
					</ul>
				</>
			)}
			{DOG_BIOMES.filter((biome) => dogsUnlocked(player, biome)).map((biome) => {
				const pair = breedsIn(biome);
				const mine = owned[biome];
				return (
					<div key={biome}>
						<h3>{biomeName(data, content, biome)}</h3>
						<ul className="journal-grid">
							{pair.map((b) => (
								<Tile
									key={b.id}
									art={<img className="dog-portrait" src={dogPortraitDataUri(b.id) || ''} alt="" />}
									name={t(`panels.dogs.breeds.${b.id}.name`)}
									sub={mine?.breed === b.id ? getDogName(pid, biome) || t('panels.journalDogs.yourDog') : undefined}
									badge={mine?.breed === b.id ? <Icon name="paw" size={12} /> : undefined}
									onClick={() => open(b.id)}
								/>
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
				<img className="dog-portrait dog-portrait-big" src={dogPortraitDataUri(breed.id) || ''} alt="" />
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
			<img className="dog-side" src={dogSpriteDataUri(breed.id) || ''} alt="" />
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
