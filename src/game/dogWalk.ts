// The dogs in the world (src/dogs.ts): where each one is, how it moves, and how
// it is met.
//
// A dog lives at its station, outside by the door (the meadow's dog by the
// house), and potters about a step or two from its spot. Asked to come along it
// follows the caretaker everywhere, walking the caretaker's own path: it steers
// for the footsteps you left rather than straight at you, so it goes round a
// pond or a tree the way you did, and it stops a little way back rather than
// crowding you. One dog comes along at a time.
//
// Dogs never go toward wildlife. Nothing here looks at animals at all: a dog
// at home stays by its spot, and a dog with you only ever follows you.
//
// Kept apart from the scene's rebuilt layers on purpose: a dog keeps walking
// while the area around it redraws, and the one with you crosses from area to
// area with the caretaker.

import Phaser from 'phaser';
import { tex } from './sprites/canvas';
import { DOG_SPRITES } from './sprites/dogs';
import { STATION_SITES, isStationBiome } from '../structures';
import { isLiveStation } from '../stations';

const TILE = 32;
/** How far back a following dog stops. */
const HEEL = 34;
/** Further than this and the dog is lost: it catches up at once (a door, a gate). */
const LOST = TILE * 7;
/** How long a press must last to count as a hold. */
export const DOG_HOLD_MS = 450;

export interface DogInWorld {
	biome: string;
	breed: string;
	/** What the prompt calls it: its name, or its breed's name. */
	name: string;
	/** Following the caretaker rather than at home. */
	companion: boolean;
}

/** Where a dog lives in its biome, in pixels: by the station door, or by the house. */
export function dogHome(biome: string): { area: string; x: number; y: number } | null {
	if (biome === 'meadow') return { area: 'meadow', x: 24.6 * TILE, y: 6.4 * TILE };
	if (!isStationBiome(biome) || !isLiveStation(biome)) return null;
	const door = STATION_SITES[biome].door;
	return { area: biome, x: (door.x + 2.4) * TILE, y: (door.y + 1.1) * TILE };
}

interface Live {
	dog: DogInWorld;
	img: Phaser.GameObjects.Image;
	shadow: Phaser.GameObjects.Ellipse;
	/** Where it is standing, without the walking bob. */
	x: number;
	y: number;
	/** At home: the spot it is ambling to, and when it next picks one. */
	wander?: { x: number; y: number };
	nextWanderAt: number;
	moving: boolean;
	hop: number;
}

export class DogWalker {
	private live = new Map<string, Live>();
	private area = '';
	/** The caretaker's recent footsteps, oldest first, for a following dog. */
	private crumbs: { x: number; y: number }[] = [];
	private clock = 0;
	private pressTimer: Phaser.Time.TimerEvent | null = null;
	private pressFired = false;

	constructor(
		private scene: Phaser.Scene,
		private handlers: { tap: (biome: string) => void; hold: (biome: string) => void; allowed: () => boolean },
	) {}

	/**
	 * Bring the dogs in line with the save: draw the ones that belong in `area`
	 * (each at home there, plus the one following), drop the rest. Cheap when
	 * nothing changed, so it can run on every redraw.
	 */
	sync(area: string, dogs: DogInWorld[], player: { x: number; y: number }) {
		const arrived = area !== this.area;
		this.area = area;
		if (arrived) this.crumbs = [];
		const want = new Map<string, DogInWorld>();
		for (const d of dogs) {
			if (d.companion) want.set(d.biome, d);
			else if (dogHome(d.biome)?.area === area) want.set(d.biome, d);
		}
		for (const [biome, l] of this.live)
			if (!want.has(biome) || want.get(biome)!.breed !== l.dog.breed) {
				l.img.destroy();
				l.shadow.destroy();
				this.live.delete(biome);
			}
		for (const [biome, d] of want) {
			const l = this.live.get(biome);
			if (l) {
				const wasCompanion = l.dog.companion;
				l.dog = d;
				// A dog that just came along, in the area where you met it, simply
				// starts following. One crossing into a new area appears beside you.
				if (d.companion && arrived) this.place(l, player.x - 26, player.y + 8);
				if (!d.companion && wasCompanion) l.wander = undefined; // heading home
				continue;
			}
			const home = dogHome(biome);
			const start = d.companion ? { x: player.x - 26, y: player.y + 8 } : home;
			if (!start) continue;
			this.live.set(biome, this.create(d, start.x, start.y));
		}
	}

