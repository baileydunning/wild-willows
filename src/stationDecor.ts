// Wild Willows — what a station's rooms look like (shared definitions)
//
// src/stations.ts says what a station IS at each tier: its floor plan and the
// fixtures inside to use. This says how it is dressed: the floor, the windows,
// the things on the walls and in the corners, and the lamps. None of it can be
// walked up to or used. It is there so each station feels like its own place,
// and so every upgrade is something you can see the moment you step inside.
//
// Each tier is dressed in full rather than as additions, because the rooms
// change shape between tiers (Tier 2's main room is a row deeper than Tier 1's)
// and a corner piece has to move with its corner.
//
// Positions are in the room's own floor tiles, like fixtures. A piece with
// dy -1 hangs on that room's back wall. tests/unit/station-decor.test.ts checks
// that nothing sits on a fixture, a station build, the exit, a doorway or a
// window, and that every shape is a sprite that exists.
//
// PURE MODULE — no database, no Phaser.

import { STATIONS } from './stations';
import type { StationBiome, StationTier } from './structures';

export interface DecorPiece {
	room: string;
	dx: number;
	/** -1 hangs it on the room's back wall. */
	dy: number;
	/** Habitat-object sprite it is drawn with (`obj-` texture prefix). */
	shape: string;
}

export interface StationLook {
	/** What the windows look out on. */
	view: string;
	/** How the floor is laid: planks (the room's plank grid as is), clay tile,
	 *  flagstone, or long painted boards. */
	floor: 'planks' | 'tile' | 'stone' | 'boards';
}

export interface StationDressing {
	pieces: DecorPiece[];
	/** Windows on back walls, by room and column. */
	windows: { room: string; dx: number }[];
	/** Warm light pools, drawn under the shapes that give light. */
	lamps: boolean;
	/** A string of small lights along the main room's back wall. */
	stringLights: boolean;
}

export const STATION_LOOKS: Record<StationBiome, StationLook> = {
	meadow: { view: '#a6cf74', floor: 'boards' },
	forest: { view: '#7fae6a', floor: 'planks' },
	wetland: { view: '#79b8a8', floor: 'boards' },
	desert: { view: '#f0b77a', floor: 'tile' },
	alpine: { view: '#b9d3e6', floor: 'stone' },
	coastal: { view: '#7fbfd8', floor: 'boards' },
};

/** Shapes that give light, which get a warm pool under them from Tier 2. */
export const LIGHT_SHAPES = new Set(['mushroomlamp', 'glowjar', 'lamp', 'lighthouselamp', 'reedlantern']);

/**
 * Each station's pieces by slot. A slot is a spot that is clear in every
 * station at the tiers that use it (see SLOTS); the theme decides what stands
 * there. F slots are on the floor, W slots on a wall.
 */
type Slot = 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'F7' | 'F8' | 'W1' | 'W2' | 'W3' | 'W4';

const THEMES: Record<StationBiome, Record<Slot, string>> = {
	// A nature center and greenhouse: straw wreaths, potted plants, a woven hanging.
	meadow: {
		F1: 'potplant',
		F2: 'stool',
		F3: 'lamp',
		F4: 'cushions',
		F5: 'rockingchair',
		F6: 'glowjar',
		F7: 'potplant',
		F8: 'cushions',
		W1: 'strawwreath',
		W2: 'birdflock',
		W3: 'wallhanging',
		W4: 'wallclock',
	},
	// A timber lookout: moss, mushrooms, firewood, a rocking chair by the window.
	forest: {
		F1: 'toadstool',
		F2: 'firewoodrack',
		F3: 'mushroomlamp',
		F4: 'mosspouf',
		F5: 'rockingchair',
		F6: 'glowjar',
		F7: 'potplant',
		F8: 'mosspouf',
		W1: 'wallfern',
		W2: 'paperbutterflies',
		W3: 'birdflock',
		W4: 'barkrelief',
	},
	// A marsh lab: reeds, lily pads, frogs and dragonflies.
	wetland: {
		F1: 'lilystool',
		F2: 'potplant',
		F3: 'reedlantern',
		F4: 'potplant',
		F5: 'cushions',
		F6: 'glowjar',
		F7: 'lilystool',
		F8: 'potplant',
		W1: 'cattailbundle',
		W2: 'dragonflies',
		W3: 'heronprint',
		W4: 'frogplaques',
	},
	// A field station in adobe: clay tile, woven hangings, sun and agave.
	desert: {
		F1: 'sunstonebowl',
		F2: 'stool',
		F3: 'glowjar',
		F4: 'cushions',
		F5: 'potplant',
		F6: 'sunstonebowl',
		F7: 'cushions',
		F8: 'potplant',
		W1: 'sundisk',
		W2: 'agavefan',
		W3: 'cactusribs',
		W4: 'wallhanging',
	},
	// A stone refuge: snowshoes, firewood, cocoa, a clock to keep the weather by.
	alpine: {
		F1: 'frostflowervase',
		F2: 'firewoodrack',
		F3: 'lamp',
		F4: 'cocoastand',
		F5: 'rockingchair',
		F6: 'glowjar',
		F7: 'frostflowervase',
		F8: 'firewoodrack',
		W1: 'snowshoes',
		W2: 'lichenwreath',
		W3: 'windowstar',
		W4: 'wallclock',
	},
	// A shore house: driftwood, sea glass, kelp pressings and a lamp like a lighthouse.
	coastal: {
		F1: 'potplant',
		F2: 'driftbench',
		F3: 'lighthouselamp',
		F4: 'tideglass',
		F5: 'cushions',
		F6: 'glowjar',
		F7: 'driftbench',
		F8: 'tideglass',
		W1: 'driftmirror',
		W2: 'kelppress',
		W3: 'birdflock',
		W4: 'wallhanging',
	},
};

