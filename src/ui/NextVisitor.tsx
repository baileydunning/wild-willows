import { useState } from 'react';
import { useGame } from '../state';
import { useI18n } from '../i18n/react';
import { animalSpriteDataUri } from '../game/sprites';
import { FIRST_ANIMAL_ID, animalProgress, type AnimalProgress } from '../habitatProgress';
import { hasExpandedGuide } from '../types';
import { journalNav } from './journalNav';
import { requirementSteps } from './requirementSteps';
import { TUTORIAL_SECOND_ANIMAL_STEP, tutorialReached } from './Tutorial';
import { Icon } from './icons';
import { withStrongNumbers } from './strongNumbers';

const COLLAPSE_KEY = 'ww-next-visitor-collapsed';
/** Open needs shown on the card; the journal has the rest. */
const MAX_STEPS = 4;

function storedCollapsed(): boolean {
	try {
		return localStorage.getItem(COLLAPSE_KEY) === '1';
	} catch {
		return false;
	}
}

/** Closest to returning first: ready, then share of needs met, then fewest left. */
const closest = (x: AnimalProgress, y: AnimalProgress) =>
	Number(y.ready) - Number(x.ready) ||
	y.met / Math.max(1, y.total) - x.met / Math.max(1, x.total) ||
	x.total - x.met - (y.total - y.met);

/**
 * Next visitor: the one animal in this area that is closest to coming back, and
 * what it is still waiting for.
 *
 * Once the grasshopper is home, playtesters stalled on "what now?" (five of
 * twelve in the December round). The journal had the answer, but they had to
 * think to open it, find the right animal and keep it in their head while they
 * built. This keeps one target on screen under the goals.
 *
 * It follows the same rules as the journal. An animal not back yet is shown by
 * its kind and silhouette, never its name, and the exact checklist appears only
 * once this area's expanded field guide is written up. Before that the card
 * shows the journal's hint and how many needs are met, which is what the
 * habitat card after placing something already shows.
 *
 * An "attract" goal the player set from the journal takes the spot, so choosing
 * an animal there is the way to pin a different one.
 */
export function NextVisitor() {
	const { data, state, setPanel } = useGame();
	const { t, content } = useI18n();
	const [collapsed, setCollapsed] = useState<boolean>(storedCollapsed);

	if (!data || !state?.player) return null;
	// Shown from the tutorial step that asks for a second animal (or straight
	// away on a save with no tutorial running).
	if (!tutorialReached(state, TUTORIAL_SECOND_ANIMAL_STEP)) return null;
	const area = state.player.area || 'meadow';
	if (!data.biomes.some((b) => b.id === area)) return null; // indoors, trail tents
	const back = new Set((state.discoveries || []).map((d) => d.animalId));
	// Nothing returns before the grasshopper, and the tutorial is about it.
	if (!back.has(FIRST_ANIMAL_ID)) return null;

	const waiting = data.animals.filter((a) => a.biome === area && !back.has(a.id)).map((a) => animalProgress(state, a));
	if (!waiting.length) return null;
	const goalIds = new Set(
		(state.customGoals || []).filter((g: any) => g.kind === 'attract' && g.animalId).map((g: any) => g.animalId),
	);
	const pinned = waiting.filter((p) => goalIds.has(p.animal.id)).sort(closest);
	const pick = (pinned.length ? pinned : waiting.slice().sort(closest))[0];
	const animal = pick.animal;
	const kind = content('animal', animal.id, 'kind', animal.kind);

	const toggle = () => {
		setCollapsed((c) => {
			try {
				localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
			} catch {
				/* private mode */
			}
			return !c;
		});
	};
	const openJournal = () => {
		journalNav.openAt(area);
		setPanel('journal');
	};

	if (collapsed) {
		return (
			<button
				className="tasks-widget next-visitor-pill"
				onClick={toggle}
				title={t('app.nextVisitor.expand')}
				aria-label={t('app.nextVisitor.pillAria', { kind, met: pick.met, total: pick.total })}
			>
				<Icon name="paw" size={14} /> {pick.met}/{pick.total}
			</button>
		);
	}

	const status = !pick.ready
		? t('app.habitat.needs', { met: pick.met, total: pick.total })
		: pick.waitingOnFirst
			? t('app.habitat.afterFirst')
			: pick.skyGated
				? t('app.habitat.readySky')
				: t('app.habitat.ready');
	const exact = hasExpandedGuide(state.player.tools, area);
	const open = exact ? requirementSteps(animal, data, state).filter((s) => !s.done) : [];
	const req = animal.requirements || {};
	const hint = req.hint ? content('animal', animal.id, 'hint', req.hint) : t('panels.journal.hintDefault');

	return (
		<section className="tasks-widget next-visitor" aria-label={t('app.nextVisitor.title')}>
			<div className="tasks-head">
				<span className="tasks-title">
					<Icon name="paw" size={14} /> {t('app.nextVisitor.title')}
				</span>
				<button
					className="tasks-collapse"
					onClick={toggle}
					title={t('app.nextVisitor.collapse')}
					aria-label={t('app.nextVisitor.collapse')}
				>
					<Icon name="forward" size={13} />
				</button>
			</div>
			<div className="next-visitor-row">
				<img
					className="habitat-progress-thumb"
					src={animalSpriteDataUri(animal.id, animal.kind, { silhouette: true })}
					alt=""
				/>
				<span className="habitat-progress-body">
					<span className="habitat-progress-name">{t('app.habitat.unknown', { kind })}</span>
					<span className="habitat-progress-bar" aria-hidden="true">
						<span style={{ width: `${(100 * pick.met) / Math.max(1, pick.total)}%` }} />
					</span>
					<span className="habitat-progress-status">{withStrongNumbers(status)}</span>
				</span>
			</div>
			{!pick.ready &&
				(open.length ? (
					<div className="tasks-steps">
						{open.slice(0, MAX_STEPS).map((s) => (
							<span key={s.key} className="tasks-step">
								<span className="tasks-step-box" />
								<span>
									{s.text}
									{s.tail ? <span className="req-step-tail"> {s.tail}</span> : null}
								</span>
							</span>
						))}
					</div>
				) : (
					<p className="next-visitor-hint">{t('panels.journal.hint', { hint })}</p>
				))}
			<button className="link next-visitor-link" onClick={openJournal}>
				{t('app.nextVisitor.openJournal')}
			</button>
		</section>
	);
}