	private create(dog: DogInWorld, x: number, y: number): Live {
		const key = `dog-${dog.breed}`;
		const s = DOG_SPRITES[key];
		if (s && !this.scene.textures.exists(key)) tex(this.scene, key, s.w, s.h, s.draw);
		const shadow = this.scene.add.ellipse(x, y, 26, 7, 0x1a2012, 0.18).setDepth(2);
		const img = this.scene.add.image(x, y, key).setOrigin(0.5, 1);
		if (s) img.setDisplaySize(s.w * 0.62, s.h * 0.62);
		img.setInteractive({ useHandCursor: true });
		img.on('pointerdown', () => this.pressStart(dog.biome));
		img.on('pointerup', () => this.pressEnd(dog.biome));
		img.on('pointerout', () => this.pressCancel());
		const l: Live = { dog, img, shadow, x, y, nextWanderAt: this.clock + 1 + Math.random() * 3, moving: false, hop: 0 };
		this.draw(l);
		return l;
	}

	private place(l: Live, x: number, y: number) {
		l.x = x;
		l.y = y;
		this.draw(l);
	}

	// A press on the dog itself, by mouse or touch: a tap pets, a hold opens its menu.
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
		const last = this.crumbs[this.crumbs.length - 1];
		if (!last || Math.hypot(player.x - last.x, player.y - last.y) > 6) {
			this.crumbs.push({ x: player.x, y: player.y });
			if (this.crumbs.length > 80) this.crumbs.shift();
		}
		for (const l of this.live.values()) {
			if (l.dog.companion) this.follow(l, dt, player);
			else this.potter(l, dt);
			if (l.hop > 0) l.hop = Math.max(0, l.hop - dt);
			this.draw(l);
		}
	}

	private follow(l: Live, dt: number, player: { x: number; y: number }) {
		const toPlayer = Math.hypot(player.x - l.x, player.y - l.y);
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
		const speed = Math.min(210, Math.max(70, (toPlayer - HEEL) * 3.2));
		this.step(l, target, speed * dt);
	}

	private potter(l: Live, dt: number) {
		const home = dogHome(l.dog.biome);
		if (!home) return;
		// Sent home from somewhere in this area: trot back first.
		const fromHome = Math.hypot(home.x - l.x, home.y - l.y);
		if (fromHome > TILE * 2) {
			this.step(l, home, 90 * dt);
			return;
		}
		if (!l.wander && this.clock >= l.nextWanderAt) {
			const a = Math.random() * Math.PI * 2;
			const r = Math.random() * TILE * 1.3;
			l.wander = { x: home.x + Math.cos(a) * r, y: home.y + Math.sin(a) * r * 0.6 };
		}
		if (l.wander) {
			if (Math.hypot(l.wander.x - l.x, l.wander.y - l.y) < 2) {
				l.wander = undefined;
				l.moving = false;
				l.nextWanderAt = this.clock + 3 + Math.random() * 5;
			} else this.step(l, l.wander, 30 * dt);
		} else l.moving = false;
	}

	private step(l: Live, to: { x: number; y: number }, by: number) {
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
		l.moving = true;
		if (Math.abs(dx) > 0.5) l.img.setFlipX(dx < 0);
	}

	private draw(l: Live) {
		const bob = l.moving ? Math.abs(Math.sin(this.clock * 14)) * 1.4 : 0;
		const hop = l.hop > 0 ? Math.sin((l.hop / 0.35) * Math.PI) * 7 : 0;
		l.img.setPosition(l.x, l.y - bob - hop);
		l.img.setDepth(l.y + 15);
		l.shadow.setPosition(l.x, l.y - 1);
	}

	/** The dog nearest the caretaker within `reach` pixels, for the interact key. */
	nearest(px: number, py: number, reach: number): { biome: string; name: string; x: number; y: number } | null {
		let best: Live | null = null;
		let bestD = reach;
		for (const l of this.live.values()) {
			const d = Math.hypot(l.x - px, l.y - py);
			if (d < bestD) {
				bestD = d;
				best = l;
			}
		}
		return best ? { biome: best.dog.biome, name: best.dog.name, x: best.x, y: best.y - 8 } : null;
	}

	/** A pat: the dog hops, and a heart floats up. */
	pet(biome: string) {
		const l = this.live.get(biome);
		if (!l) return;
		l.hop = 0.35;
		l.wander = undefined;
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
