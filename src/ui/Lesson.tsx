import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/react';
import { hasKey } from '../i18n';
import { lessonById, lessonFixtureShape, type LessonStep } from '../lessons';
import { bridge } from '../game/bridge';
import { getPrefs } from '../prefs';
import { ObjectIcon } from './icons';
import { LessonArt } from './lessonArt';

/**
 * Runs one station activity (src/lessons.ts), step by step, and calls
 * `onFinish` when the player reaches the end.
 *
 * Built to be quick and to look like the place it is in: every choice is a
 * picture card, a sort deals one card at a time and answers each tap at once,
 * and the end is a short card with the one thing to keep.
 *
 * Nothing here keeps score. A choice says why the picked card does or does not
 * fit and lights up the best fit either way; a sort shows where a card belongs
 * and moves on. That is the "never grade" rule in ARCHITECTURE.md: the reward is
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
	const [dealing, setDealing] = useState(false);
	if (!lesson) return null;

	const base = `narrative.lessons.${lesson.id}`;
	const total = lesson.steps.length + 1; // the steps, then the takeaway
	const step: LessonStep | undefined = lesson.steps[at];
	const key = (s: LessonStep, rest: string) => `${base}.steps.${s.id}.${rest}`;
	const opt = (k: string) => (hasKey(k) ? t(k) : null);
	const art = (k: string) => lesson.art?.[k];
	const shape = lessonFixtureShape(lesson.id);

	const sorted = (s: Extract<LessonStep, { kind: 'sort' }>) =>
		Object.keys(s.items).every((i) => placed[s.id]?.[i]) && !dealing;
	const ready =
		!step ||
		step.kind === 'read' ||
		(step.kind === 'choice' && !!picks[step.id]) ||
		(step.kind === 'sort' && sorted(step));
	const answered = step && step.kind !== 'read' && ready;

	return (
		<div className="lesson">
			<div className="lesson-dots" aria-label={t('panels.lesson.step', { n: at + 1, total })}>
				{Array.from({ length: total }, (_, i) => (
					<span key={i} className={i < at ? 'done' : i === at ? 'on' : ''} />
				))}
			</div>

			{step ? (
				<div className="lesson-step" key={step.id}>
					{step.kind === 'read' ? (
						<div className="lesson-hero">
							{art(step.id) ? <LessonArt art={art(step.id)} size={84} /> : <ObjectIcon shape={shape} size={84} />}
						</div>
					) : (
						art(step.id) && (
							<div className="lesson-hero lesson-hero-small">
								<LessonArt art={art(step.id)} size={64} />
							</div>
						)
					)}
					{opt(key(step, 'title')) && <h3>{t(key(step, 'title'))}</h3>}
					{opt(key(step, 'text')) && <p className="lesson-text">{t(key(step, 'text'))}</p>}
					{step.kind === 'choice' && (
						<Choice
							step={step}
							k={(r) => key(step, r)}
							art={(o) => art(`${step.id}.${o}`)}
							picked={picks[step.id]}
							pick={(o) => setPicks((p) => ({ ...p, [step.id]: o }))}
						/>
					)}
					{step.kind === 'sort' && (
						<Deal
							step={step}
							k={(r) => key(step, r)}
							art={(o) => art(`${step.id}.${o}`)}
							placed={placed[step.id] || {}}
							place={(item, bin) => setPlaced((p) => ({ ...p, [step.id]: { ...p[step.id], [item]: bin } }))}
							setBusy={setDealing}
						/>
					)}
					{answered && opt(key(step, 'after')) && <p className="lesson-after">{t(key(step, 'after'))}</p>}
				</div>
			) : (
				<div className="lesson-step lesson-takeaway">
					<div className="lesson-hero lesson-hero-done">
						<ObjectIcon shape={shape} size={84} />
						<span className="lesson-burst" aria-hidden="true" />
					</div>
					<h3>{t('panels.lesson.takeawayTitle')}</h3>
					<p className="lesson-keep">{t(`${base}.takeaway`)}</p>
					<p className="small muted">{t('panels.lesson.inJournal')}</p>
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
				{at > 0 && (
					<button className="lesson-back" onClick={() => setAt(at - 1)}>
						{t('panels.lesson.back')}
					</button>
				)}
				<span className="grow" />
				{step ? (
					<button className="on lesson-next" disabled={!ready} onClick={() => setAt(at + 1)}>
						{t('panels.lesson.next')}
					</button>
				) : (
					<button className="on lesson-next" onClick={onFinish}>
						{t('panels.lesson.finish')}
					</button>
				)}
			</div>
		</div>
	);
}

const sfx = (id: string) => bridge.emit('audio-sfx', { id });

function Choice({
	step,
	k,
	art,
	picked,
	pick,
}: {
	step: Extract<LessonStep, { kind: 'choice' }>;
	k: (rest: string) => string;
	art: (o: string) => string | undefined;
	picked?: string;
	pick: (o: string) => void;
}) {
	const { t } = useI18n();
	const hit = !!picked && step.fits.includes(picked);
	return (
		<>
			<p className="lesson-q">
				<b>{t(k('q'))}</b>
			</p>
			<div className={`lesson-tiles n${step.options.length}`}>
				{step.options.map((o) => {
					const fits = step.fits.includes(o);
					const cls = [
						'lesson-tile',
						picked === o ? 'picked' : '',
						picked && fits ? 'fits' : '',
						picked === o && !fits ? 'miss' : '',
						picked && picked !== o && !fits ? 'dim' : '',
					]
						.filter(Boolean)
						.join(' ');
					return (
						<button
							key={o}
							className={cls}
							aria-pressed={picked === o}
							onClick={() => {
								if (picked !== o) sfx(fits ? 'harvest' : 'hover');
								pick(o);
							}}
						>
							<span className="lesson-tile-art">
								<LessonArt art={art(o)} size={52} />
							</span>
							<span className="lesson-tile-label">{t(k(`opts.${o}.label`))}</span>
							{picked && fits && <span className="lesson-badge">{t('panels.lesson.fits')}</span>}
						</button>
					);
				})}
			</div>
			{picked && (
				<div className={`lesson-why ${hit ? 'hit' : 'near'}`} aria-live="polite">
					<p>
						<b>{t(hit ? 'panels.lesson.yes' : 'panels.lesson.notQuite')}</b> {t(k(`opts.${picked}.why`))}
					</p>
					{!hit &&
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

/**
 * A sort, dealt one card at a time. Tap the group a card belongs in: it goes
 * there at once if it fits, and if not the right group lights up and the card
 * goes there instead, so every card ends where it belongs. When the deck is
 * empty, each group shows what landed in it.
 */
