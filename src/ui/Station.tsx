import { useGame } from '../state';
import { useI18n } from '../i18n/react';
import { content as contentOf } from '../i18n';
import { Icon, ObjectIcon, ResourceIcon } from './icons';
import { useLinkedChests } from './Panels';
import { confirmAsync } from './ConfirmDialog';
import { stationSpriteDataUri } from '../game/sprites';
import {
	MAX_STATION_TIER,
	STATIONS,
	fixturesAddedAt,
	gateMet,
	isStationBiome,
	stationTier,
	tierDef,
	type StationBiome,
} from '../stations';
import type { AnimalDef, BiomeState, GameData } from '../types';

/** A resource's display name, localized. */
function resName(data: GameData, id: string): string {
	const r = data.resources.find((rr) => rr.id === id);
	return r ? contentOf('resource', r.id, 'name', r.name) : id;
}
const resColor = (data: GameData, id: string) => data.resources.find((r) => r.id === id)?.color || '#888';

/** The shared shell: a backdrop that closes on click, a head, a body. */
function Shell({
	title,
	icon,
	onClose,
	children,
}: {
	title: string;
	icon: string;
	onClose: () => void;
	children: React.ReactNode;
}) {
	const { t } = useI18n();
	return (
		<div className="panel-backdrop" onClick={onClose}>
			<div className="panel panel-wide" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
				<div className="panel-head">
					<h2>
						<Icon name={icon} size={20} /> {title}
					</h2>
					<button className="icon-btn" onClick={onClose} aria-label={t('panels.common.close')}>
						<Icon name="close" />
					</button>
				</div>
				<div className="panel-body">{children}</div>
			</div>
		</div>
	);
}

/** Tier shown as filled and open pips — shape and count, never color alone. */
function TierPips({ tier }: { tier: number }) {
	const { t } = useI18n();
	return (
		<span className="station-pips" role="img" aria-label={t('panels.station.tierOf', { tier, max: MAX_STATION_TIER })}>
			{Array.from({ length: MAX_STATION_TIER }, (_, i) => (
				<span key={i} className={i < tier ? 'pip pip-on' : 'pip'} aria-hidden="true">
					{i < tier ? '●' : '○'}
				</span>
			))}
		</span>
	);
}

/**
 * A station's menu, opened from the sign beside its door: what tier it is at,
 * what the next tier costs and needs, and what that tier adds. Modeled on the
 * home's upgrade cards, and reading the same basket-plus-linked-chests total for
 * what the caretaker can spend.
 */
