// The game's own on-screen keyboard, for typing with a controller.
//
// Steam's keyboard only appears for games Steam launched with their own app id,
// and never for a field tapped on a Steam Deck's touchscreen, so a caretaker
// could be stuck at "make a caretaker" with no way to type a name. This one is
// part of the page: the controller's focus ring moves over its keys like any
// other buttons, the touchscreen can tap them, and it is drawn in the game's
// storybook style.
//
// Letters are written into the real field through its native value setter and
// an input event, so React's onChange runs exactly as it does for typing.

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useI18n } from '../i18n/react';
import { usePadState } from '../gamepad/glyphs';
import { preferRing, setFieldValue } from '../gamepad/nav';
import { getInputMode, getPadFamily } from '../gamepad/pad';
import { Icon } from './icons';
import { PadCap } from './PadCap';

type Field = HTMLInputElement | HTMLTextAreaElement;

let target: Field | null = null;
let openId = 0; // a fresh card per opening, so its state starts from the field
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());
const subscribe = (fn: () => void) => {
	listeners.add(fn);
	return () => listeners.delete(fn);
};
const current = () => target;

/** Open the keyboard for a text field. */
export function openKeyboard(el: Field) {
	// Keep Steam's own keyboard (and Chromium's) out of the way: a focused text
	// field is what summons them. This keyboard writes into the field without
	// needing focus, so the field gives it up while this one is open.
	lockField(el);
	if (document.activeElement === el) el.blur();
	target = el;
	openId++;
	emit();
}
export function keyboardOpen() {
	return !!target && target.isConnected;
}

/** Close it, and hand the controller's focus ring back to the field. */
export function closeKeyboard() {
	const el = target;
	target = null;
	emit();
	if (el?.isConnected) preferRing(el);
}

// Controller shortcuts, wired up by GamepadLayer while the keyboard is the
// surface in front: X deletes, Y is a space, L1 is shift, Menu is done.
const actions = { backspace: () => {}, space: () => {}, shift: () => {}, symbols: () => {} };
export const keyboardActions = {
	backspace: () => actions.backspace(),
	space: () => actions.space(),
	shift: () => actions.shift(),
	symbols: () => actions.symbols(),
};

