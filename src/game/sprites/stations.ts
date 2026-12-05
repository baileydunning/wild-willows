// The stations, outside. One sprite per station per tier, keyed
// `station-<biome>-<tier>`, drawn from the same primitives as every other sprite.
//
// Each tier is a different building, not the last one recolored: the lookout
// gains a storey and a roof, then a whole wing. The footprints they stand on are
// in src/structures.ts (2x2, 4x3 and 6x4 tiles), and every sprite is drawn with
// its base along the bottom edge, so the world can anchor it at the footprint's
// south side and let the roof rise behind.
//
// Rasterized on first use (makeStationTexture), not at boot: five stations at
// three tiers is fifteen large textures, and a player only ever needs the one in
// front of them.

import Phaser from 'phaser';
import { C, def, tex } from './canvas';
import type { G, SpriteSet } from './canvas';
import { spriteDataUri } from './svg';

const WOOD = '#8a6440';
const WOOD_DARK = '#5c4630';
const WOOD_LIGHT = '#b08a5a';
const ROOF = '#4e5f3a';
const ROOF_DARK = '#3d4a2d';
const GLASS = '#cfe6f2';
const STONE = '#8d877c';

/** A plank wall: a filled box with horizontal board lines. */
function planks(g: G, x: number, y: number, w: number, h: number, fill = WOOD) {
	g.fillStyle(C(fill), 1).fillRect(x, y, w, h);
	g.lineStyle(1, C(WOOD_DARK), 0.55);
	for (let yy = y + 5; yy < y + h; yy += 5) g.lineBetween(x, yy, x + w, yy);
	g.lineStyle(1.4, C(WOOD_DARK), 0.9).strokeRect(x, y, w, h);
}

/** A railing along a deck edge: a top rail and evenly spaced balusters. */
function railing(g: G, x0: number, x1: number, y: number, h = 9) {
	g.lineStyle(2, C(WOOD_DARK), 1).lineBetween(x0, y - h, x1, y - h);
	g.lineStyle(1.4, C(WOOD_DARK), 1);
	for (let x = x0; x <= x1; x += 6) g.lineBetween(x, y - h, x, y);
}

/** A gable roof over [x0, x1], eaves at `eave`, ridge at `ridge`. */
function gable(g: G, x0: number, x1: number, eave: number, ridge: number) {
	const mid = (x0 + x1) / 2;
	g.fillStyle(C(ROOF), 1).fillTriangle(x0 - 4, eave, mid, ridge, x1 + 4, eave);
	g.fillStyle(C(ROOF_DARK), 1).fillTriangle(mid, ridge, x1 + 4, eave, mid + (x1 - mid) * 0.35, eave);
}

/** A small window with a frame. */
function window(g: G, x: number, y: number, w = 9, h = 8) {
	g.fillStyle(C(GLASS), 1).fillRect(x, y, w, h);
	g.lineStyle(1.2, C(WOOD_DARK), 1)
		.strokeRect(x, y, w, h)
		.lineBetween(x + w / 2, y, x + w / 2, y + h);
}

/** A nest box on a wall: a little box with an entrance hole. */
function nestBox(g: G, x: number, y: number) {
	g.fillStyle(C(WOOD_LIGHT), 1).fillRect(x, y, 7, 9);
	g.fillStyle(C(WOOD_DARK), 1)
		.fillTriangle(x - 1, y, x + 3.5, y - 3, x + 8, y)
		.fillCircle(x + 3.5, y + 4, 1.4);
}

/** The spotting scope on a tripod, for the tower decks. */
function scope(g: G, x: number, y: number) {
	g.lineStyle(1.2, C('#3a3a3a'), 1)
		.lineBetween(x, y, x - 3, y + 8)
		.lineBetween(x, y, x + 3, y + 8);
	g.fillStyle(C('#4a4f55'), 1).fillRect(x - 5, y - 3, 10, 3.5);
}

