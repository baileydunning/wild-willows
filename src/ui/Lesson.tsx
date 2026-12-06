import { useState } from 'react';
import { useI18n } from '../i18n/react';
import { hasKey } from '../i18n';
import { lessonById, type LessonStep } from '../lessons';

/**
 * Runs one lesson (src/lessons.ts), step by step, and calls `onFinish` when the
 * player reaches the end.
 *
 * Nothing here keeps score. A choice shows why the picked option does or does
 * not fit and marks the best fit, whichever was picked, and the player moves on
 * either way. A sort is checked as a whole and every item then shows where it
 * belongs. That is the "never grade" rule in ARCHITECTURE.md: the reward is
 * knowing, not a number.
 *
 * Every control is a plain button, so a controller's focus ring and A button
 * work it with nothing extra, and so does a tap on a Steam Deck's screen.
 */
export function LessonRunner({ id, onFinish }: { id: string; onFinish: () => void }) {
	const { t } = useI18n();
	const lesson = lessonById(id);
	const [at, setAt] = useState(0);
	const [picks, setPicks] = useState<Record<string, string>>({});
	const [placed, setPlaced] = useState<Record<string, Record<string, string>>>({});
	const [checked, setChecked] = useState<Record<string, boolean>>({});
	if (!lesson) return null;

	const base = `narrative.lessons.${lesson.id}`;
	const total = lesson.steps.length + 1; // the steps, then the takeaway
	const step: LessonStep | undefined = lesson.steps[at];
	const key = (s: LessonStep, rest: string) => `${base}.steps.${s.id}.${rest}`;
	const opt = (k: string) => (hasKey(k) ? t(k) : null);

	const ready =
		!step ||
		step.kind === 'read' ||
		(step.kind === 'choice' && !!picks[step.id]) ||
		(step.kind === 'sort' && checked[step.id]);

	return (
		<div className="lesson">
			<div className="lesson-progress small muted" aria-live="polite">
				{t('panels.lesson.step', { n: at + 1, total })}
				<span className="lesson-dots" aria-hidden="true">
					{Array.from({ length: total }, (_, i) => (
						<span key={i} className={i <= at ? 'on' : ''} />
					))}
				</span>
			</div>

			{step ? (
				<div className="lesson-step">
					{opt(key(step, 'title')) && <h3>{t(key(step, 'title'))}</h3>}
					{opt(key(step, 'text')) && <p>{t(key(step, 'text'))}</p>}
					{step.kind === 'choice' && (
						<Choice
							step={step}
							k={(r) => key(step, r)}
							picked={picks[step.id]}
							pick={(o) => setPicks((p) => ({ ...p, [step.id]: o }))}
						/>
					)}
					{step.kind === 'sort' && (
						<Sort
							step={step}
							k={(r) => key(step, r)}
							placed={placed[step.id] || {}}
							checked={checked[step.id] ?? false}
							place={(item, bin) => setPlaced((p) => ({ ...p, [step.id]: { ...p[step.id], [item]: bin } }))}
							check={() => setChecked((c) => ({ ...c, [step.id]: true }))}
						/>
					)}
					{step.kind !== 'read' &&
						(step.kind === 'choice' ? !!picks[step.id] : checked[step.id]) &&
						opt(key(step, 'after')) && <p className="lesson-after">{t(key(step, 'after'))}</p>}
				</div>
			) : (
				<div className="lesson-step lesson-takeaway">
					<h3>{t('panels.lesson.takeawayTitle')}</h3>
					<p>{t(`${base}.takeaway`)}</p>
					<p className="small muted">
						{t('panels.lesson.sources')}:{' '}
						{lesson.sources.map((s, i) => (
							<span key={s.url}>
								{i > 0 && ', '}
								<a href={s.url} target="_blank" rel="noopener noreferrer">
									{s.name}
								</a>
							</span>
						))}
					</p>
				</div>
			)}

			<div className="lesson-nav">
				{at > 0 && <button onClick={() => setAt(at - 1)}>{t('panels.lesson.back')}</button>}
				<span className="grow" />
				{step ? (
					<button className="on" disabled={!ready} onClick={() => setAt(at + 1)}>
						{t('panels.lesson.next')}
					</button>
				) : (
					<button className="on" onClick={onFinish}>
						{t('panels.lesson.finish')}
					</button>
				)}
			</div>
		</div>
	);
}

