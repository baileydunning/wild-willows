import type { ReactElement } from 'react';
import { padCap, usePadState } from '../gamepad/glyphs';
import type { BtnName } from '../gamepad/pad';

const KIND: Record<BtnName, 'face' | 'shoulder' | 'system' | 'stick' | 'dpad'> = {
	A: 'face',
	B: 'face',
	X: 'face',
	Y: 'face',
	LB: 'shoulder',
	RB: 'shoulder',
	LT: 'shoulder',
	RT: 'shoulder',
	VIEW: 'system',
	MENU: 'system',
	LS: 'stick',
	RS: 'stick',
	UP: 'dpad',
	DOWN: 'dpad',
	LEFT: 'dpad',
	RIGHT: 'dpad',
};

/**
 * A controller button drawn the way it looks on the pad in use: face buttons
 * as round buttons (in Xbox and PlayStation colours on those pads, plain on a
 * Steam Deck or Switch), bumpers and triggers as shoulder tabs, sticks as a
 * ring, the d-pad as a cross key. The label is the pad's own (A / ✕ / L1 …).
 */
export function PadCap({ btn, className = '' }: { btn: BtnName; className?: string }) {
	const { family } = usePadState();
	const icon = family === 'deck' ? DECK_ICONS[btn] : undefined;
	return (
		<kbd className={`pad-cap pad-cap-${KIND[btn]} ${className}`} data-family={family} data-btn={btn} aria-hidden="true">
			{icon ?? padCap(btn)}
		</kbd>
	);
}

/** The Steam Deck prints icons, not words, on its View and Menu buttons:
 *  two overlapping windows for View, three bars for Menu. */
const DECK_ICONS: Partial<Record<BtnName, ReactElement>> = {
	VIEW: (
		<svg
			className="pad-cap-svg"
			viewBox="0 0 20 20"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.8"
			strokeLinejoin="round"
		>
			<rect x="7" y="3.5" width="10" height="8" rx="1.6" />
			<rect x="3" y="8.5" width="10" height="8" rx="1.6" fill="currentColor" />
		</svg>
	),
	MENU: (
		<svg
			className="pad-cap-svg"
			viewBox="0 0 20 20"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
		>
			<path d="M4 6h12M4 10h12M4 14h12" />
		</svg>
	),
};