/** Where each slot is at each tier. Rooms other than 'main' are named by role:
 *  'side' is the room off the main room (Tier 2 on), 'wing' the one below it
 *  (Tier 3); stationDressing() swaps in each station's own room ids. */
const SLOTS: Record<StationTier, Partial<Record<Slot, { room: 'main' | 'side' | 'wing'; dx: number; dy: number }>>> = {
	// Tier 1: the basic building. A few things on the floor and one on the wall.
	1: {
		F1: { room: 'main', dx: 7, dy: 0 },
		F2: { room: 'main', dx: 0, dy: 5 },
		F4: { room: 'main', dx: 0, dy: 0 },
		W1: { room: 'main', dx: 5, dy: -1 },
	},
	// Tier 2: a second room, a rug, more on the walls, and a lamp.
	2: {
		F1: { room: 'main', dx: 8, dy: 6 },
		F2: { room: 'main', dx: 0, dy: 6 },
		F3: { room: 'main', dx: 8, dy: 0 },
		F4: { room: 'side', dx: 4, dy: 4 },
		W1: { room: 'main', dx: 4, dy: -1 },
		W2: { room: 'side', dx: 4, dy: -1 },
	},
	// Tier 3: three rooms, every wall dressed, lamps in every room.
	3: {
		F1: { room: 'main', dx: 8, dy: 5 },
		F2: { room: 'main', dx: 0, dy: 7 },
		F3: { room: 'main', dx: 8, dy: 0 },
		F4: { room: 'side', dx: 5, dy: 4 },
		F5: { room: 'main', dx: 0, dy: 4 },
		F6: { room: 'side', dx: 0, dy: 4 },
		F7: { room: 'wing', dx: 5, dy: 5 },
		F8: { room: 'wing', dx: 0, dy: 5 },
		W1: { room: 'main', dx: 4, dy: -1 },
		W2: { room: 'side', dx: 1, dy: -1 },
		W3: { room: 'wing', dx: 3, dy: -1 },
		W4: { room: 'main', dx: 0, dy: -1 },
	},
};

const WINDOWS: Record<StationTier, { room: 'main' | 'side' | 'wing'; dx: number }[]> = {
	1: [{ room: 'main', dx: 2 }],
	2: [
		{ room: 'main', dx: 2 },
		{ room: 'main', dx: 7 },
	],
	3: [
		{ room: 'main', dx: 2 },
		{ room: 'main', dx: 7 },
		{ room: 'side', dx: 4 },
	],
};

/** The side and wing room ids of a station, from its Tier 3 plan
 *  (src/stations.ts lists the main room first, then the side room, then the wing). */
export function stationRooms(biome: StationBiome): { side: string; wing: string } {
	const rooms = STATIONS[biome].tiers[2].plan.rooms || [];
	return { side: rooms[1]?.id || 'side', wing: rooms[2]?.id || 'wing' };
}

/** How a station is dressed at a tier (clamped into 1..3). */
export function stationDressing(biome: StationBiome, tier: number): StationDressing {
	const t = Math.min(3, Math.max(1, Math.floor(tier))) as StationTier;
	const rooms = stationRooms(biome);
	const roomId = (r: 'main' | 'side' | 'wing') => (r === 'main' ? 'main' : rooms[r]);
	const theme = THEMES[biome];
	const pieces = Object.entries(SLOTS[t]).map(([slot, at]) => ({
		room: roomId(at.room),
		dx: at.dx,
		dy: at.dy,
		shape: theme[slot as Slot],
	}));
	return {
		pieces,
		windows: WINDOWS[t].map((w) => ({ room: roomId(w.room), dx: w.dx })),
		lamps: t >= 2,
		stringLights: t >= 3,
	};
}