function Choice({
	step,
	k,
	picked,
	pick,
}: {
	step: Extract<LessonStep, { kind: 'choice' }>;
	k: (rest: string) => string;
	picked?: string;
	pick: (o: string) => void;
}) {
	const { t } = useI18n();
	return (
		<>
			<p className="lesson-q">
				<b>{t(k('q'))}</b>
			</p>
			<div className="lesson-opts">
				{step.options.map((o) => {
					const fits = step.fits.includes(o);
					const cls = ['lesson-opt', picked === o ? 'picked' : '', picked && fits ? 'fits' : ''].join(' ');
					return (
						<button key={o} className={cls} aria-pressed={picked === o} onClick={() => pick(o)}>
							<span>{t(k(`opts.${o}.label`))}</span>
							{picked && fits && <span className="lesson-badge">{t('panels.lesson.fits')}</span>}
						</button>
					);
				})}
			</div>
			{picked && (
				<div className="lesson-why">
					<p>
						<b>{t(k(`opts.${picked}.label`))}:</b> {t(k(`opts.${picked}.why`))}
					</p>
					{!step.fits.includes(picked) &&
						step.fits.map((f) => (
							<p key={f}>
								<b>{t(k(`opts.${f}.label`))}:</b> {t(k(`opts.${f}.why`))}
							</p>
						))}
				</div>
			)}
		</>
	);
}

function Sort({
	step,
	k,
	placed,
	checked,
	place,
	check,
}: {
	step: Extract<LessonStep, { kind: 'sort' }>;
	k: (rest: string) => string;
	placed: Record<string, string>;
	checked: boolean;
	place: (item: string, bin: string) => void;
	check: () => void;
}) {
	const { t } = useI18n();
	const items = Object.keys(step.items);
	const all = items.every((i) => placed[i]);
	return (
		<>
			<p className="lesson-q">
				<b>{t(k('q'))}</b>
			</p>
			{!checked && <p className="small muted">{t('panels.lesson.sortHint')}</p>}
			<ul className="lesson-sort">
				{items.map((i) => {
					const right = step.items[i];
					return (
						<li key={i} className={checked ? (placed[i] === right ? 'right' : 'moved') : ''}>
							<div className="lesson-sort-item">{t(k(`items.${i}`))}</div>
							<div className="lesson-bins">
								{step.bins.map((b) => (
									<button
										key={b}
										className={`chip-toggle ${placed[i] === b ? 'on' : ''} ${checked && b === right ? 'fits' : ''}`}
										aria-pressed={placed[i] === b}
										disabled={checked}
										onClick={() => place(i, b)}
									>
										{t(k(`bins.${b}`))}
									</button>
								))}
							</div>
							{checked && placed[i] !== right && (
								<div className="small lesson-sort-fix">{t('panels.lesson.placed', { bin: t(k(`bins.${right}`)) })}</div>
							)}
						</li>
					);
				})}
			</ul>
			{!checked && (
				<button disabled={!all} onClick={check}>
					{t('panels.lesson.check')}
				</button>
			)}
		</>
	);
}

/**
 * A lesson fixture inside a station: the lesson, then a finished card with the
 * takeaway and a way to go through it again. Finishing records it once
 * (completeLesson); later runs are for the player and change nothing.
 */
export function LessonFixture({ id, complete }: { id: string; complete: (id: string) => Promise<void> }) {
	const { t } = useI18n();
	const [finished, setFinished] = useState(false);
	const [run, setRun] = useState(0);
	if (finished)
		return (
			<div className="lesson lesson-takeaway">
				<h3>{t('panels.lesson.takeawayTitle')}</h3>
				<p>{t(`narrative.lessons.${id}.takeaway`)}</p>
				<div className="lesson-nav">
					<button
						onClick={() => {
							setRun((r) => r + 1);
							setFinished(false);
						}}
					>
						{t('panels.lesson.again')}
					</button>
				</div>
			</div>
		);
	return (
		<LessonRunner
			key={run}
			id={id}
			onFinish={() => {
				setFinished(true);
				void complete(id);
			}}
		/>
	);
}
