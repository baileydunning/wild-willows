// The tutorial's guide arrow: one small, soft arrow that floats beside whatever
// the current step is about, so a new caretaker can see where to go without the
// card having to describe the screen.
//
// A step names its targets in priority order (see `arrow` in Tutorial.tsx) and
// the first one that can be found wins, so a step can say "the Craft button if
// crafting is open, otherwise the hammer that opens it". Two kinds of target:
//   • { dom }   a CSS selector for something in the interface
//   • { world } something in the meadow, looked up by the world scene, which
//               writes its canvas position to bridge.shared.tutorialPoint
// There is only ever one arrow, it never covers what it points at, and it goes
// the moment the step is done or changes. When the thing is off screen the arrow
// sits at the edge of the screen and points toward it.
//
// Purely a hint: every step's card says in words what to do, so nothing here is
// needed to finish the tutorial.

import { useEffect, useRef } from 'react';
import { bridge } from '../game/bridge';

export type ArrowTarget = { dom: string; side?: 'right' } | { world: string };

// Arrow box, CSS px. Was 44, which a playtester on a 1440p monitor read past
// without noticing; the ring on the target (TARGET_CLASS) is the other half.
const SIZE = 56;
// Put on a DOM target while the arrow points at it: a pulsing ring around the
// button itself, so the thing to press stands out, not just the arrow.
const TARGET_CLASS = 'tut-target';
const GAP = 6; // between the arrow's tip and what it points at
const EDGE = 30; // how far in from the screen edge an off-screen arrow sits

function visibleRect(el: Element): DOMRect | null {
	const r = el.getBoundingClientRect();
	if (r.width < 2 || r.height < 2) return null;
	if (r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) return null;
	const cs = getComputedStyle(el);
	if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) return null;
	// Something on top of it (a menu's dimmed backdrop over the menu bar) means
	// the player can't see or press it, so there is nothing to point at.
	const hit = document.elementFromPoint(
		Math.min(innerWidth - 1, Math.max(0, (r.left + r.right) / 2)),
		Math.min(innerHeight - 1, Math.max(0, (r.top + r.bottom) / 2)),
	);
	if (hit && hit !== el && !el.contains(hit)) return null;
	return r;
}

/** Arrow placement for an on-screen box: above it pointing down when there is
 *  room, otherwise beside it (things in the top-left corner) or below it. */
function besideBox(r: { left: number; top: number; right: number; bottom: number }, side?: 'right') {
	const cx = (r.left + r.right) / 2;
	const cy = (r.top + r.bottom) / 2;
	if (side === 'right' && r.right + SIZE + GAP + 8 < innerWidth)
		return { x: r.right + GAP + SIZE / 2, y: cy, angle: 180 };
	if (r.top > SIZE + GAP + 8) return { x: cx, y: r.top - GAP - SIZE / 2, angle: 90 };
	if (cx < innerWidth / 2 && r.right + SIZE + GAP + 8 < innerWidth)
		return { x: r.right + GAP + SIZE / 2, y: cy, angle: 180 };
	return { x: cx, y: r.bottom + GAP + SIZE / 2, angle: -90 };
}

/** `overUi`: keep showing while a menu or picker covers the world. Only for a
 *  step carried out in that menu; otherwise the arrow waits for it to close. */