export function StationPanel() {
	const { data, state, setPanel, stationView, upgradeStation } = useGame();
	const { t } = useI18n();
	const linked = useLinkedChests();
	if (!data || !state || !stationView || !isStationBiome(stationView.biome)) return null;
	const biome: StationBiome = stationView.biome;

	const name = t(`panels.stations.${biome}.name`);
	const tier = stationTier(state.player, biome);
	const bs: BiomeState | undefined = state.biomeStates.find((b) => b.biomeId === biome);
	const biomeDef = data.biomes.find((b) => b.id === biome);
	const biomeName = biomeDef ? contentOf('biome', biomeDef.id, 'name', biomeDef.name) : biome;
	const avail = (id: string) =>
		(state.player.inventory?.[id] || 0) + linked.reduce((sum, c) => sum + (c.contents?.[id] || 0), 0);
	const history = state.player.stationHistory?.[biome] || {};
	const close = () => setPanel(null);

	const next = tier < MAX_STATION_TIER ? tierDef(biome, tier + 1) : null;
	const mats = next?.materials || {};
	const afford = Object.entries(mats).every(([id, q]) => avail(id) >= q);
	const gateOk = next ? gateMet(next.gate, bs) : false;
	const adds = next ? fixturesAddedAt(biome, next.tier) : [];

	const build = async () => {
		if (!next) return;
		const ok = await confirmAsync(t('panels.station.confirm', { name, tier: next.tier }));
		if (ok) await upgradeStation(biome);
	};

	return (
		<Shell title={name} icon="home" onClose={close}>
			<div className="station-head">
				<img className="station-art" src={stationSpriteDataUri(`station-${biome}-${Math.max(1, tier)}`) || ''} alt="" />
				<div>
					<p className="station-tier">
						<TierPips tier={tier} />{' '}
						{t('panels.station.tierLine', { tier, name: t(`panels.station.tierName.${tier}`) })}
					</p>
					<p className="muted small">{t(`panels.stations.${biome}.tiers.${tier}`)}</p>
					{history[tier] && (
						<p className="muted small">
							{t('panels.station.reached', { date: new Date(history[tier]).toLocaleDateString() })}
						</p>
					)}
				</div>
			</div>

			<h3>{t('panels.station.insideNow')}</h3>
			<ul className="station-fixtures">
				{tierDef(biome, tier).fixtures.map((f) => (
					<li key={f.id}>
						<ObjectIcon shape={f.shape} size={26} /> <b>{t(`panels.stations.fixtures.${f.id}.name`)}</b>{' '}
						<span className="muted small">{t(`panels.stations.fixtures.${f.id}.blurb`)}</span>
					</li>
				))}
			</ul>

			{next ? (
				<div className={`recipe ${gateOk && afford ? '' : 'recipe-off'}`}>
					<div className="grow">
						<b>{t('panels.station.nextTier', { tier: next.tier, name: t(`panels.station.tierName.${next.tier}`) })}</b>
						<p className="muted small">{t(`panels.stations.${biome}.tiers.${next.tier}`)}</p>
						<div className="mats">
							{Object.entries(mats).map(([id, q]) => (
								<span key={id} className={`mat ${avail(id) >= q ? 'mat-ok' : 'mat-no'}`}>
									<ResourceIcon id={id} color={resColor(data, id)} />
									{resName(data, id)} {Math.min(avail(id), q)}/{q}
								</span>
							))}
						</div>
						{next.gate && !gateOk && (
							<div className="small unlock-req">
								<b>{t('panels.station.needs')}</b>{' '}
								{next.gate.animals
									? t('panels.station.gateAnimals', {
											biome: biomeName,
											health: next.gate.minHealth,
											animals: next.gate.animals,
											currentHealth: Math.round(bs?.health || 0),
											currentAnimals: bs?.returnedCount || 0,
										})
									: t('panels.station.gateHealth', {
											biome: biomeName,
											health: next.gate.minHealth,
											currentHealth: Math.round(bs?.health || 0),
										})}
							</div>
						)}
						{adds.length > 0 && (
							<>
								<p className="small">
									<b>{t('panels.station.adds', { tier: next.tier })}</b>
								</p>
								<ul className="station-fixtures">
									{adds.map((f) => (
										<li key={f.id}>
											<ObjectIcon shape={f.shape} size={22} /> {t(`panels.stations.fixtures.${f.id}.name`)}
										</li>
									))}
								</ul>
							</>
						)}
					</div>
					<div className="recipe-actions">
						<button disabled={!gateOk || !afford} onClick={build}>
							{t('panels.station.build', { tier: next.tier })}
						</button>
					</div>
				</div>
			) : (
				<p className="muted">
					<Icon name="sparkle" size={14} /> {t('panels.station.maxed', { name })}
				</p>
			)}
		</Shell>
	);
}

/**
 * One thing inside a station, walked up to and used. Lessons arrive in a later
 * phase of the update; until then a lesson fixture shows what it is. The
 * Observatory's board is a function and works now (ObservationBoard below).
 */
export function StationFixturePanel() {
	const { data, state, setPanel, stationView } = useGame();
	const { t } = useI18n();
	if (!data || !state || !stationView?.fixture || !isStationBiome(stationView.biome)) return null;
	const biome = stationView.biome;
	const tier = Math.max(1, stationTier(state.player, biome));
	const fixture = STATIONS[biome].tiers.flatMap((td) => td.fixtures).find((f) => f.id === stationView.fixture);
	if (!fixture) return null;
	const close = () => setPanel(null);
	const title = t(`panels.stations.fixtures.${fixture.id}.name`);

	return (
		<Shell title={title} icon="leaf" onClose={close}>
			{fixture.id === 'observation-board' ? (
				<ObservationBoard data={data} biomeStates={state.biomeStates} discoveries={state.discoveries} tier={tier} />
			) : (
				<div className="finds-detail">
					<ObjectIcon shape={fixture.shape} size={72} />
					<p>{t(`panels.stations.fixtures.${fixture.id}.blurb`)}</p>
					<p className="muted small">{t('panels.station.lessonSoon')}</p>
				</div>
			)}
		</Shell>
	);
}

