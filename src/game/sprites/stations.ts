// The stations, outside. One sprite per station per tier, keyed
// `station-<biome>-<tier>`, drawn from the same primitives as every other sprite.
//
// Each tier is a different building, not the last one recolored: the lookout
// gains a storey and a roof, then a whole wing. The footprints they stand on are
// in src/structures.ts (2x2, 4x3 and 6x4 tiles), and every sprite is drawn with
// its base along the bottom edge, so the world can anchor it at the footprint's
// south side and let the roof rise behind.
//
// The other stations follow the same three steps in their own building
// traditions: cedar and glass under a living roof in the meadow, boards on stilts over the
// marsh, adobe under ramada shade, a stone refuge with a steep roof, painted
// clapboard on pilings above the sand.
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
const WEATHERED = '#8e8a7a';
const MARSH_ROOF = '#3f6b62';
const MARSH_ROOF_DARK = '#2e524b';
const ADOBE = '#c99a6b';
const ADOBE_DARK = '#a5764c';
const SLATE = '#5a5f6b';
const SLATE_DARK = '#454954';
const SHORE_WHITE = '#e8ebe6';
const SHORE_BLUE = '#3d6a8c';
const SHORE_BLUE_DARK = '#2c5170';
const WATER = '#6fa3b8';
const CEDAR = '#a7764c';
const CEDAR_DARK = '#7a5434';
const SOD = '#6f9a4a';
const SOD_DARK = '#557a37';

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
function gable(g: G, x0: number, x1: number, eave: number, ridge: number, roof = ROOF, dark = ROOF_DARK) {
	const mid = (x0 + x1) / 2;
	g.fillStyle(C(roof), 1).fillTriangle(x0 - 4, eave, mid, ridge, x1 + 4, eave);
	g.fillStyle(C(dark), 1).fillTriangle(mid, ridge, x1 + 4, eave, mid + (x1 - mid) * 0.35, eave);
}

/** A stone wall: a filled box with staggered courses. */
function stones(g: G, x: number, y: number, w: number, h: number, fill = STONE) {
	g.fillStyle(C(fill), 1).fillRect(x, y, w, h);
	g.lineStyle(1, C('#5f5a52'), 0.6);
	let row = 0;
	for (let yy = y + 6; yy < y + h; yy += 6, row++) {
		g.lineBetween(x, yy, x + w, yy);
		for (let xx = x + (row % 2 ? 5 : 10); xx < x + w; xx += 10) g.lineBetween(xx, yy - 6, xx, yy);
	}
	g.lineStyle(1.4, C('#4e4a44'), 0.9).strokeRect(x, y, w, h);
}

/** An adobe block: smooth plaster, a darker parapet and viga ends under the roofline. */
function adobe(g: G, x: number, y: number, w: number, h: number) {
	g.fillStyle(C(ADOBE), 1).fillRect(x, y, w, h);
	g.fillStyle(C(ADOBE_DARK), 1).fillRect(x - 2, y - 4, w + 4, 5);
	g.fillStyle(C(WOOD_DARK), 1);
	for (let xx = x + 6; xx < x + w - 2; xx += 12) g.fillCircle(xx, y + 5, 1.8);
	g.lineStyle(1.2, C(ADOBE_DARK), 0.9).strokeRect(x, y, w, h);
}

/** A ramada: a shade roof of poles and laid sticks on posts. */
function ramada(g: G, x0: number, x1: number, top: number, ground: number) {
	g.fillStyle(C(WOOD_DARK), 1)
		.fillRect(x0, top, 4, ground - top)
		.fillRect(x1 - 4, top, 4, ground - top);
	g.fillStyle(C(WOOD), 1).fillRect(x0 - 4, top - 4, x1 - x0 + 8, 5);
	g.lineStyle(1.2, C(WOOD_LIGHT), 1);
	for (let x = x0 - 2; x < x1 + 4; x += 4) g.lineBetween(x, top - 6, x + 2, top - 3);
}

