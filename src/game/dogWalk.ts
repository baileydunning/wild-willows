// The dogs in the world (src/dogs.ts): where each one is, how it moves, and how
// it is met.
//
// A dog roams the whole preserve. Each spends a while in one area, wandering
// all over it at its own pace (a trot to somewhere, a pause, a sniff), then
// moves on to another of the areas you have opened; you come across your dogs
// as you go. Which area a dog is in follows from the time and its breed alone
// (dogAreaAt below), so it is the same on every redraw and needs nothing saved.
//
// Hold interact beside a dog and it follows you everywhere, walking the
// caretaker's own path: it steers for the footsteps you left rather than
// straight at you, so it goes round a pond or a tree the way you did, and it
// stops a little way back rather than crowding you. Hold again and it goes off
// exploring from wherever you are. One dog follows at a time.
//
// Dogs never go toward wildlife. Nothing here looks at animals at all: a
// roaming dog picks open ground at random, and a dog with you only follows you.
//
// Dogs sleep too. A roaming dog now and then lies down for a nap at the end
// of a trot. One following you lies down beside you once you have stood still
// a while, and gets up when you set off. When you go to bed it curls up
// beside the bed and sleeps until you wake. A pat wakes any of them.
//
// Kept apart from the scene's rebuilt layers on purpose: a dog keeps walking
// while the area around it redraws, and the one with you crosses from area to
// area with the caretaker.

import Phaser from 'phaser';
import { tex } from './sprites/canvas';
import { DOG_SLEEP_FRAMES, DOG_SPRITES, DOG_WALK_FRAMES } from './sprites/dogs';

const TILE = 32;
/** How far back a following dog stops. */
const HEEL = 34;
/** Further than this and the dog is lost: it catches up at once (a door, a gate). */
const LOST = TILE * 7;
/** How long a press must last to count as a hold. */
export const DOG_HOLD_MS = 450;
/** How long a roaming dog stays in one area before it moves on. */
export const DOG_STAY_MS = 6 * 60_000;
/** How often the roaming schedule is looked at. */
const RESCHEDULE_S = 2;
/** World pixels walked per walk frame at an amble: one stride is four frames.
 *  A faster dog takes longer strides rather than quicker ones (see step()), so
 *  its legs never blur. */
const STRIDE_PX = 7;
/** The amble the stride is measured at, in pixels a second. */
const AMBLE = 55;
/** The fastest a dog goes, catching up: about the caretaker's walking pace. */
const MAX_FOLLOW = 165;
/** Displayed at this fraction of the sprite's size. */
const DISPLAY = 0.62;
/** How likely a roaming dog is to lie down for a nap when it stops. */
const NAP_CHANCE = 0.12;
/** A roaming nap lasts between these many seconds. */
const NAP_S = [25, 55] as const;
/** A following dog lies down after you have stood still this long (s). */
const SETTLE_S = 20;
/** How far from the bed's middle a dog lies down at bedtime (px). */
const BED_GAP = 56;

export interface DogInWorld {
	biome: string;
	breed: string;
	/** What the prompt calls it: its name, or its breed's name. */
	name: string;
	/** Following the caretaker rather than roaming. */
	companion: boolean;
}

/** A small, stable number from a breed id, so each dog keeps its own schedule. */
function seedOf(id: string): number {
	let h = 0;
	for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
	return h;
}

/**
 * Which of the opened areas a roaming dog is in at `now`. Each dog stays
 * DOG_STAY_MS in an area and then moves on to the next on its round.
 */
export function dogAreaAt(breed: string, areas: readonly string[], now: number): string | null {
	if (!areas.length) return null;
	const slot = Math.floor(now / DOG_STAY_MS);
	// Each dog makes its round of the areas in an order of its own (the areas
	// sorted by a hash of dog and area), so it visits every one in turn and two
	// dogs are seldom in step.
	const order = [...areas].sort((a, b) => seedOf(breed + a) - seedOf(breed + b) || (a < b ? -1 : 1));
	return order[(seedOf(breed) + slot) % order.length];
}