const ROWS_EN = ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const ROWS_ES = ['1234567890', 'qwertyuiop', 'asdfghjklñ', 'zxcvbnm'];
// Kept small and useful: what turns up in names, notes and searches.
const EXTRAS = ["'", '-', '.', ',', '!', '?'];
// The symbols page: every symbol on a US keyboard, so a name or a note can
// hold anything a laptop could type. Spanish adds its accents and inverted marks.
const SYMBOL_ROWS: string[][] = [
	['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
	['!', '@', '#', '$', '%', '^', '&', '*', '(', ')'],
	['-', '_', '=', '+', '[', ']', '{', '}', '\\', '|'],
	[';', ':', "'", '"', ',', '.', '<', '>', '/', '?'],
];
const SYMBOL_EXTRAS = ['`', '~'];
const SYMBOL_ES = ['á', 'é', 'í', 'ó', 'ú', 'ü', '¿', '¡'];

function isNumeric(el: Field) {
	return el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'number';
}

export function OnScreenKeyboard() {
	const field = useSyncExternalStore(subscribe, current, current);
	return field ? <KeyboardCard key={openId} field={field} /> : null;
}

function KeyboardCard({ field }: { field: Field }) {
	const { t, locale } = useI18n();
	const pad = usePadState();
	const [text, setText] = useState(() => field.value);
	// One-shot shift, like a phone: it capitalizes the next letter and lets go.
	// A name starts capitalized.
	const [shift, setShift] = useState(() => field.value.length === 0 && !isNumeric(field));
	const [pressed, setPressed] = useState<string | null>(null);
	const [symbols, setSymbols] = useState(false);
	const pressTimer = useRef<number>(0);

	// A real keyboard (or the field vanishing, e.g. its screen closed) ends it.
	// Focus moves to the field during keydown, before the key's character is
	// inserted, so the key that was pressed still lands in the field.
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (!e.isTrusted) return;
			const el = field;
			target = null;
			emit();
			allowRealTyping(el);
			el.focus();
		};
		const gone = window.setInterval(() => {
			if (!field.isConnected) closeKeyboard();
		}, 500);
		window.addEventListener('keydown', onKey, true);
		return () => {
			window.removeEventListener('keydown', onKey, true);
			window.clearInterval(gone);
		};
	}, [field]);

	const max = field.maxLength > 0 ? field.maxLength : 200;
	const numeric = isNumeric(field);
	const multiline = field.tagName === 'TEXTAREA';
	const label = field.getAttribute('aria-label') || field.getAttribute('placeholder') || t('app.keyboard.title');
	const password = field.tagName === 'INPUT' && (field as HTMLInputElement).type === 'password';

	const write = (next: string) => {
		const v = next.slice(0, max);
		setFieldValue(field, v);
		setText(field.value); // read back: a field may refuse or reformat the edit
	};
	const flash = (k: string) => {
		setPressed(k);
		window.clearTimeout(pressTimer.current);
		pressTimer.current = window.setTimeout(() => setPressed(null), 140);
	};
	const type = (ch: string) => {
		flash(ch);
		write(text + (shift && !symbols ? ch.toUpperCase() : ch));
		if (shift) setShift(false);
	};
	const backspace = () => {
		flash('⌫');
		write(text.slice(0, -1));
	};
	const space = () => {
		if (numeric) return;
		flash(' ');
		write(text + ' ');
	};
	// Point the controller shortcuts at this render's handlers.
	useEffect(() => {
		actions.backspace = backspace;
		actions.space = space;
		actions.shift = () => setShift((v) => !v);
		actions.symbols = () => setSymbols((v) => !v);
	});

	const es = locale.startsWith('es');
	const rows: string[][] = numeric
		? [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['0']]
		: symbols
			? es
				? [...SYMBOL_ROWS, SYMBOL_ES]
				: SYMBOL_ROWS
			: (es ? ROWS_ES : ROWS_EN).map((r) => Array.from(r));
	const key = (ch: string, i: number, row: number) => (
		<button
			key={ch}
			type="button"
			className={`osk-key ${pressed === ch ? 'osk-pressed' : ''}`}
			// Start on the first letter, where a name begins.
			data-pad-default={(numeric ? row === 0 && i === 0 : row === 1 && i === 0) ? '' : undefined}
			onClick={() => type(ch)}
		>
			{shift && !numeric && !symbols ? ch.toUpperCase() : ch}
		</button>
	);
	const shown = password ? '•'.repeat(text.length) : text;
	const onPad = pad.mode === 'pad';

	return (
		<div className="osk-backdrop" onClick={closeKeyboard}>
			<div
				className="osk"
				role="dialog"
				aria-modal="true"
				aria-label={t('app.keyboard.title')}
				data-pad-keyboard=""
				onClick={(e) => e.stopPropagation()}
			>
				<div className="osk-head">
					<span className="osk-label">
						<Icon name="leaf" size={15} /> {label}
					</span>
					<span className="osk-count">
						{text.length}/{max}
					</span>
				</div>
				<div className={`osk-preview ${text ? '' : 'osk-empty'}`} aria-live="polite">
					<span className="osk-text">{shown || field.getAttribute('placeholder') || ''}</span>
					<span className="osk-caret" aria-hidden="true" />
				</div>
				<div className="osk-rows">
					{rows.map((r, ri) => (
						<div className="osk-row" key={r.join('')}>
							{r.map((ch, i) => key(ch, i, ri))}
							{!numeric && !symbols && ri === 3 && EXTRAS.slice(0, 3).map((ch, i) => key(ch, i + 10, ri))}
						</div>
					))}
					<div className="osk-row osk-row-bottom">
						{!numeric && !symbols && (
							<button
								type="button"
								className={`osk-key osk-wide osk-mod ${shift ? 'on' : ''}`}
								aria-pressed={shift}
								aria-label={t('app.keyboard.shift')}
								onClick={() => setShift((s) => !s)}
							>
								⇧
							</button>
						)}
						{!numeric && (
							<button
								type="button"
								className={`osk-key osk-wide osk-mod ${symbols ? 'on' : ''}`}
								aria-pressed={symbols}
								aria-label={symbols ? t('app.keyboard.letters') : t('app.keyboard.symbols')}
								onClick={() => setSymbols((v) => !v)}
							>
								{symbols ? 'ABC' : '#+='}
							</button>
						)}
						{!numeric && (symbols ? SYMBOL_EXTRAS : EXTRAS.slice(3)).map((ch, i) => key(ch, i, 5))}
						{!numeric && (
							<button
								type="button"
								className={`osk-key osk-space ${pressed === ' ' ? 'osk-pressed' : ''}`}
								onClick={space}
							>
								{t('app.keyboard.space')}
							</button>
						)}
						{multiline && (
							<button
								type="button"
								className="osk-key osk-wide osk-mod"
								aria-label={t('app.keyboard.newline')}
								onClick={() => write(text + '\n')}
							>
								↵
							</button>
						)}
						<button
							type="button"
							className={`osk-key osk-wide osk-mod ${pressed === '⌫' ? 'osk-pressed' : ''}`}
							aria-label={t('app.keyboard.backspace')}
							onClick={backspace}
						>
							⌫
						</button>
						<button type="button" className="osk-key osk-done" onClick={closeKeyboard}>
							<Icon name="check" size={16} /> {t('app.keyboard.done')}
						</button>
					</div>
				</div>
				{onPad && (
					<div className="osk-hints" aria-hidden="true">
						<span>
							<PadCap btn="X" /> {t('app.keyboard.backspace')}
						</span>
						{!numeric && (
							<span>
								<PadCap btn="Y" /> {t('app.keyboard.space')}
							</span>
						)}
						{!numeric && (
							<span>
								<PadCap btn="LB" /> {t('app.keyboard.shift')}
							</span>
						)}
						{!numeric && (
							<span>
								<PadCap btn="RB" /> {t('app.keyboard.symbols')}
							</span>
						)}
						<span>
							<PadCap btn="MENU" /> {t('app.keyboard.done')}
						</span>
					</div>
				)}
			</div>
		</div>
	);
}

