/**
 * What the renderer can and can't do on this browser, for the UI to warn about.
 *
 * Two playtest reports traced back here:
 *  - Firefox: the world froze mid-session, then every reload came up washed
 *    blue-white "as if snowed", even on a new save. That is Phaser falling back
 *    to its Canvas renderer after the browser turned WebGL off (it does that for
 *    the rest of the session after a GPU hiccup). Canvas can't tint, and the
 *    ground, foliage and animal colors are all tints over pale base art.
 *  - Tor: crafting and journal pictures were blank. Tor blocks reading pixels
 *    back out of a canvas, which is how the world's sprites become UI icons.
 *
 * Neither is fixable from inside the page, so the job is to say so plainly
 * instead of leaving the player with a game that just looks broken.
 */

export type GraphicsIssue = 'none' | 'canvas' | 'lost';

let issue: GraphicsIssue = 'none';
const subs = new Set<(i: GraphicsIssue) => void>();

export function graphicsIssue(): GraphicsIssue {
	return issue;
}

export function setGraphicsIssue(next: GraphicsIssue) {
	if (next === issue) return;
	issue = next;
	for (const fn of subs) fn(issue);
}

export function subscribeGraphics(fn: (i: GraphicsIssue) => void): () => void {
	subs.add(fn);
	return () => subs.delete(fn);
}

let readbackOk: boolean | null = null;

/**
 * Can this page read pixels back out of a canvas? False under Tor and under
 * Firefox's resist-fingerprinting mode, which hand back blank or randomized
 * data instead. Checked once by drawing a solid color and reading it back.
 */
export function canvasReadbackWorks(): boolean {
	if (readbackOk !== null) return readbackOk;
	try {
		const c = document.createElement('canvas');
		c.width = c.height = 4;
		const ctx = c.getContext('2d');
		if (!ctx) return (readbackOk = false);
		ctx.fillStyle = '#c83214';
		ctx.fillRect(0, 0, 4, 4);
		const d = ctx.getImageData(0, 0, 4, 4).data;
		let ok = true;
		for (let i = 0; i < d.length; i += 4) {
			if (d[i] !== 0xc8 || d[i + 1] !== 0x32 || d[i + 2] !== 0x14 || d[i + 3] !== 255) {
				ok = false;
				break;
			}
		}
		readbackOk = ok;
	} catch {
		readbackOk = false;
	}
	return readbackOk;
}