export const STATION_SPRITES: SpriteSet = {
	// Tier 1: a plank lookout on four log posts, with a ladder and a little
	// lean-to roof. Footprint 2x2.
	'station-forest-1': def(76, 96, (g) => {
		g.fillStyle(C('#1a2012'), 0.16).fillEllipse(38, 92, 70, 9);
		g.fillStyle(C(WOOD_DARK), 1)
			.fillRect(10, 40, 5, 52)
			.fillRect(61, 40, 5, 52)
			.fillRect(24, 44, 4, 46)
			.fillRect(48, 44, 4, 46);
		g.lineStyle(2, C(WOOD), 1).lineBetween(12, 88, 63, 50).lineBetween(12, 50, 63, 88);
		g.fillStyle(C(WOOD_LIGHT), 1).fillRect(4, 38, 68, 6);
		g.lineStyle(1.2, C(WOOD_DARK), 1).strokeRect(4, 38, 68, 6);
		railing(g, 6, 70, 38, 10);
		// lean-to roof
		g.fillStyle(C(ROOF), 1).fillTriangle(2, 20, 74, 12, 74, 22);
		g.fillStyle(C(ROOF), 1).fillRect(2, 20, 72, 3);
		g.lineStyle(2, C(WOOD_DARK), 1).lineBetween(8, 22, 8, 30).lineBetween(68, 20, 68, 30);
		// ladder up the front
		g.lineStyle(2, C(WOOD), 1).lineBetween(32, 44, 32, 92).lineBetween(44, 44, 44, 92);
		g.lineStyle(1.5, C(WOOD), 1);
		for (let y = 50; y < 92; y += 7) g.lineBetween(32, y, 44, y);
	}),

	// Tier 2: a two-storey timber tower — an enclosed lower room with a door and
	// windows, a roofed deck above it, and the spotting scope out on the rail.
	// Footprint 4x3.
	'station-forest-2': def(140, 150, (g) => {
		g.fillStyle(C('#1a2012'), 0.16).fillEllipse(70, 146, 132, 11);
		planks(g, 12, 86, 116, 58);
		g.fillStyle(C(WOOD_DARK), 1).fillRect(62, 112, 16, 32); // door
		g.fillStyle(C('#c9a15e'), 1).fillCircle(74, 128, 1.4);
		window(g, 24, 100);
		window(g, 104, 100);
		// corner posts carry the deck
		g.fillStyle(C(WOOD_DARK), 1).fillRect(8, 48, 6, 96).fillRect(126, 48, 6, 96);
		g.fillStyle(C(WOOD_LIGHT), 1).fillRect(4, 80, 132, 7);
		g.lineStyle(1.2, C(WOOD_DARK), 1).strokeRect(4, 80, 132, 7);
		railing(g, 8, 132, 80, 12);
		scope(g, 112, 60);
		// upper posts and roof
		g.fillStyle(C(WOOD_DARK), 1).fillRect(14, 40, 4, 40).fillRect(122, 40, 4, 40);
		gable(g, 10, 130, 42, 6);
	}),

	// Tier 3: the full observatory — the tower, taller, joined to a research wing
	// with its own roof and a rooftop deck, and nest boxes along the outer wall.
	// Footprint 6x4.
	'station-forest-3': def(210, 172, (g) => {
		g.fillStyle(C('#1a2012'), 0.16).fillEllipse(105, 168, 200, 12);
		// research wing (right): stone base, plank walls, its own roof
		g.fillStyle(C(STONE), 1).fillRect(96, 150, 106, 16);
		planks(g, 98, 104, 102, 48, WOOD_LIGHT);
		window(g, 110, 118, 12, 10);
		window(g, 132, 118, 12, 10);
		window(g, 172, 118, 12, 10);
		gable(g, 96, 202, 106, 76);
		g.fillStyle(C(WOOD_LIGHT), 1).fillRect(118, 86, 64, 4); // rooftop deck
		railing(g, 120, 180, 86, 8);
		nestBox(g, 184, 132);
		nestBox(g, 154, 136);
		// tower (left), a storey taller than tier 2
		planks(g, 10, 108, 90, 58);
		g.fillStyle(C(WOOD_DARK), 1).fillRect(46, 132, 16, 34);
		g.fillStyle(C('#c9a15e'), 1).fillCircle(58, 148, 1.4);
		window(g, 20, 120);
		window(g, 76, 120);
		g.fillStyle(C(WOOD_DARK), 1).fillRect(6, 46, 6, 120).fillRect(98, 46, 6, 120);
		planks(g, 14, 64, 82, 32);
		window(g, 26, 72, 12, 10);
		window(g, 70, 72, 12, 10);
		g.fillStyle(C(WOOD_LIGHT), 1).fillRect(2, 100, 106, 7);
		railing(g, 6, 104, 100, 11);
		g.fillStyle(C(WOOD_LIGHT), 1).fillRect(2, 58, 106, 6);
		railing(g, 6, 104, 58, 10);
		scope(g, 90, 40);
		gable(g, 6, 104, 46, 8);
		nestBox(g, 16, 140);
	}),
};

/** Rasterize one station sprite if it is not already a texture. */
export function makeStationTexture(scene: Phaser.Scene, key: string): boolean {
	const s = STATION_SPRITES[key];
	if (!s) return false;
	tex(scene, key, s.w, s.h, s.draw);
	return true;
}

/** One station sprite as an SVG data URI, for the station menu (no Phaser needed). */
export function stationSpriteDataUri(key: string): string | null {
	const s = STATION_SPRITES[key];
	return s ? spriteDataUri(s) : null;
}