interface Live {
	dog: DogInWorld;
	img: Phaser.GameObjects.Image;
	shadow: Phaser.GameObjects.Ellipse;
	/** Where it is standing, without the walking bob. */
	x: number;
	y: number;
	/** Roaming: the spot it is heading for, and when it next picks one. */
	wander?: { x: number; y: number };
	nextWanderAt: number;
	/** Walking off the edge of the area, to roam somewhere else. */
	leaving?: { x: number; y: number; until: number };
	moving: boolean;
	hop: number;
	/** Distance walked, for the walk frames. */
	stride: number;
	frame: string;
	/** Asleep until `until` (on the walker's clock); `withYou` while you are in
	 *  bed, so following you does not wake it; `zAt` the next floating z. */
	sleep?: { until: number; withYou: boolean; zAt: number };
	/** Seconds the caretaker has stood still beside a following dog. */
	stillFor: number;
}

interface Bounds {
	x0: number;
	y0: number;
	x1: number;
	y1: number;
}

export class DogWalker {
	private live = new Map<string, Live>();
	private area = '';
	private areas: string[] = [];
	private dogs: DogInWorld[] = [];
	/** A dog let go here stays here until its next move, rather than vanishing. */
	private parked = new Map<string, { area: string; until: number }>();
	/** The caretaker's recent footsteps, oldest first, for a following dog. */
	private crumbs: { x: number; y: number }[] = [];
	private clock = 0;
	private nextScheduleAt = 0;
	/** How fast the caretaker is walking, smoothed: a following dog keeps up with
	 *  boots and every other quickening, without racing ahead of a stroll. */
	private playerSpeed = 0;
	private lastPlayer: { x: number; y: number } | null = null;
	private pressTimer: Phaser.Time.TimerEvent | null = null;
	private pressFired = false;

	constructor(
		private scene: Phaser.Scene,
		private handlers: {
			tap: (biome: string) => void;
			hold: (biome: string) => void;
			allowed: () => boolean;
			/** Whether a dog's feet may stand at this point (water, walls, buildings). */
			blocked: (x: number, y: number) => boolean;
			/** The ground a roaming dog may wander, in pixels. */
			bounds: () => Bounds;
			now?: () => number;
		},
	) {}

	private now() {
		return this.handlers.now ? this.handlers.now() : Date.now();
	}

	/** The area a dog that is not following should be in right now. */
	private homeArea(d: DogInWorld): string | null {
		const park = this.parked.get(d.biome);
		const now = this.now();
		if (park && now < park.until) return park.area;
		if (park) this.parked.delete(d.biome);
		return dogAreaAt(d.breed, this.areas, now);
	}

	/**
	 * Bring the dogs in line with the save: draw the ones that are in `area`
	 * (roaming here, plus the one following), send off the ones whose time here
	 * is up. Cheap when nothing changed, so it can run on every redraw.
	 */
	sync(area: string, dogs: DogInWorld[], player: { x: number; y: number }, areas: string[]) {
		const arrived = area !== this.area;
		this.area = area;
		this.areas = areas;
		if (arrived) this.crumbs = [];
		// A dog just let go stays in this area until its next move.
		for (const d of dogs) {
			const was = this.dogs.find((o) => o.biome === d.biome);
			if (was?.companion && !d.companion) {
				const now = this.now();
				this.parked.set(d.biome, { area, until: (Math.floor(now / DOG_STAY_MS) + 2) * DOG_STAY_MS });
			}
			if (d.companion) this.parked.delete(d.biome);
		}
		this.dogs = dogs;
		this.schedule(player, arrived);
	}

	private schedule(player: { x: number; y: number }, arrived: boolean) {
		const want = new Map<string, DogInWorld>();
		for (const d of this.dogs) if (d.companion || this.homeArea(d) === this.area) want.set(d.biome, d);

		for (const [biome, l] of this.live) {
			const w = want.get(biome);
			if (w && w.breed === l.dog.breed) continue;
			// Still yours, just due somewhere else: it walks off rather than
			// vanishing. Gone from the save, or you have just walked in: drop it.
			const stillYours = this.dogs.some((d) => d.biome === biome && d.breed === l.dog.breed);
			if (stillYours && !arrived) {
				if (!l.leaving) l.leaving = { ...this.nearestEdge(l.x, l.y), until: this.clock + 10 };
				l.dog = { ...l.dog, companion: false };
				continue;
			}
			this.drop(biome);
		}
		for (const [biome, d] of want) {
			const l = this.live.get(biome);
			if (l) {
				l.dog = d;
				l.leaving = undefined;
				// One crossing into a new area with you appears beside you.
				if (d.companion && arrived) this.place(l, player.x - 26, player.y + 8);
				continue;
			}
			let start: { x: number; y: number } | null;
			if (d.companion) start = { x: player.x - 26, y: player.y + 8 };
			// Already here when you walked in: somewhere on the open ground. Arriving
			// while you are here: it trots in from an edge.
			else start = arrived ? this.openSpot() : this.edgeSpot();
			if (!start) continue;
			this.live.set(biome, this.create(d, start.x, start.y));
		}
	}

