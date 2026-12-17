// Off-screen culling for the world's static scenery.
//
// An outdoor area is mostly scenery that never moves: the ground tiles under the
// playable field, the overgrown surround past its edge (a tall-grass sprite on
// nearly every tile), and the line of growth that marks the boundary. In the
// meadow that is ~10,000 of its ~11,000 display objects, while the camera only
// ever shows a few hundred of them.
//
// Phaser does not cull for us. Every visible object is still sent to the GPU
// each frame, and in Phaser 4 that costs real time per object even when it lands
// off screen: with software WebGL (a Chromebook with a blocklisted GPU) the
// meadow ran at half the frame rate it could with the off-screen ones hidden.
//
// So the scenery is bucketed once into a coarse grid, and each frame only the
// cells near the view are shown. Cells change rarely (the camera crosses a cell
// every few seconds of walking), and only the objects in cells that came into or
// out of range are touched, so the per-frame cost is a few comparisons.

import type Phaser from 'phaser';

type Cullable = Phaser.GameObjects.GameObject &
	Phaser.GameObjects.Components.Visible & {
		getBounds(): Phaser.Geom.Rectangle;
	};

/** A world rectangle, as Phaser's camera worldView gives it. */
export interface ViewRect {
	x: number;
	y: number;
	width: number;
	height: number;
}

export class StaticCuller {
	private cells = new Map<string, Cullable[]>();
	/** How many shown cells each object is in (an object can straddle cells). */
	private refs = new Map<Cullable, number>();
	private shown = new Set<string>();
	private lastRange = '';

	/** @param cellPx grid cell size in world px
	 *  @param marginPx extra world px kept shown around the view on every side */
	constructor(
		private readonly cellPx = 256,
		private readonly marginPx = 96,
	) {}

	get size(): number {
		return this.refs.size;
	}

	/** Register static objects. Their bounds are read once, now: anything that
	 *  moves, scales or animates afterwards must not be added. Each is hidden
	 *  until the first update() shows the cells around the view. */
	add(objs: Iterable<Cullable>) {
		for (const o of objs) {
			if (this.refs.has(o)) continue;
			const b = o.getBounds();
			const cx0 = Math.floor(b.x / this.cellPx);
			const cy0 = Math.floor(b.y / this.cellPx);
			const cx1 = Math.floor((b.x + b.width) / this.cellPx);
			const cy1 = Math.floor((b.y + b.height) / this.cellPx);
			for (let cy = cy0; cy <= cy1; cy++) {
				for (let cx = cx0; cx <= cx1; cx++) {
					const k = `${cx},${cy}`;
					let list = this.cells.get(k);
					if (!list) this.cells.set(k, (list = []));
					list.push(o);
				}
			}
			this.refs.set(o, 0);
			o.setVisible(false);
		}
		this.lastRange = ''; // re-evaluate on the next update
	}

	/** Show the cells overlapping `view` (plus the margin), hide the rest.
	 *  Pass every rectangle the camera might show this frame; they are unioned. */
	update(...views: ViewRect[]) {
		if (!this.refs.size) return;
		let x0 = Infinity,
			y0 = Infinity,
			x1 = -Infinity,
			y1 = -Infinity;
		for (const v of views) {
			if (!(v.width > 0 && v.height > 0)) continue;
			x0 = Math.min(x0, v.x);
			y0 = Math.min(y0, v.y);
			x1 = Math.max(x1, v.x + v.width);
			y1 = Math.max(y1, v.y + v.height);
		}
		if (x0 === Infinity) return; // no usable view yet: leave things as they are
		const m = this.marginPx;
		const cx0 = Math.floor((x0 - m) / this.cellPx);
		const cy0 = Math.floor((y0 - m) / this.cellPx);
		const cx1 = Math.floor((x1 + m) / this.cellPx);
		const cy1 = Math.floor((y1 + m) / this.cellPx);
		const range = `${cx0},${cy0},${cx1},${cy1}`;
		if (range === this.lastRange) return;
		this.lastRange = range;

		const next = new Set<string>();
		for (let cy = cy0; cy <= cy1; cy++) {
			for (let cx = cx0; cx <= cx1; cx++) {
				const k = `${cx},${cy}`;
				if (this.cells.has(k)) next.add(k);
			}
		}
		// Show what came into range before hiding what left it, so an object in
		// both an old and a new cell never blinks.
		for (const k of next) {
			if (this.shown.has(k)) continue;
			for (const o of this.cells.get(k)!) {
				const n = this.refs.get(o)! + 1;
				this.refs.set(o, n);
				if (n === 1) o.setVisible(true);
			}
		}
		for (const k of this.shown) {
			if (next.has(k)) continue;
			for (const o of this.cells.get(k)!) {
				const n = this.refs.get(o)! - 1;
				this.refs.set(o, n);
				if (n === 0) o.setVisible(false);
			}
		}
		this.shown = next;
	}
}