/** Pilings under a raised floor, down to `ground`. */
function pilings(g: G, x0: number, x1: number, top: number, ground: number, step = 22) {
	g.fillStyle(C(WOOD_DARK), 1);
	for (let x = x0; x <= x1; x += step) g.fillRect(x, top, 4, ground - top);
}

/** A clapboard wall in paint, for the coast. */
function clapboard(g: G, x: number, y: number, w: number, h: number, fill = SHORE_WHITE) {
	g.fillStyle(C(fill), 1).fillRect(x, y, w, h);
	g.lineStyle(1, C('#9aa5ad'), 0.6);
	for (let yy = y + 4; yy < y + h; yy += 4) g.lineBetween(x, yy, x + w, yy);
	g.lineStyle(1.4, C('#5c6870'), 0.9).strokeRect(x, y, w, h);
}

/** A door with a knob. */
function door(g: G, x: number, y: number, w = 14, h = 26, fill = WOOD_DARK) {
	g.fillStyle(C(fill), 1).fillRect(x, y, w, h);
	g.fillStyle(C('#c9a15e'), 1).fillCircle(x + w - 3, y + h / 2, 1.4);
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

/** A row of wildflowers along the ground. */
function flowerBed(g: G, x0: number, x1: number, y: number) {
	g.fillStyle(C('#5d8a3a'), 1).fillRect(x0, y - 4, x1 - x0, 4);
	const colors = ['#e8c547', '#d9604c', '#b07cc6', '#f4f1ea'];
	for (let x = x0 + 2, i = 0; x < x1 - 1; x += 5, i++) {
		g.lineStyle(1, C('#4c7f3f'), 1).lineBetween(x, y - 4, x, y - 7);
		g.fillStyle(C(colors[i % colors.length]), 1).fillCircle(x, y - 8, 1.8);
	}
}

/** Cedar siding: vertical boards. */
function cedar(g: G, x: number, y: number, w: number, h: number) {
	g.fillStyle(C(CEDAR), 1).fillRect(x, y, w, h);
	g.lineStyle(1, C(CEDAR_DARK), 0.55);
	for (let xx = x + 5; xx < x + w; xx += 5) g.lineBetween(xx, y, xx, y + h);
	g.lineStyle(1.4, C(CEDAR_DARK), 0.9).strokeRect(x, y, w, h);
}

/** A living roof: a timber edge with meadow growing on top of it. */
function livingRoof(g: G, x0: number, x1: number, y: number) {
	g.fillStyle(C(WOOD_DARK), 1).fillRect(x0, y, x1 - x0, 6);
	g.fillStyle(C(SOD), 1).fillRect(x0 + 1, y - 7, x1 - x0 - 2, 8);
	g.fillStyle(C(SOD_DARK), 1).fillRect(x0 + 1, y - 1, x1 - x0 - 2, 2);
	g.lineStyle(1, C(SOD_DARK), 1);
	for (let x = x0 + 3; x < x1 - 2; x += 4) g.lineBetween(x, y - 7, x + 1, y - 10);
	const colors = ['#e8c547', '#f4f1ea', '#b07cc6', '#d9604c'];
	for (let x = x0 + 6, i = 0; x < x1 - 4; x += 9, i++)
		g.fillStyle(C(colors[i % colors.length]), 1).fillCircle(x, y - 9, 1.6);
}

/** A big framed window, the kind a visitor center looks out of. */
function bigWindow(g: G, x: number, y: number, w: number, h: number) {
	g.fillStyle(C(GLASS), 1).fillRect(x, y, w, h);
	g.fillStyle(C('#ffffff'), 0.35).fillTriangle(x + 2, y + h - 2, x + 2, y + 2, x + w * 0.45, y + 2);
	g.lineStyle(1.6, C(WOOD_DARK), 1).strokeRect(x, y, w, h);
	g.lineStyle(1.2, C(WOOD_DARK), 1);
	for (let xx = x + w / 3; xx < x + w - 1; xx += w / 3) g.lineBetween(xx, y, xx, y + h);
}

/** A trail sign: a board on two legs with a little map on it. */
function trailSign(g: G, x: number, y: number, w: number, h: number, ground: number) {
	g.fillStyle(C(WOOD_DARK), 1)
		.fillRect(x + 3, y + h, 3, ground - y - h)
		.fillRect(x + w - 6, y + h, 3, ground - y - h);
	g.fillStyle(C(CEDAR), 1).fillRect(x, y, w, h);
	g.fillStyle(C('#efe6cf'), 1).fillRect(x + 3, y + 3, w - 6, h - 6);
	g.fillStyle(C('#9cc46a'), 1).fillCircle(x + w * 0.35, y + h * 0.45, h * 0.18);
	g.lineStyle(1.4, C(WATER), 1).lineBetween(x + 5, y + h - 6, x + w - 5, y + 6);
	g.fillStyle(C('#d9604c'), 1).fillCircle(x + w * 0.65, y + h * 0.6, 1.6);
}

/** Solar panels on a roof. */
function solar(g: G, x: number, y: number, n: number) {
	for (let i = 0; i < n; i++) {
		g.fillStyle(C('#2a3550'), 1).fillRect(x + i * 16, y, 14, 8);
		g.lineStyle(0.8, C('#8fa3c8'), 1)
			.strokeRect(x + i * 16, y, 14, 8)
			.lineBetween(x + i * 16 + 7, y, x + i * 16 + 7, y + 8);
	}
}

/** A white beehive: two boxes and a lid. */
function beehive(g: G, x: number, y: number) {
	g.fillStyle(C('#f4f1ea'), 1)
		.fillRect(x, y, 12, 6)
		.fillRect(x, y + 7, 12, 6);
	g.lineStyle(1, C('#9aa5ad'), 1)
		.strokeRect(x, y, 12, 6)
		.strokeRect(x, y + 7, 12, 6);
	g.fillStyle(C(WOOD_DARK), 1)
		.fillRect(x - 1, y - 2, 14, 2)
		.fillRect(x + 2, y + 13, 2, 3)
		.fillRect(x + 8, y + 13, 2, 3);
}

export const STATION_SPRITES: SpriteSet = {
	// ── Meadow Ecology Center: cedar and glass under a living roof ──
	// Tier 1: a trailhead kiosk: two posts, a roof growing meadow, a map board and a bench.
	'station-meadow-1': def(76, 96, (g) => {
		g.fillStyle(C('#1a2012'), 0.16).fillEllipse(38, 92, 70, 9);
		g.fillStyle(C(WOOD_DARK), 1).fillRect(10, 44, 4, 48).fillRect(62, 44, 4, 48);
		livingRoof(g, 4, 72, 40);
		trailSign(g, 22, 52, 32, 22, 90);
		g.fillStyle(C(CEDAR), 1).fillRect(56, 80, 14, 3);
		g.fillStyle(C(WOOD_DARK), 1).fillRect(57, 83, 2, 7).fillRect(67, 83, 2, 7);
		flowerBed(g, 2, 20, 94);
		flowerBed(g, 40, 74, 94);
	}),
	// Tier 2: the center itself: cedar walls on a stone base, a wall of windows,
	// a living roof, a bird feeder and wildflower beds.
	'station-meadow-2': def(140, 150, (g) => {
		g.fillStyle(C('#1a2012'), 0.16).fillEllipse(70, 146, 132, 11);
		stones(g, 14, 130, 112, 14);
		cedar(g, 14, 84, 112, 46);
		bigWindow(g, 20, 92, 30, 24);
		bigWindow(g, 86, 92, 34, 24);
		g.fillStyle(C(GLASS), 1).fillRect(58, 98, 22, 32);
		g.lineStyle(1.6, C(WOOD_DARK), 1).strokeRect(58, 98, 22, 32).lineBetween(69, 98, 69, 130);
		livingRoof(g, 8, 132, 78);
		g.fillStyle(C(WOOD_DARK), 1).fillRect(13, 84, 3, 46).fillRect(124, 84, 3, 46);
		g.lineStyle(1.4, C(WOOD_DARK), 1).lineBetween(134, 146, 134, 112);
		g.fillStyle(C(CEDAR), 1).fillRect(129, 106, 10, 7);
		g.fillStyle(C(WOOD_DARK), 1).fillTriangle(127, 106, 134, 101, 141, 106);
		flowerBed(g, 2, 56, 148);
		flowerBed(g, 82, 130, 148);
	}),
	// Tier 3: the center with solar panels and a weather mast on its roof, joined
	// to a glass greenhouse wing full of seedlings, with a beehive by the beds.
	'station-meadow-3': def(210, 172, (g) => {
		g.fillStyle(C('#1a2012'), 0.16).fillEllipse(105, 168, 200, 12);
		// the greenhouse (right)
		g.fillStyle(C(GLASS), 0.9).fillRect(122, 110, 82, 56);
		g.fillStyle(C(GLASS), 0.95).fillTriangle(118, 110, 163, 84, 208, 110);
		g.lineStyle(1.4, C('#5c6870'), 1)
			.strokeRect(122, 110, 82, 56)
			.lineBetween(118, 110, 163, 84)
			.lineBetween(163, 84, 208, 110);
		g.lineStyle(1, C('#5c6870'), 0.8);
		for (let x = 134; x < 204; x += 12) g.lineBetween(x, 110, x, 166);
		g.lineBetween(122, 138, 204, 138);
		g.fillStyle(C('#5d8a3a'), 1);
		for (let x = 128; x < 200; x += 9) g.fillCircle(x, 160, 3.2).fillCircle(x + 4, 132, 2.6);
		// the center (left)
		stones(g, 8, 150, 114, 16);
		cedar(g, 8, 100, 114, 50);
		bigWindow(g, 14, 108, 30, 26);
		bigWindow(g, 84, 108, 32, 26);
		g.fillStyle(C(GLASS), 1).fillRect(52, 114, 24, 36);
		g.lineStyle(1.6, C(WOOD_DARK), 1).strokeRect(52, 114, 24, 36).lineBetween(64, 114, 64, 150);
		livingRoof(g, 2, 128, 94);
		solar(g, 16, 72, 4);
		g.lineStyle(1, C(WOOD_DARK), 1).lineBetween(18, 80, 18, 84).lineBetween(78, 80, 78, 84);
		// weather mast: a pole, the cups on their arms, a vane
		g.lineStyle(1.6, C('#3a3a3a'), 1).lineBetween(104, 84, 104, 44);
		g.lineStyle(1.2, C('#3a3a3a'), 1).lineBetween(97, 50, 111, 50);
		g.fillStyle(C('#3a3a3a'), 1).fillCircle(97, 50, 2.2).fillCircle(111, 50, 2.2);
		g.fillStyle(C('#d6493a'), 1).fillTriangle(104, 44, 116, 46, 104, 48);
		beehive(g, 184, 148);
		flowerBed(g, 2, 50, 170);
		flowerBed(g, 78, 120, 170);
	}),

	// ── Wildlife Observatory: a timber lookout ──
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

	// ── Wetland Research Station: weathered boards on stilts over the marsh ──
	// Tier 1: a stilt hut at the end of a boardwalk.
	'station-wetland-1': def(76, 96, (g) => {
		g.fillStyle(C(WATER), 0.35).fillEllipse(38, 90, 72, 12);
		pilings(g, 10, 62, 60, 92, 17);
		g.fillStyle(C(WOOD_LIGHT), 1).fillRect(4, 58, 68, 5);
		planks(g, 14, 32, 48, 26, WEATHERED);
		door(g, 31, 36, 13, 22);
		gable(g, 12, 64, 34, 12, MARSH_ROOF, MARSH_ROOF_DARK);
		g.lineStyle(2, C(WOOD), 1).lineBetween(34, 63, 34, 92).lineBetween(42, 63, 42, 92); // boardwalk steps
		g.lineStyle(1.5, C('#6f8f45'), 1);
		for (const x of [4, 8, 66, 70]) g.lineBetween(x, 92, x + 1, 74);
	}),
	// Tier 2: the station proper, a long room on stilts with a deck and sample rack.
	'station-wetland-2': def(140, 150, (g) => {
		g.fillStyle(C(WATER), 0.35).fillEllipse(70, 144, 136, 14);
		pilings(g, 8, 128, 100, 146);
		g.fillStyle(C(WOOD_LIGHT), 1).fillRect(2, 98, 136, 7);
		railing(g, 4, 34, 98, 10);
		planks(g, 36, 50, 96, 48, WEATHERED);
		door(g, 76, 70, 14, 28);
		window(g, 46, 62, 12, 10);
		window(g, 106, 62, 12, 10);
		gable(g, 34, 134, 52, 18, MARSH_ROOF, MARSH_ROOF_DARK);
		g.fillStyle(C(GLASS), 1).fillRect(10, 84, 4, 8).fillRect(17, 84, 4, 8).fillRect(24, 84, 4, 8); // jars
		g.lineStyle(1.5, C('#6f8f45'), 1);
		for (const x of [4, 10, 128, 134]) g.lineBetween(x, 146, x + 1, 122);
	}),
	// Tier 3: a lab wing joined by a covered walkway, solar panels and a dock.
	'station-wetland-3': def(210, 172, (g) => {
		g.fillStyle(C(WATER), 0.35).fillEllipse(105, 166, 206, 14);
		pilings(g, 8, 198, 122, 168);
		g.fillStyle(C(WOOD_LIGHT), 1).fillRect(2, 120, 206, 7);
		planks(g, 8, 70, 92, 50, WEATHERED);
		door(g, 46, 92, 14, 28);
		window(g, 18, 84, 12, 10);
		window(g, 76, 84, 12, 10);
		gable(g, 6, 102, 72, 36, MARSH_ROOF, MARSH_ROOF_DARK);
		planks(g, 128, 76, 76, 44, WOOD_LIGHT);
		window(g, 140, 88, 12, 10);
		window(g, 176, 88, 12, 10);
		g.fillStyle(C(MARSH_ROOF_DARK), 1).fillRect(124, 70, 84, 7);
		g.fillStyle(C('#2a3550'), 1).fillRect(134, 58, 30, 10).fillRect(168, 58, 30, 10); // solar
		g.lineStyle(1, C('#8fa3c8'), 1).strokeRect(134, 58, 30, 10).strokeRect(168, 58, 30, 10);
		planks(g, 100, 96, 28, 24, WEATHERED); // walkway
		g.fillStyle(C(MARSH_ROOF), 1).fillRect(98, 92, 32, 5);
		railing(g, 4, 206, 120, 0);
		g.fillStyle(C(WOOD_LIGHT), 1).fillRect(170, 150, 38, 5); // dock
		g.lineStyle(1.5, C('#6f8f45'), 1);
		for (const x of [4, 10, 16, 112, 118]) g.lineBetween(x, 168, x + 1, 142);
	}),

	// ── Desert Field Station: adobe and ramada shade ──
	// Tier 1: a ramada with a bench and a water jar, where fieldwork starts.
	'station-desert-1': def(76, 96, (g) => {
		g.fillStyle(C('#3a2a18'), 0.18).fillEllipse(38, 92, 70, 9);
		g.fillStyle(C('#3a2a18'), 0.14).fillRect(6, 74, 64, 16); // its shade
		ramada(g, 8, 68, 40, 92);
		g.fillStyle(C(WOOD), 1).fillRect(18, 76, 34, 4);
		g.fillStyle(C(WOOD_DARK), 1).fillRect(20, 80, 3, 10).fillRect(47, 80, 3, 10);
		g.fillStyle(C(ADOBE_DARK), 1).fillEllipse(58, 84, 10, 12);
		g.fillStyle(C(ADOBE), 1).fillRect(55, 76, 6, 3);
	}),
	// Tier 2: an adobe room with a ramada porch along its front.
	'station-desert-2': def(140, 150, (g) => {
		g.fillStyle(C('#3a2a18'), 0.18).fillEllipse(70, 146, 132, 11);
		adobe(g, 14, 68, 112, 76);
		door(g, 62, 110, 16, 34);
		window(g, 28, 92, 12, 12);
		window(g, 100, 92, 12, 12);
		ramada(g, 10, 130, 104, 146);
		g.fillStyle(C('#3a2a18'), 0.12).fillRect(8, 104, 124, 40);
		g.fillStyle(C('#4f7a3a'), 1).fillRect(122, 128, 6, 16).fillRect(118, 132, 4, 3).fillRect(128, 126, 4, 3); // cactus
	}),
	// Tier 3: two adobe blocks, a higher one with the Seed Library's round window,
	// a long ramada between them and a rain barrel at the corner.
	'station-desert-3': def(210, 172, (g) => {
		g.fillStyle(C('#3a2a18'), 0.18).fillEllipse(105, 168, 200, 12);
		adobe(g, 8, 90, 92, 76);
		door(g, 44, 132, 16, 34);
		window(g, 18, 110, 12, 12);
		window(g, 74, 110, 12, 12);
		adobe(g, 126, 70, 76, 96);
		g.fillStyle(C(GLASS), 1).fillCircle(164, 98, 9);
		g.lineStyle(1.4, C(WOOD_DARK), 1).strokeCircle(164, 98, 9);
		door(g, 156, 132, 16, 34);
		ramada(g, 98, 130, 116, 168);
		g.fillStyle(C('#3a2a18'), 0.12).fillRect(96, 116, 36, 50);
		g.fillStyle(C(WOOD), 1).fillRect(110, 146, 12, 18); // barrel
		g.lineStyle(1, C(WOOD_DARK), 1).lineBetween(110, 151, 122, 151).lineBetween(110, 158, 122, 158);
		g.fillStyle(C('#4f7a3a'), 1).fillRect(196, 146, 5, 20).fillRect(192, 150, 4, 3);
	}),

	// ── Alpine Refuge: stone walls, steep slate roofs ──
	// Tier 1: a one-room stone hut, low and heavy against the wind.
	'station-alpine-1': def(76, 96, (g) => {
		g.fillStyle(C('#202630'), 0.18).fillEllipse(38, 92, 70, 9);
		stones(g, 10, 54, 56, 38);
		door(g, 31, 64, 14, 28);
		gable(g, 8, 68, 56, 18, SLATE, SLATE_DARK);
		g.fillStyle(C('#f4f7fa'), 1).fillRect(10, 52, 26, 3); // snow on the eave
	}),
	// Tier 2: a bigger hut with a chimney, two windows and a covered porch.
	'station-alpine-2': def(140, 150, (g) => {
		g.fillStyle(C('#202630'), 0.18).fillEllipse(70, 146, 132, 11);
		stones(g, 16, 82, 108, 62);
		door(g, 62, 112, 16, 32);
		window(g, 28, 98, 12, 12);
		window(g, 100, 98, 12, 12);
		stones(g, 96, 22, 12, 30); // chimney
		gable(g, 12, 128, 84, 24, SLATE, SLATE_DARK);
		g.fillStyle(C('#f4f7fa'), 1).fillTriangle(40, 62, 70, 30, 70, 44).fillRect(14, 82, 50, 3);
		g.fillStyle(C(WOOD_DARK), 1).fillRect(52, 106, 3, 38).fillRect(85, 106, 3, 38);
		g.fillStyle(C(SLATE), 1).fillRect(48, 102, 44, 5);
	}),
	// Tier 3: the hut with a gear wing at the side and a weather mast on the roof.
	'station-alpine-3': def(210, 172, (g) => {
		g.fillStyle(C('#202630'), 0.18).fillEllipse(105, 168, 200, 12);
		stones(g, 132, 104, 72, 62);
		window(g, 160, 118, 12, 10);
		gable(g, 130, 206, 106, 74, SLATE, SLATE_DARK);
		stones(g, 10, 86, 120, 80);
		door(g, 62, 134, 16, 32);
		window(g, 24, 106, 12, 12);
		window(g, 100, 106, 12, 12);
		stones(g, 98, 26, 12, 34);
		gable(g, 6, 134, 88, 22, SLATE, SLATE_DARK);
		g.fillStyle(C('#f4f7fa'), 1).fillTriangle(30, 70, 70, 28, 70, 44).fillRect(132, 102, 34, 3);
		g.lineStyle(1.6, C('#3a3a3a'), 1).lineBetween(40, 54, 40, 14); // mast
		g.lineStyle(1.2, C('#3a3a3a'), 1).lineBetween(34, 18, 46, 18);
		g.fillStyle(C('#3a3a3a'), 1).fillCircle(34, 18, 2).fillCircle(46, 18, 2);
		g.fillStyle(C('#d6493a'), 1).fillTriangle(40, 14, 52, 16, 40, 19); // wind flag
	}),

	// ── Coastal Discovery Center: painted clapboard on pilings above the sand ──
	// Tier 1: a beach shack with a bench and a shell bucket.
	'station-coastal-1': def(76, 96, (g) => {
		g.fillStyle(C('#2a3540'), 0.16).fillEllipse(38, 92, 70, 9);
		pilings(g, 12, 60, 70, 92, 16);
		g.fillStyle(C(WOOD_LIGHT), 1).fillRect(6, 68, 64, 5);
		clapboard(g, 14, 38, 48, 30);
		door(g, 31, 42, 13, 26, SHORE_BLUE);
		gable(g, 12, 64, 40, 16, SHORE_BLUE, SHORE_BLUE_DARK);
		g.lineStyle(2, C(WOOD), 1).lineBetween(32, 73, 32, 92).lineBetween(44, 73, 44, 92);
	}),
	// Tier 2: the center, with big front windows and a lookout cupola on the ridge.
	'station-coastal-2': def(140, 150, (g) => {
		g.fillStyle(C('#2a3540'), 0.16).fillEllipse(70, 146, 132, 11);
		pilings(g, 12, 124, 128, 146, 28);
		g.fillStyle(C(WOOD_LIGHT), 1).fillRect(6, 126, 128, 5);
		clapboard(g, 14, 72, 112, 54);
		door(g, 62, 96, 16, 30, SHORE_BLUE);
		window(g, 24, 86, 28, 16);
		window(g, 92, 86, 22, 16);
		gable(g, 10, 130, 74, 30, SHORE_BLUE, SHORE_BLUE_DARK);
		clapboard(g, 58, 18, 24, 20); // lookout cupola
		window(g, 62, 23, 16, 10);
		g.fillStyle(C(SHORE_BLUE_DARK), 1).fillTriangle(54, 18, 70, 4, 86, 18);
	}),
	// Tier 3: a second wing and a round lookout tower with a lantern-room roof.
	'station-coastal-3': def(210, 172, (g) => {
		g.fillStyle(C('#2a3540'), 0.16).fillEllipse(105, 168, 200, 12);
		pilings(g, 8, 200, 150, 168, 32);
		g.fillStyle(C(WOOD_LIGHT), 1).fillRect(2, 148, 206, 5);
		clapboard(g, 8, 94, 110, 54);
		door(g, 56, 118, 16, 30, SHORE_BLUE);
		window(g, 18, 108, 26, 16);
		window(g, 86, 108, 22, 16);
		gable(g, 6, 120, 96, 60, SHORE_BLUE, SHORE_BLUE_DARK);
		clapboard(g, 120, 104, 54, 44, '#d9e2e6');
		window(g, 134, 116, 26, 14);
		gable(g, 118, 176, 106, 84, SHORE_BLUE, SHORE_BLUE_DARK);
		clapboard(g, 178, 40, 26, 108); // tower
		g.fillStyle(C('#c84a3a'), 1).fillRect(178, 70, 26, 8).fillRect(178, 110, 26, 8);
		g.fillStyle(C(GLASS), 1).fillRect(180, 24, 22, 16);
		g.lineStyle(1.2, C('#5c6870'), 1).strokeRect(180, 24, 22, 16);
		g.fillStyle(C(SHORE_BLUE_DARK), 1).fillTriangle(176, 24, 191, 8, 206, 24);
		window(g, 186, 88, 10, 12);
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
