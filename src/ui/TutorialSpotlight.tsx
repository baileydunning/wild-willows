// Dims the screen around one piece of the interface while a tutorial card is
// explaining it, so the player knows where to look.
//
// A playtester said that while the tutorial talked about the interface "so many
// information popped out all at once it was kinda hard to focus", and asked for
// the game behind to dim for a moment. This does that only on cards that
// explain something on screen (the meadow card, the goals board), never on a
// card that asks the player to go and do something in the world.
//
// It is one element with a huge box-shadow: the element itself is a clear hole
// over the target and the shadow is the dimming. pointer-events: none on it, so
// the player can still hover the meadow card's ? hints, and the guide arrow's
// elementFromPoint check sees straight through it.

import { useEffect, useRef } from 'react';

const PAD = 6; // breathing room between the target and the edge of the hole

export function TutorialSpotlight({ selector }: { selector: string | null }) {
	const ref = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const el = ref.current;
		if (!el || !selector) return;
		let raf = 0;
		let last = '';
		const tick = () => {
			const target = document.querySelector(selector);
			const r = target?.getBoundingClientRect();
			if (!r || r.width < 2 || r.height < 2) {
				if (last !== 'none') {
					el.style.opacity = '0';
					last = 'none';
				}
			} else {
				const next = `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}`;
				if (next !== last) {
					el.style.left = `${r.left - PAD}px`;
					el.style.top = `${r.top - PAD}px`;
					el.style.width = `${r.width + PAD * 2}px`;
					el.style.height = `${r.height + PAD * 2}px`;
					el.style.opacity = '1';
					last = next;
				}
			}
			raf = requestAnimationFrame(tick);
		};
		tick();
		return () => cancelAnimationFrame(raf);
	}, [selector]);

	if (!selector) return null;
	return <div ref={ref} className="tutorial-spotlight" aria-hidden="true" />;
}
