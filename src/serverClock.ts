// The server's clock, as seen from here.
//
// Readiness is decided on the server: a node regrows NODE_REGEN_SECONDS after
// its `harvestedAt`, a plant is ready at harvestReadyAt(), and both of those are
// server timestamps. The client used to compare them against its own
// Date.now(), so a device whose clock ran a few seconds fast saw a node as
// ready, let the player (or the Round Up dog) gather it, and the server said
// "still regrowing". That was the most refused action on /dashboard (Problems)
// by a wide margin, with notReadyYet behind it for the same reason.
//
// Every snapshot carries `serverTime`, so the gap is measured on each one that
// arrives. The measurement is taken when the response lands, after the trip
// back, so it reads the server as slightly EARLIER than it is. That errs the
// right way: a node shows as ready a moment late, never a moment early.
//
// Anything that compares a server timestamp with "now" should use serverNow().
// Local-only timing (animations, input idle, tutorial pacing) stays on
// Date.now().

let offset = 0;
let lastStamp = 0;

/** Record the `serverTime` of a snapshot that just arrived. A stamp already
 *  seen is ignored: an optimistic patch, or a snapshot served again from the
 *  ETag cache, carries an old serverTime and would make the server look late. */
export function noteServerTime(serverTime: unknown): void {
	const t = Number(serverTime);
	if (!Number.isFinite(t) || t <= 0 || t === lastStamp) return;
	lastStamp = t;
	offset = t - Date.now();
}

/** The current time on the server's clock, in ms since the epoch. */
export function serverNow(): number {
	return Date.now() + offset;
}

/** For tests. */
export function resetServerClock(): void {
	offset = 0;
	lastStamp = 0;
}