const TEXT_TYPES = ['text', 'search', 'email', 'password', 'number', 'tel', 'url', ''];
function textFieldOf(el: HTMLElement | null): Field | null {
	if (!el) return null;
	if (el.tagName === 'TEXTAREA') return el as HTMLTextAreaElement;
	if (el.tagName === 'INPUT')
		return TEXT_TYPES.includes((el as HTMLInputElement).type) ? (el as HTMLInputElement) : null;
	// a click on the field's label or its icon, as on the caretaker name box
	const inLabel = el.closest('label')?.querySelector<HTMLInputElement>('input, textarea');
	return inLabel && !el.closest('button') ? textFieldOf(inLabel) : null;
}
/* Steam's own keyboard must never appear: it covers the screen, types into the
 * wrong place and fights this one. Steam (and Chromium) summon a virtual
 * keyboard whenever an editable text field takes focus, so while a controller
 * is in use (always, on a Deck) text fields are made read-only the moment they
 * are pressed or focused. A read-only field asks for no keyboard at all, and
 * this keyboard still writes into it through the native value setter. A field
 * typed into with a real keyboard is handed back as editable (see onKey above),
 * and a mouse click on a laptop leaves fields alone. */
const OWNED = 'wwNoVk';
function padLike() {
	return getPadFamily() === 'deck' || getInputMode() === 'pad';
}
function lockField(field: Field) {
	if (field.dataset.wwKeys) return; // a real keyboard is typing in it
	if (field.readOnly && !field.dataset[OWNED]) return; // read-only by design
	field.readOnly = true;
	field.dataset[OWNED] = '1';
	field.setAttribute('inputmode', 'none');
}
function unlockField(field: Field) {
	if (!field.dataset[OWNED]) return;
	field.readOnly = false;
	delete field.dataset[OWNED];
	field.removeAttribute('inputmode');
}
/** Let a real keyboard type into the field (called before focusing it). */
export function allowRealTyping(field: Field) {
	unlockField(field);
	field.dataset.wwKeys = '1';
}
if (typeof window !== 'undefined') {
	// pointerdown runs before the press focuses the field, so the field is
	// already read-only when focus lands and nothing gets the chance to pop up.
	const guard = (e: Event) => {
		const field = textFieldOf(e.target as HTMLElement | null);
		if (!field || field.disabled) return;
		if (padLike()) lockField(field);
		else if (e.type === 'pointerdown') unlockField(field);
	};
	window.addEventListener('pointerdown', guard, true);
	window.addEventListener('focusin', guard, true);
	window.addEventListener(
		'focusout',
		(e) => {
			const field = textFieldOf(e.target as HTMLElement | null);
			if (field) delete field.dataset.wwKeys;
		},
		true,
	);
	// Typing on a real keyboard while a laptop's controller was last used.
	window.addEventListener(
		'keydown',
		(e) => {
			if (!e.isTrusted) return;
			const el = document.activeElement as HTMLElement | null;
			const field = el && textFieldOf(el) === el ? (el as Field) : null;
			if (field?.dataset[OWNED] && getPadFamily() !== 'deck') allowRealTyping(field);
		},
		true,
	);
	// On a Deck any click on a text field opens this keyboard: there is no
	// physical one, and in Game Mode Steam turns screen taps and trackpad clicks
	// into ordinary mouse clicks, so this can't wait for a touch event.
	window.addEventListener(
		'click',
		(e) => {
			if (!e.isTrusted || !padLike()) return;
			const t = e.target as HTMLElement | null;
			if (!t || t.closest('.osk')) return;
			const field = textFieldOf(t);
			if (field && !field.disabled && (!field.readOnly || field.dataset[OWNED])) openKeyboard(field);
		},
		true,
	);
}