	private drop(biome: string) {
		const l = this.live.get(biome);
		if (!l) return;
		l.img.destroy();
		l.shadow.destroy();
		this.live.delete(biome);
	}

	private textureFor(key: string) {
		const s = DOG_SPRITES[key] || DOG_WALK_FRAMES[key] || DOG_SLEEP_FRAMES[key];
		if (s && !this.scene.textures.exists(key)) tex(this.scene, key, s.w, s.h, s.draw);
	}

	private create(dog: DogInWorld, x: number, y: number): Live {
		const key = `dog-${dog.breed}`;
		for (const k of [key, `${key}-walk1`, `${key}-walk2`, `${key}-sleep`]) this.textureFor(k);
		const s = DOG_SPRITES[key];
		const shadow = this.scene.add.ellipse(x, y, 26, 7, 0x1a2012, 0.18).setDepth(2);
		const img = this.scene.add.image(x, y, key).setOrigin(0.5, 1);
		if (s) img.setDisplaySize(s.w * DISPLAY, s.h * DISPLAY);
		img.setInteractive({ useHandCursor: true });
		img.on('pointerdown', () => this.pressStart(dog.biome));
		img.on('pointerup', () => this.pressEnd(dog.biome));
		img.on('pointerout', () => this.pressCancel());
		const l: Live = {
			dog,
			img,
			shadow,
			x,
			y,
			nextWanderAt: this.clock + 0.5 + Math.random() * 2,
			moving: false,
			hop: 0,
			stride: 0,
			frame: key,
			stillFor: 0,
		};
		this.draw(l);
		return l;
	}

	private place(l: Live, x: number, y: number) {
		l.x = x;
		l.y = y;
		this.draw(l);
	}

	// ── where a roaming dog can be ──