/**
 * The Observatory's board (Tier 2): every forest animal that has come back, how
 * settled it is, and what would settle it further. From Tier 3 it also lists the
 * forest animals still to return, nearest first, with how many of their needs
 * are already met — read from the biome's own counts (BiomeState.objectCounts),
 * because the snapshot inside a station carries no forest placements.
 *
 * Deliberately not field signs: those are the Board of Finds' to tell.
 */
function ObservationBoard({
	data,
	biomeStates,
	discoveries,
	tier,
}: {
	data: GameData;
	biomeStates: BiomeState[];
	discoveries: { animalId: string; comfort: number }[];
	tier: number;
}) {
	const { t, content } = useI18n();
	const forest = data.animals.filter((a) => a.biome === 'forest');
	const bs = biomeStates.find((b) => b.biomeId === 'forest');
	const counts: Record<string, number> = (bs as any)?.objectCounts || {};
	const returnedIds = new Set(discoveries.map((d) => d.animalId));
	const objName = (id: string) => {
		const o = data.habitatObjects.find((oo) => oo.id === id);
		return o ? content('habitatObject', o.id, 'name', o.name) : id;
	};
	const animalName = (a: AnimalDef) => content('animal', a.id, 'name', a.name);

	const back = forest
		.map((a) => ({ a, d: discoveries.find((d) => d.animalId === a.id) }))
		.filter((x): x is { a: AnimalDef; d: { animalId: string; comfort: number } } => !!x.d)
		.sort((x, y) => x.d.comfort - y.d.comfort);

	// Needs met for an animal still to come: each required object counted on the
	// ground, the biome's health, and any animals it waits on.
	const needs = (a: AnimalDef) => {
		const req: any = a.requirements || {};
		let total = 0;
		let met = 0;
		for (const [id, n] of Object.entries((req.objects || {}) as Record<string, number>)) {
			total++;
			if ((counts[id] || 0) >= n) met++;
		}
		if (typeof req.minHealth === 'number') {
			total++;
			if ((bs?.health || 0) >= req.minHealth) met++;
		}
		for (const id of (req.animals || []) as string[]) {
			total++;
			if (returnedIds.has(id)) met++;
		}
		return { met, total };
	};
	const toCome = forest
		.filter((a) => !returnedIds.has(a.id))
		.map((a) => ({ a, n: needs(a) }))
		.sort((x, y) => y.n.met / Math.max(1, y.n.total) - x.n.met / Math.max(1, x.n.total));

	if (tier < 2) return <p className="muted">{t('panels.observationBoard.locked')}</p>;

	return (
		<div className="observation-board">
			<p className="muted small">{t('panels.observationBoard.intro')}</p>
			{back.length === 0 ? (
				<p className="muted">{t('panels.observationBoard.empty')}</p>
			) : (
				<ul className="station-fixtures">
					{back.map(({ a, d }) => {
						const wants = Object.keys(a.requirements?.objects || {});
						return (
							<li key={a.id}>
								<b>{animalName(a)}</b>{' '}
								<span className="small">
									{t('panels.observationBoard.comfort', { comfort: Math.round(d.comfort) })}
								</span>
								{d.comfort < 90 && wants.length > 0 && (
									<div className="muted small">
										{t('panels.observationBoard.raise', { items: wants.map(objName).join(', ') })}
									</div>
								)}
							</li>
						);
					})}
				</ul>
			)}
			{tier >= 3 && toCome.length > 0 && (
				<>
					<h3>{t('panels.observationBoard.almostTitle')}</h3>
					<ul className="station-fixtures">
						{toCome.map(({ a, n }) => (
							<li key={a.id}>
								<b>{animalName(a)}</b>{' '}
								<span className="muted small">
									{t('panels.observationBoard.almost', { met: n.met, total: n.total })}
								</span>
							</li>
						))}
					</ul>
				</>
			)}
		</div>
	);
}