function Deal({
	step,
	k,
	art,
	placed,
	place,
	setBusy,
}: {
	step: Extract<LessonStep, { kind: 'sort' }>;
	k: (rest: string) => string;
	art: (o: string) => string | undefined;
	placed: Record<string, string>;
	place: (item: string, bin: string) => void;
	setBusy: (b: boolean) => void;
}) {
	const { t } = useI18n();
	const items = Object.keys(step.items);
	const [flash, setFlash] = useState<{ item: string; ok: boolean } | null>(null);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
	useEffect(
		() => () => {
			if (timer.current) clearTimeout(timer.current);
			setBusy(false);
		},
		[setBusy],
	);
	const next = items.find((i) => !placed[i]);
	const card: string | undefined = flash?.item ?? next;
	const done = card === undefined;

	const tap = (bin: string) => {
		if (!next || flash) return;
		const right = step.items[next];
		const ok = bin === right;
		sfx(ok ? 'pickup' : 'hover');
		// Every card ends where it belongs: a miss shows the right group, then goes there.
		place(next, right);
		setFlash({ item: next, ok });
		setBusy(true);
		const wait = getPrefs().reduceMotion ? 300 : ok ? 650 : 1500;
		timer.current = setTimeout(() => {
			setFlash(null);
			setBusy(false);
		}, wait);
	};

	return (
		<>
			<p className="lesson-q">
				<b>{t(k('q'))}</b>
			</p>
			{card !== undefined && (
				<div className="lesson-deal">
					<span className="lesson-deal-count small muted">
						{t('panels.lesson.card', { n: items.indexOf(card) + 1, total: items.length })}
					</span>
					<div key={card} className={`lesson-card ${flash ? (flash.ok ? 'fits' : 'miss') : ''}`} aria-live="polite">
						{art(card) && <LessonArt art={art(card)} size={64} />}
						<span className="lesson-card-label">{t(k(`items.${card}`))}</span>
						{flash && !flash.ok && (
							<span className="lesson-card-fix">
								{t('panels.lesson.placed', { bin: t(k(`bins.${step.items[card]}`)) })}
							</span>
						)}
					</div>
				</div>
			)}
			<div className={`lesson-groups n${step.bins.length}`}>
				{step.bins.map((b) => {
					const here = items.filter((i) => placed[i] === b && !(flash && flash.item === i));
					const lit = flash && step.items[flash.item] === b ? flash : null;
					return (
						<button
							key={b}
							className={['lesson-group', lit ? (lit.ok ? 'fits' : 'show') : ''].filter(Boolean).join(' ')}
							disabled={done || !!flash}
							onClick={() => tap(b)}
						>
							{art(b) && <LessonArt art={art(b)} size={36} />}
							<span className="lesson-group-name">{t(k(`bins.${b}`))}</span>
							{here.length > 0 && (
								<span className="lesson-group-cards">
									{here.map((i) => (
										<span key={i} className="lesson-group-chip">
											<LessonArt art={art(i)} size={22} />
										</span>
									))}
								</span>
							)}
						</button>
					);
				})}
			</div>
			{done && <p className="lesson-sorted small">{t('panels.lesson.sorted')}</p>}
		</>
	);
}

/**
 * A lesson fixture inside a station: the activity, then a finished card with the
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
				<div className="lesson-hero lesson-hero-done">
					<ObjectIcon shape={lessonFixtureShape(id)} size={72} />
				</div>
				<h3>{t('panels.lesson.takeawayTitle')}</h3>
				<p className="lesson-keep">{t(`narrative.lessons.${id}.takeaway`)}</p>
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
				sfx('craft');
				void complete(id);
			}}
		/>
	);
}