	/** True when a dog can walk in a straight line from one point to the other. */
	private clear(x0: number, y0: number, x1: number, y1: number) {
		const d = Math.hypot(x1 - x0, y1 - y0);
		const n = Math.max(1, Math.ceil(d / 10));
		for (let i = 1; i <= n; i++) {
			const t = i / n;
			if (this.handlers.blocked(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return false;
		}
		return true;
	}

	private inBounds(x: number, y: number) {
		const b = this.handlers.bounds();
		return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
	}

	/** Somewhere open anywhere in the area. */
	private openSpot(): { x: number; y: number } | null {
		const b = this.handlers.bounds();
		for (let i = 0; i < 40; i++) {
			const x = b.x0 + Math.random() * (b.x1 - b.x0);
			const y = b.y0 + Math.random() * (b.y1 - b.y0);
			if (!this.handlers.blocked(x, y)) return { x, y };
		}
		return null;
	}

	/** Somewhere open just inside an edge, for a dog arriving from another area. */
	private edgeSpot(): { x: number; y: number } | null {
		const b = this.handlers.bounds();
		for (let i = 0; i < 40; i++) {
			const side = Math.floor(Math.random() * 4);
			const u = Math.random();
			const x = side === 0 ? b.x0 + 4 : side === 1 ? b.x1 - 4 : b.x0 + u * (b.x1 - b.x0);
			const y = side === 2 ? b.y0 + 4 : side === 3 ? b.y1 - 4 : b.y0 + u * (b.y1 - b.y0);
			if (!this.handlers.blocked(x, y)) return { x, y };
		}
		return this.openSpot();
	}

	private nearestEdge(x: number, y: number) {
		const b = this.handlers.bounds();
		const opts = [
			{ x: b.x0, y, d: x - b.x0 },
			{ x: b.x1, y, d: b.x1 - x },
			{ x, y: b.y0, d: y - b.y0 },
			{ x, y: b.y1, d: b.y1 - y },
		].sort((p, q) => p.d - q.d);
		return { x: opts[0].x, y: opts[0].y };
	}

	/** The next place a roaming dog trots to: open ground a few tiles away, with a
	 *  clear line to it, so over time it covers the whole area. */
	private pickSpot(l: Live): { x: number; y: number } | null {
		for (let i = 0; i < 14; i++) {
			const a = Math.random() * Math.PI * 2;
			const r = TILE * (2 + Math.random() * 5);
			const x = l.x + Math.cos(a) * r;
			const y = l.y + Math.sin(a) * r * 0.7;
			if (!this.inBounds(x, y) || this.handlers.blocked(x, y)) continue;
			if (this.clear(l.x, l.y, x, y)) return { x, y };
		}
		return null;
	}

	// ── presses on the dog itself, by mouse or touch: a tap pets, a hold
	// asks it to follow (or to go off exploring) ──
	private pressStart(biome: string) {
		if (!this.handlers.allowed()) return;
		this.pressCancel();
		this.pressFired = false;
		this.pressTimer = this.scene.time.delayedCall(DOG_HOLD_MS, () => {
			this.pressFired = true;
			this.pressTimer = null;
			this.handlers.hold(biome);
		});
	}
	private pressEnd(biome: string) {
		if (!this.pressTimer) return;
		this.pressCancel();
		if (!this.pressFired) this.handlers.tap(biome);
	}
	private pressCancel() {
		this.pressTimer?.remove(false);
		this.pressTimer = null;
	}

	update(dt: number, player: { x: number; y: number }) {
		this.clock += dt;
		if (this.lastPlayer && dt > 0) {
			const v = Math.hypot(player.x - this.lastPlayer.x, player.y - this.lastPlayer.y) / dt;
			// a jump through a door is not walking
			if (v < 600) this.playerSpeed += (v - this.playerSpeed) * Math.min(1, dt * 4);
		}
		this.lastPlayer = { x: player.x, y: player.y };
		if (this.clock >= this.nextScheduleAt) {
			this.nextScheduleAt = this.clock + RESCHEDULE_S;
			this.schedule(player, false);
		}
		const last = this.crumbs[this.crumbs.length - 1];
		if (!last || Math.hypot(player.x - last.x, player.y - last.y) > 6) {
			this.crumbs.push({ x: player.x, y: player.y });
			if (this.crumbs.length > 80) this.crumbs.shift();
		}
		for (const [biome, l] of this.live) {
			if (l.leaving) {
				l.sleep = undefined;
				this.step(l, l.leaving, 70 * dt, 70);
				const there = Math.hypot(l.leaving.x - l.x, l.leaving.y - l.y) < 6;
				if (there || this.clock > l.leaving.until) {
					this.drop(biome);
					continue;
				}
			} else if (l.dog.companion) this.follow(l, dt, player);
			else this.roam(l, dt);
			if (l.hop > 0) l.hop = Math.max(0, l.hop - dt);
			this.draw(l);
		}
	}

	private follow(l: Live, dt: number, player: { x: number; y: number }) {
		const toPlayer = Math.hypot(player.x - l.x, player.y - l.y);
		if (l.sleep) {
			// In bed with you: it sleeps until you wake. Lying down beside you:
			// it gets up the moment you walk off.
			if (l.sleep.withYou ? this.clock < l.sleep.until : this.playerSpeed < 25 && toPlayer <= HEEL * 2) {
				l.moving = false;
				return;
			}
			this.wake(l);
		}
		if (toPlayer <= HEEL && this.playerSpeed < 5) {
			l.stillFor += dt;
			if (l.stillFor >= SETTLE_S) {
				this.lieDown(l, Infinity, false);
				return;
			}
		} else l.stillFor = 0;
		if (toPlayer > LOST) {
			this.place(l, player.x - 26, player.y + 8);
			this.crumbs = [{ x: player.x, y: player.y }];
			return;
		}
		if (toPlayer <= HEEL) {
			l.moving = false;
			return;
		}
		// The oldest footstep still ahead of the dog: footsteps it has passed are
		// behind it, and walking back to them would look like it lost the thread.
		let target = { x: player.x, y: player.y };
		for (const c of this.crumbs) {
			if (Math.hypot(c.x - player.x, c.y - player.y) >= toPlayer) continue;
			if (Math.hypot(c.x - l.x, c.y - l.y) < 4) continue;
			target = c;
			break;
		}
		const cap = Math.max(MAX_FOLLOW, this.playerSpeed * 1.08);
		const speed = Math.min(cap, Math.max(60, (toPlayer - HEEL) * 2.6));
		this.step(l, target, speed * dt, speed);
	}

	private roam(l: Live, dt: number) {
		if (l.sleep) {
			if (this.clock < l.sleep.until) {
				l.moving = false;
				return;
			}
			this.wake(l);
		}
		if (!l.wander && this.clock >= l.nextWanderAt) {
			l.wander = this.pickSpot(l) || undefined;
			if (!l.wander) l.nextWanderAt = this.clock + 1;
		}
		if (!l.wander) {
			l.moving = false;
			return;
		}
		if (Math.hypot(l.wander.x - l.x, l.wander.y - l.y) < 2) {
			l.wander = undefined;
			l.moving = false;
			// Now and then it lies down for a nap where it stopped.
			if (Math.random() < NAP_CHANCE) {
				this.lieDown(l, this.clock + NAP_S[0] + Math.random() * (NAP_S[1] - NAP_S[0]), false);
				l.nextWanderAt = l.sleep!.until + 1 + Math.random() * 2;
				return;
			}
			// a pause, now and then a longer one with its nose down
			l.nextWanderAt = this.clock + (Math.random() < 0.2 ? 5 + Math.random() * 4 : 1 + Math.random() * 3);
			return;
		}
		// Something built across the way since it set off: pick again.
		const dx = l.wander.x - l.x;
		const dy = l.wander.y - l.y;
		const d = Math.hypot(dx, dy) || 1;
		if (this.handlers.blocked(l.x + (dx / d) * 6, l.y + (dy / d) * 6) && !this.handlers.blocked(l.x, l.y)) {
			l.wander = undefined;
			l.nextWanderAt = this.clock + 0.5;
			l.moving = false;
			return;
		}
		this.step(l, l.wander, AMBLE * dt, AMBLE);
	}

	private step(l: Live, to: { x: number; y: number }, by: number, speed = AMBLE) {
		const dx = to.x - l.x;
		const dy = to.y - l.y;
		const d = Math.hypot(dx, dy);
		if (d < 0.5) {
			l.moving = false;
			return;
		}
		const k = Math.min(1, by / d);
		l.x += dx * k;
		l.y += dy * k;
		// Longer strides at speed: the legs turn over at most a little faster than
		// at an amble, however quickly the dog is going.
		l.stride += (d * k) / Math.max(1, (speed / AMBLE) * 0.9);
		l.moving = true;
		if (Math.abs(dx) > 0.5) l.img.setFlipX(dx < 0);
	}

	private draw(l: Live) {
		// The walk: stride, pass, the other stride, pass, by distance walked, so a
		// trotting dog's feet keep time with how fast it is going.
		const base = `dog-${l.dog.breed}`;
		const phase = Math.floor(l.stride / STRIDE_PX) % 4;
		const key = l.sleep
			? `${base}-sleep`
			: !l.moving
				? base
				: phase === 0
					? `${base}-walk1`
					: phase === 2
						? `${base}-walk2`
						: base;
		if (l.sleep && this.clock >= l.sleep.zAt) {
			l.sleep.zAt = this.clock + 2.2 + Math.random() * 1.8;
			this.floatZ(l);
		}
		if (key !== l.frame && this.scene.textures.exists(key)) {
			l.img.setTexture(key);
			l.frame = key;
		}
		const bob = l.moving && (phase === 0 || phase === 2) ? 1 : 0;
		const hop = l.hop > 0 ? Math.sin((l.hop / 0.35) * Math.PI) * 7 : 0;
		l.img.setPosition(l.x, l.y - bob - hop);
		l.img.setDepth(l.y + 15);
		l.shadow.setPosition(l.x, l.y - 1);
	}

	/** Lie down and sleep until `until` (walker clock; Infinity = until roused). */
	private lieDown(l: Live, until: number, withYou: boolean) {
		l.sleep = { until, withYou, zAt: this.clock + 1.5 };
		l.wander = undefined;
		l.moving = false;
		l.stillFor = 0;
	}

	private wake(l: Live) {
		l.sleep = undefined;
		l.stillFor = 0;
		l.hop = 0.35; // up on its feet with a little shake
	}

	/** A small z drifting up off a sleeping dog. */
	private floatZ(l: Live) {
		const right = !l.img.flipX;
		const z = this.scene.add
			.text(l.x + (right ? 14 : -14), l.y - 16, 'z', {
				fontFamily: 'Quicksand, sans-serif',
				fontSize: '11px',
				color: '#dfe9ff',
				fontStyle: 'bold',
				resolution: 4,
			})
			.setOrigin(0.5)
			.setDepth(l.y + 40);
		this.scene.tweens.add({
			targets: z,
			y: z.y - 16,
			x: z.x + (right ? 8 : -8),
			alpha: 0,
			duration: 1500,
			ease: 'Sine.easeOut',
			onComplete: () => z.destroy(),
		});
	}

	/**
	 * You have gone to bed: the dog with you curls up beside it, facing it, and
	 * sleeps as long as you do (`ms`). Any dog already roaming the same room
	 * would be a stranger in your bedroom, so only the one following you comes.
	 */
	bedtime(bedX: number, bedY: number, ms: number) {
		for (const l of this.live.values()) {
			if (!l.dog.companion || l.leaving) continue;
			const side = l.x <= bedX ? -1 : 1;
			const x = bedX + side * BED_GAP;
			const y = bedY + 16;
			this.place(l, this.handlers.blocked(x, y) ? bedX - side * BED_GAP : x, y);
			l.img.setFlipX(l.x > bedX);
			this.crumbs = [];
			this.lieDown(l, this.clock + ms / 1000, true);
			this.draw(l);
		}
	}

	/** The dogs drawn here (not the ones walking off), and the areas they roam. */
	shown(): { roams: string[]; dogs: { biome: string; companion: boolean; x: number; y: number }[] } {
		const dogs = [...this.live.values()]
			.filter((l) => !l.leaving)
			.map((l) => ({ biome: l.dog.biome, companion: l.dog.companion, x: l.x, y: l.y }));
		return { roams: [...this.areas], dogs };
	}

	/** The dog nearest the caretaker within `reach` pixels, for the interact key. */
	nearest(
		px: number,
		py: number,
		reach: number,
	): { biome: string; name: string; companion: boolean; x: number; y: number } | null {
		let best: Live | null = null;
		let bestD = reach;
		for (const l of this.live.values()) {
			if (l.leaving) continue;
			const d = Math.hypot(l.x - px, l.y - py);
			if (d < bestD) {
				bestD = d;
				best = l;
			}
		}
		return best
			? { biome: best.dog.biome, name: best.dog.name, companion: best.dog.companion, x: best.x, y: best.y - 8 }
			: null;
	}

	/** A pat: the dog hops, and a heart floats up. */
	pet(biome: string) {
		const l = this.live.get(biome);
		if (!l) return;
		// A pat wakes a sleeping dog, except one asleep beside you in bed.
		if (l.sleep && !l.sleep.withYou) this.wake(l);
		l.hop = 0.35;
		l.wander = undefined;
		l.nextWanderAt = this.clock + 2;
		const heart = this.scene.add
			.text(l.x, l.y - 30, '♥', { fontFamily: 'sans-serif', fontSize: '16px', color: '#e2546b' })
			.setOrigin(0.5)
			.setDepth(l.y + 40);
		this.scene.tweens.add({
			targets: heart,
			y: heart.y - 22,
			alpha: 0,
			duration: 900,
			ease: 'Sine.easeOut',
			onComplete: () => heart.destroy(),
		});
	}

	destroy() {
		this.pressCancel();
		for (const l of this.live.values()) {
			l.img.destroy();
			l.shadow.destroy();
		}
		this.live.clear();
	}
}
