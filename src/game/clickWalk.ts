// Click to move: the walk itself, with no Phaser in it, so the rules about when a
// walk ends can be tested without a scene (tests/unit/click-walk.test.ts).
// WorldScene decides what a click means and draws the ring; this holds the one
// walk in progress and everything that has to be forgotten when it ends.

/** How long a walk may make no progress before it gives up. */
export const WALK_STUCK_MS = 350;
/** Close enough to the clicked spot to count as standing on it (px). */
export const WALK_ARRIVE_PX = 6;

export interface WalkTarget {
	x: number;
	y: number;
	/** The press that asked for this, so that same press does not go on to cancel
	 *  it. The DOM event rather than Phaser's `downTime`, which keeps its old value
	 *  when a second button goes down while the first is held. */
	click: unknown;
	/** Stop early once this is true (in reach of the thing you clicked). */
	arrived?: () => boolean;
	/** Run on arrival: use the thing, or the tool on the tile. */
	onArrive?: () => void;
	/** Said if the walk gets stuck before arriving (a pond in the way). */
	stuckToast?: string;
}

export class ClickWalk {
	private current: WalkTarget | null = null;
	private stuckMs = 0;

	/** `onEnd` runs whenever a walk stops for any reason: the scene hides its ring. */
	constructor(private onEnd: () => void = () => {}) {}

	get target(): Readonly<WalkTarget> | null {
		return this.current;
	}

	/** Start walking. Replaces any walk in progress, and its action with it. */
	start(target: WalkTarget) {
		this.current = target;
		this.stuckMs = 0;
	}

	/** Forget the walk and whatever it was going to do. */
	cancel() {
		this.stuckMs = 0;
		if (!this.current) return;
		this.current = null;
		this.onEnd();
	}

	/** Cancel only a walk with something to do at the end of it. Switching tools
	 *  changes what that would be; a plain stroll does not care. */
	cancelAction() {
		if (this.current?.onArrive) this.cancel();
	}

	/** A click landed. It ends the walk in progress unless it is the one that
	 *  started it, so doing something else always drops the pending action. */
	clicked(click: unknown) {
		if (this.current && this.current.click !== click) this.cancel();
	}

	/**
	 * Which way to step from here, or null when there is nowhere to go.
	 * `interrupted` is any real movement input, or an open panel: it ends the walk
	 * rather than pausing it. Arriving ends the walk BEFORE running its action, so
	 * the action can never run twice and is free to start something new.
	 */
	steer(px: number, py: number, interrupted: boolean): { vx: number; vy: number } | null {
		const w = this.current;
		if (!w) return null;
		if (interrupted) {
			this.cancel();
			return null;
		}
		const dx = w.x - px;
		const dy = w.y - py;
		const d = Math.hypot(dx, dy);
		if (w.arrived?.() || d <= WALK_ARRIVE_PX) {
			this.cancel();
			w.onArrive?.();
			return null;
		}
		return { vx: dx / d, vy: dy / d };
	}

	/** Don't step past the spot that was clicked, unless it can't be stood on. */
	limitStep(
		px: number,
		py: number,
		nx: number,
		ny: number,
		blocked: (x: number, y: number) => boolean,
	): { x: number; y: number } {
		const w = this.current;
		if (w && Math.hypot(nx - px, ny - py) > Math.hypot(w.x - px, w.y - py) && !blocked(w.x, w.y))
			return { x: w.x, y: w.y };
		return { x: nx, y: ny };
	}

	/** Note whether this step got anywhere. A walk held up by water or a wall gives
	 *  up after a moment; returns what to say about it, if anything. */
	stepped(moved: boolean, dtMs: number): string | undefined {
		if (!this.current) return undefined;
		this.stuckMs = moved ? 0 : this.stuckMs + dtMs;
		if (this.stuckMs <= WALK_STUCK_MS) return undefined;
		const say = this.current.stuckToast;
		this.cancel();
		return say;
	}
}
