import { Fragment, type ReactNode } from 'react';

/**
 * Bold every number in a line of text, so the counts in a goal read at a glance.
 *
 * A playtester asked for exactly this: in "25 animals across the preserve
 * (10 now)" the two numbers are the whole point, and at HUD size they sat in
 * the sentence at the same weight as every other word. Digits with an optional
 * thousands separator or decimal ("1,200", "2.5") are treated as one number.
 */
export function withStrongNumbers(text: string): ReactNode {
	if (!text || !/\d/.test(text)) return text;
	const parts = text.split(/(\d[\d.,]*\d|\d)/);
	return parts.map((part, i) =>
		i % 2 === 1 ? (
			<b key={i} className="num-strong">
				{part}
			</b>
		) : (
			<Fragment key={i}>{part}</Fragment>
		),
	);
}