export function TutorialArrow({ targets, overUi = false }: { targets: ArrowTarget[] | null; overUi?: boolean }) {
	const ref = useRef<HTMLDivElement>(null);
	// The targets change identity on every render of the card; what matters is
	// whether they say something different.
	const key = targets ? JSON.stringify(targets) : '';

	useEffect(() => {
		const el = ref.current;
		if (!el) return;
		const list: ArrowTarget[] = key ? JSON.parse(key) : [];
		let ringed: Element | null = null;
		const ring = (node: Element | null) => {
			if (node === ringed) return;
			ringed?.classList.remove(TARGET_CLASS);
			node?.classList.add(TARGET_CLASS);
			ringed = node;
		};
		const hide = () => {
			ring(null);
			if (el.dataset.on) {
				delete el.dataset.on;
				for (const a of ['data-dx', 'data-dy', 'data-tx', 'data-ty']) el.removeAttribute(a);
			}
		};
		hide(); // a new step starts with nothing on screen until its target is found
		if (!list.length) {
			bridge.shared.tutorialWorld = null;
			return;
		}
		let raf = 0;
		const tick = () => {
			raf = requestAnimationFrame(tick);
			if (!overUi && bridge.shared.uiBlocking) {
				hide();
				return;
			}
			let spot: { x: number; y: number; angle: number } | null = null;
			let worldWanted: string | null = null;
			let rel: { dx: number; dy: number } | null = null;
			let target: { x: number; y: number } | null = null;
			let ringNode: Element | null = null;
			for (const tgt of list) {
				if ('dom' in tgt) {
					const node = document.querySelector(tgt.dom);
					const r = node && visibleRect(node);
					if (r) {
						spot = besideBox(r, tgt.side);
						ringNode = node;
						break;
					}
					continue;
				}
				worldWanted = tgt.world;
				const p = bridge.shared.tutorialPoint;
				const canvas = document.querySelector('.game-screen canvas') as HTMLCanvasElement | null;
				// Not found in the world (yet, or at all right now): try the next
				// target. A world target can therefore lead a list that falls back to
				// a button, as the place-it step does.
				if (!p || !canvas) continue;
				const cr = canvas.getBoundingClientRect();
				const sx = cr.width / (canvas.width || cr.width);
				const sy = cr.height / (canvas.height || cr.height);
				const x = cr.left + p.x * sx;
				const y = cr.top + p.y * sy;
				const lift = p.lift * sy;
				target = { x, y };
				const ps = bridge.shared.playerScreen;
				if (ps) rel = { dx: Math.round((p.x - ps.x) * sx), dy: Math.round((p.y - ps.y) * sy) };
				const inside = x > EDGE && x < innerWidth - EDGE && y > EDGE + lift && y < innerHeight - EDGE;
				if (inside) {
					spot = { x, y: y - lift - GAP - SIZE / 2, angle: 90 };
				} else {
					// Off screen: sit on the edge, pointing the way to walk.
					const ccx = innerWidth / 2;
					const ccy = innerHeight / 2;
					const ang = Math.atan2(y - ccy, x - ccx);
					const kx = (innerWidth / 2 - EDGE) / Math.max(1e-6, Math.abs(Math.cos(ang)));
					const ky = (innerHeight / 2 - EDGE) / Math.max(1e-6, Math.abs(Math.sin(ang)));
					const k = Math.min(kx, ky);
					spot = { x: ccx + Math.cos(ang) * k, y: ccy + Math.sin(ang) * k, angle: (ang * 180) / Math.PI };
				}
				break;
			}
			bridge.shared.tutorialWorld = worldWanted;
			if (!spot) {
				hide();
				return;
			}
			ring(ringNode);
			el.style.transform = `translate(${spot.x - SIZE / 2}px, ${spot.y - SIZE / 2}px)`;
			el.style.setProperty('--tut-arrow-angle', `${spot.angle}deg`);
			if (rel && target) {
				// Where the target is on the page and from the caretaker, for anyone
				// (or any test) steering toward it.
				el.dataset.dx = String(rel.dx);
				el.dataset.dy = String(rel.dy);
				el.dataset.tx = String(Math.round(target.x));
				el.dataset.ty = String(Math.round(target.y));
			}
			if (!el.dataset.on) el.dataset.on = '1';
		};
		raf = requestAnimationFrame(tick);
		return () => {
			cancelAnimationFrame(raf);
			bridge.shared.tutorialWorld = null;
			hide();
		};
	}, [key, overUi]);

	return (
		<div ref={ref} className="tutorial-arrow" aria-hidden="true">
			<div className="tutorial-arrow-turn">
				<svg className="tutorial-arrow-bob" viewBox="0 0 26 26" width={SIZE} height={SIZE}>
					{/* points right at 0deg; rotated to face its target */}
					<path
						d="M5 9.5 H13 V5.5 L21.5 13 L13 20.5 V16.5 H5 Q3.5 16.5 3.5 15 V11 Q3.5 9.5 5 9.5 Z"
						strokeLinejoin="round"
					/>
				</svg>
			</div>
		</div>
	);
}
