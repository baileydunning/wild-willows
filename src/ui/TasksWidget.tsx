import { useEffect, useRef, useState } from 'react';
import { useGame } from '../state';
import { isTypingTarget } from '../typing';
import { useI18n } from '../i18n/react';
import { Icon } from './icons';
import { withStrongNumbers } from './strongNumbers';
import { padHint } from '../gamepad/padHints';
import { usePadState } from '../gamepad/glyphs';
import { TUTORIAL_GOALS_STEP, tutorialReached } from './Tutorial';

/**
 * Today's Tasks — a small on-screen board, not a menu panel. It sits under the
 * top-right nav, collapses to a little pill (O toggles it too), and tidies up
 * after itself: claimed tasks drop off the list, and once everything is
 * claimed the whole board disappears until tomorrow's tasks arrive.
 */
const COLLAPSE_KEY = 'ww-tasks-collapsed';

/** The player's remembered preference, once the board is theirs to arrange. */
function storedCollapsed(): boolean {
	try {
		return localStorage.getItem(COLLAPSE_KEY) === '1';
	} catch {
		return false;
	}
}

export function TasksWidget() {
	const { data, state, claimTask, setPanel } = useGame();
	const { t, content } = useI18n();
	usePadState(); // hints reword themselves for a controller
	// A new caretaker's board starts folded away and opens on the tutorial's last
	// step, which is the one that explains it — a list of ten goals on screen
	// before anything has said what goals are reads as clutter, and clutter gets
	// ignored for the rest of the save. It is collapsed, not hidden: the pill stays
	// reachable, so nobody is locked out of their own task list by a tutorial they
	// closed. Past that step (or on a save that never had a tutorial) the player's
	// own remembered preference applies, as it always did.
	const goalsRevealed = tutorialReached(state, TUTORIAL_GOALS_STEP);
	const [collapsed, setCollapsed] = useState<boolean>(() => !goalsRevealed || storedCollapsed());
	const wasRevealed = useRef(goalsRevealed);
	useEffect(() => {
		if (!goalsRevealed || wasRevealed.current) return;
		wasRevealed.current = true;
		setCollapsed(storedCollapsed()); // the reveal — hand it back to the player
	}, [goalsRevealed]);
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

	// Tab toggles the board (same input guard as the panel shortcuts). Tab is
	// swallowed here so it doesn't also move browser focus around.
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (isTypingTarget(e.target)) return;
			if (e.metaKey || e.ctrlKey || e.altKey) return;
			if (e.key === 'Tab') {
				e.preventDefault();
				toggle();
				return;
			}
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	}, []);

	if (!data || !state) return null;
	// Indoors, the pinned "unlock <biome>" milestone drops off the board.
	//
	// Every step it lists — restore a biome, craft the kit, walk to the gate — is
	// out in the preserve, so inside the house or a trail tent it is a signpost
	// pointing at a door you are standing behind. It is not claimable and cannot
	// move while you are in here, and it was the only thing on the board often
	// enough that the collapsed pill read "0/1" at a player who had come indoors
	// to decorate. It comes back the moment you step outside.
	const area = state.player.area || 'meadow';
	const indoors = area === 'home' || area.startsWith('tent-');
	const tasks = (state.dailyTasks?.tasks || []).filter((task) => !(indoors && task.kind === 'unlock'));
	const open = tasks.filter((task) => !task.claimed);
	if (!open.length) return null; // all claimed (or no board) — out of the way until tomorrow

	const doneCount = tasks.filter((task) => task.progress >= task.target).length;
	const claimable = open.some((task) => !task.pinned && task.progress >= task.target);
	const resName = (id: string) => {
		const r = data.resources.find((rr) => rr.id === id);
		return r ? content('resource', r.id, 'name', r.name) : id;
	};

	if (collapsed) {
		return (
			<button
				className={`tasks-widget tasks-pill ${claimable ? 'tasks-glow' : ''}`}
				onClick={toggle}
				title={t('panels.tasks.pillTitle')}
				aria-label={t('panels.tasks.pillAria', { done: doneCount, total: tasks.length })}
			>
				<Icon name="target" size={14} /> {doneCount}/{tasks.length}
			</button>
		);
	}

	return (
		<div className="tasks-widget tasks-board">
			<div className="tasks-head">
				<span className="tasks-title">
					<Icon name="target" size={14} /> {t('panels.tasks.title')}
				</span>
				<button
					className="tasks-collapse"
					onClick={() => setPanel('goals')}
					title={t('panels.tasks.editTitle')}
					aria-label={t('panels.tasks.editTitle')}
				>
					<Icon name="gear" size={13} />
				</button>
				<button
					className="tasks-collapse"
					onClick={toggle}
					title={t('panels.tasks.collapseTitle')}
					aria-label={t('panels.tasks.collapseAria')}
				>
					<Icon name="forward" size={13} />
				</button>
			</div>
			{open.map((task) => {
				const done = task.progress >= task.target;
				// A step naming an animal carries its id; show that name in the player's
				// language (the server sends the English one).
				const steps = (task.steps || []).map((s) =>
					s.animalId ? { ...s, text: content('animal', s.animalId, 'name', s.text) } : s,
				);
				// Pinned guidance (unlock-next-biome) shows its checklist inline; other
				// step-bearing goals (attract / craft) tuck it into the hover info box.
				const inlineSteps = task.pinned && steps.length > 0;
				const hoverSteps = !task.pinned ? steps : [];
				const showInfo = !!task.hint || hoverSteps.length > 0;
				return (
					<div key={task.id} className={`tasks-row ${task.pinned ? 'tasks-row-pinned' : ''}`}>
						<span className="tasks-row-icon">
							<Icon name={task.icon} size={14} />
						</span>
						<div className="tasks-row-main">
							<span className="tasks-row-text">
								{withStrongNumbers(task.text)}
								{/* One info tooltip per task: how-to hint on top, then any checklist. */}
								{showInfo && (
									<span
										className="tasks-hint"
										tabIndex={0}
										role="note"
										aria-label={padHint(task.hint || '', t) || hoverSteps.map((s) => s.text).join(', ')}
									>
										<Icon name="help" size={12} />
										<span className="tasks-hint-tip" role="tooltip">
											{task.hint && <span className="tasks-hint-line">{padHint(task.hint, t)}</span>}
											{hoverSteps.map((s, i) => (
												<span key={i} className={`tasks-step ${s.done ? 'done' : ''}`}>
													<span className="tasks-step-box">{s.done && <Icon name="check" size={10} />}</span>{' '}
													{withStrongNumbers(s.text)}
												</span>
											))}
										</span>
									</span>
								)}
							</span>
							{inlineSteps ? (
								<div className="tasks-steps">
									{steps.map((s, i) => (
										<span key={i} className={`tasks-step ${s.done ? 'done' : ''}`}>
											<span className="tasks-step-box">{s.done && <Icon name="check" size={10} />}</span>{' '}
											{withStrongNumbers(s.text)}
										</span>
									))}
								</div>
							) : (
								<div className="tasks-row-bar">
									<div className="meter-track">
										<div
											className="meter-fill"
											style={{
												width: `${Math.min(100, (task.progress / task.target) * 100)}%`,
												background: done ? 'var(--green-2, #6aa253)' : '#b89b5e',
											}}
										/>
									</div>
									<span className="tasks-row-count">
										{task.progress}/{task.target}
									</span>
								</div>
							)}
						</div>
						{done && !task.pinned && (
							<button className="tasks-claim" onClick={() => claimTask(task.id)} aria-label={t('panels.tasks.claim')}>
								{t('panels.tasks.claim')}
							</button>
						)}
					</div>
				);
			})}
		</div>
	);
}
