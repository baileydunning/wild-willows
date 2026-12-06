import { useEffect, useRef, useState } from 'react';
import { bridge } from '../game/bridge';
import { animalSpriteDataUri } from '../game/sprites';
import { useGame } from '../state';
import { useI18n } from '../i18n/react';
import { habitatReport, type AnimalProgress } from '../habitatProgress';
import { journalNav } from './journalNav';
import { Icon } from './icons';

const SHOW_MS = 9000;
const MAX_ROWS = 3;

/**
 * A short card after placing habitat: which animals of this area it helps and
 * how close each one is. Playtesters placed patches and saw nothing happen, with
 * no way to tell whether they were close or on the wrong track. Animals not met
 * yet stay unnamed (silhouette and kind), the same way the field guide shows them.
 */
export function HabitatProgress() {
	const { data, state, panel, setPanel } = useGame();
	const { t, content } = useI18n();
	const [shown, setShown] = useState<{ objectId: string; area: string; justBack: string[]; key: number } | null>(null);
	const hover = useRef(false);
	const timer = useRef(0);

	const arm = () => {
		window.clearTimeout(timer.current);
		timer.current = window.setTimeout(() => {
			if (hover.current) arm();
			else setShown(null);
		}, SHOW_MS);
	};

	useEffect(
		() =>
			bridge.on('habitat-placed', (p: { objectId: string; area: string; justBack?: string[] }) => {
				setShown({ objectId: p.objectId, area: p.area, justBack: p.justBack || [], key: Date.now() });
				arm();
			}),
		[],
	);
	useEffect(() => () => window.clearTimeout(timer.current), []);

	if (!shown || !data || !state || panel) return null;
	// Only the area you are standing in, and only real outdoor areas.
	if (state.player.area !== shown.area || !data.biomes.some((b) => b.id === shown.area)) return null;
	const def = data.habitatObjects.find((o) => o.id === shown.objectId);
	if (!def) return null;
	// An animal this placement just brought home has its own welcome; it is not
	// "already back" news on top of that.
	const report = habitatReport(data, state, shown.objectId, shown.area, shown.justBack);
	if (!report.helps.length && !report.comforts) return null;

	const objectName = content('habitatObject', def.id, 'name', def.name);
	const seen = new Set(state.discoveries.map((d) => d.animalId));
	const rows = report.helps.slice(0, MAX_ROWS);
	const more = report.helps.length - rows.length;
	const growing = (def.growSeconds || 0) > 0;

	const status = (p: AnimalProgress) => {
		if (!p.ready) return t('app.habitat.needs', { met: p.met, total: p.total });
		if (p.waitingOnFirst) return t('app.habitat.afterFirst');
		if (p.skyGated) return t('app.habitat.readySky');
		return t('app.habitat.ready');
	};

	return (
		<div
			className="habitat-progress"
			role="status"
			key={shown.key}
			onMouseEnter={() => {
				hover.current = true;
			}}
			onMouseLeave={() => {
				hover.current = false;
			}}
		>
			<div className="habitat-progress-head">
				<b>{t('app.habitat.title', { name: objectName })}</b>
				<button
					className="toast-close"
					onClick={() => setShown(null)}
					title={t('app.common.dismiss')}
					aria-label={t('app.common.dismissMessage')}
				>
					<Icon name="close" size={13} />
				</button>
			</div>
			{growing && <p className="habitat-progress-note">{t('app.habitat.growing')}</p>}
			<ul>
				{rows.map((p) => {
					const known = seen.has(p.animal.id);
					const kind = content('animal', p.animal.id, 'kind', p.animal.kind);
					const name = known
						? content('animal', p.animal.id, 'name', p.animal.name)
						: t('app.habitat.unknown', { kind });
					return (
						<li key={p.animal.id} className={p.ready ? 'ready' : ''}>
							<img
								className="habitat-progress-thumb"
								src={animalSpriteDataUri(p.animal.id, p.animal.kind, { silhouette: !known })}
								alt=""
							/>
							<span className="habitat-progress-body">
								<span className="habitat-progress-name">{name}</span>
								<span className="habitat-progress-bar" aria-hidden="true">
									<span style={{ width: `${(100 * p.met) / Math.max(1, p.total)}%` }} />
								</span>
								<span className="habitat-progress-status">{status(p)}</span>
							</span>
						</li>
					);
				})}
			</ul>
			{more > 0 && <p className="habitat-progress-note">{t('app.habitat.more', { count: more })}</p>}
			{report.comforts > 0 && (
				<p className="habitat-progress-note">{t('app.habitat.comforts', { count: report.comforts })}</p>
			)}
			{report.helps.length > 0 && (
				<button
					className="link"
					onClick={() => {
						journalNav.openAt(shown.area);
						setPanel('journal');
						setShown(null);
					}}
				>
					{t('app.habitat.openGuide')}
				</button>
			)}
		</div>
	);
}
