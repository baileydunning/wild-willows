// Real colours and markings for every trait-built animal.
//
// composeAnimalDraw picks the body PLAN from what an animal is (duck, deer,
// frog...). This file says what the species actually LOOKS like: its coat or
// plumage colour, and the few markings a naturalist would use to tell it apart
// (a meadowlark's yellow breast and black V, a bald eagle's white head, a
// garter snake's stripe). The colours are baked into the texture, so the
// in-game sprite and the journal thumbnail match and nothing is tinted.
//
// Mark coordinates are in the logical pixel space of the body plan the species
// gets in compose.ts. Bird marks use the songbird plan unless noted.

import { C } from '../canvas';
import type { G } from '../canvas';

export interface Look {
	/** main body colour */
	body: string;
	/** head colour (birds), when it differs from the body */
	head?: string;
	/** bill colour (birds) */
	bill?: string;
	/** leg colour (waders and shorebirds) */
	legs?: string;
	/** markings drawn over the finished body plan */
	marks?: (g: G) => void;
}

const DK = 0x2e2018;
const f = (g: G, hex: string, a = 1) => g.fillStyle(C(hex), a);

// --- Songbird plan helpers (body ellipse at 13,13 17x12; head at 20,7 r4.6) --
const eye = (g: G, x = 21, y = 7) => g.fillStyle(DK, 1).fillCircle(x, y, 1.1);
const paleEye = (g: G, x = 21, y = 7) => {
	f(g, '#e8e4dc').fillCircle(x, y, 1.2);
	g.fillStyle(DK, 1).fillCircle(x + 0.2, y, 0.7);
};
const raptorEye = (g: G, iris = '#f2c033') => {
	g.lineStyle(1.4, C('#3a3026'), 1).lineBetween(18, 5.5, 23, 6.5);
	f(g, iris).fillCircle(21, 7, 1.8);
	g.fillStyle(DK, 1).fillCircle(21.3, 7, 1);
};
const belly = (g: G, hex: string) => f(g, hex).fillEllipse(14, 16, 11, 5);
const breast = (g: G, hex: string) => f(g, hex).fillEllipse(17.4, 12.6, 6.4, 6);
const wing = (g: G, hex: string) => f(g, hex).fillEllipse(10.5, 12, 11, 6.5);
const cap = (g: G, hex: string) => f(g, hex).fillEllipse(19.6, 4, 7.4, 4);
const tail = (g: G, hex: string) => f(g, hex).fillTriangle(2, 10, 8, 13, 3, 17);
const brow = (g: G, hex = '#f4f1ea') => g.lineStyle(1, C(hex), 1).lineBetween(18, 5.6, 23.4, 5.6);
const streaks = (g: G, hex: string, pts: [number, number][]) => {
	f(g, hex);
	for (const [x, y] of pts) g.fillEllipse(x, y, 1.4, 2.2);
};

export const LOOKS: Record<string, Look> = {
	// ------------------------------------------------------------------ mammals
	chipmunk: {
		body: '#a8693a',
		marks: (g) => f(g, '#f0e2c8').fillEllipse(17, 21, 8, 6), // pale belly
	},
	'antelope-squirrel': {
		body: '#a39684',
		marks: (g) => f(g, '#efe8dc').fillEllipse(17, 21.5, 8, 5),
	},
	'ground-squirrel': {
		// California ground squirrel: mottled grey-brown, flecked back, silver shoulders
		body: '#8a7964',
		marks: (g) => {
			f(g, '#cfc3ad');
			for (const [x, y] of [
				[13, 15],
				[16, 13],
				[19, 15],
				[14, 19],
				[18, 18],
				[7, 8],
				[8, 14],
			] as const)
				g.fillCircle(x, y, 0.8);
			f(g, '#b8b2a6').fillEllipse(19, 13, 6, 3); // silvery shoulder
			eye(g, 22, 8);
		},
	},
	porcupine: { body: '#3b3128' },
	bobcat: {
		body: '#b08a5e',
		marks: (g) => {
			f(g, '#efe4cc').fillEllipse(20, 21, 18, 4); // pale underside
			f(g, '#1e1a16').fillEllipse(4, 14, 3, 4); // black-tipped bob tail
		},
	},
	'prairie-vole': { body: '#7a6650' },
	'grasshopper-mouse': {
		body: '#94816a',
		marks: (g) => f(g, '#f2ece2').fillEllipse(17, 14.5, 16, 4), // white belly
	},
	'american-badger': { body: '#8a7a66' }, // grizzled grey-brown; the face stripe is in the plan
	beaver: { body: '#6b4a2e' },
	muskrat: { body: '#6e5038' },
	mink: {
		body: '#3a271b',
		marks: (g) => f(g, '#f2ece2').fillCircle(34, 13, 1.1), // white chin spot
	},
	'river-otter': { body: '#5a3e2a' },
	'sea-otter': {
		body: '#4a3426',
		marks: (g) => {
			f(g, '#cbb79c').fillCircle(33, 11, 5.2); // pale grizzled head
			f(g, '#cbb79c').fillCircle(30, 6.5, 1.8).fillCircle(35.5, 6.5, 1.8);
			g.fillStyle(0x1a1410, 1).fillCircle(37, 12, 1.1);
			g.fillStyle(DK, 1).fillCircle(33, 10, 1.2);
		},
	},
	'harbor-seal': { body: '#8a8a82' },
	'bighorn-sheep': {
		body: '#86684a',
		marks: (g) => f(g, '#efe6d4').fillEllipse(33, 14, 4, 3), // pale muzzle
	},
	'mountain-goat': { body: '#f2efe6' },
	pika: { body: '#8e7a62' },
	'yellow-bellied-marmot': {
		body: '#7a6248',
		marks: (g) => {
			f(g, '#d9a640').fillEllipse(15, 22, 12, 10); // the yellow belly
			f(g, '#e8e2d6').fillEllipse(17.5, 10, 6, 2.6); // pale band across the muzzle
			g.fillStyle(0x1a1410, 1).fillCircle(17.5, 10, 0.9);
		},
	},
	'snowshoe-hare': {
		// winter white, with the black ear tips that never turn
		body: '#f2efe8',
		marks: (g) => f(g, '#24201c').fillEllipse(19, 1.6, 3.4, 3).fillEllipse(24, 1.6, 3.4, 3),
	},
	jackrabbit: {
		body: '#ad9876',
		marks: (g) => {
			f(g, '#24201c').fillEllipse(19, 1.6, 3.4, 3).fillEllipse(24, 1.6, 3.4, 3); // black ear tips
			f(g, '#e8e0d0').fillCircle(4, 22, 2.6); // pale tail...
			f(g, '#2a2420').fillEllipse(4.6, 20.8, 4, 2.2); // ...with a black top, not a cottontail puff
		},
	},
	'pine-marten': { body: '#7a4e2c' },
	fisher: { body: '#3a2a20' },
	ermine: { body: '#f4f1ea' }, // winter coat; the black tail tip is drawn by the plan
	wolverine: { body: '#3e2c20' }, // the pale flank and brow bands are in the plan
	'flying-squirrel': { body: '#9a8470' },
	'kit-fox': {
		body: '#c4b394',
		marks: (g) => f(g, '#efe8d8').fillEllipse(22, 20, 16, 4),
	},
	elk: { body: '#b08a5a' }, // the dark neck and mane are drawn by the deer plan
	moose: { body: '#3e2c1e' },
	'bottlenose-dolphin': { body: '#8a949c' },

	// -------------------------------------------------------------------- birds
	nuthatch: {
		// white-breasted nuthatch: blue-grey back, white face and breast, black cap
		body: '#7f94a8',
		head: '#f2f0ea',
		bill: '#3a3a40',
		marks: (g) => {
			belly(g, '#f2f0ea');
			breast(g, '#f2f0ea');
			cap(g, '#1e1e22');
			eye(g);
		},
	},
	'western-meadowlark': {
		body: '#a5875a',
		bill: '#cdb48a',
		marks: (g) => {
			f(g, '#e8c23a').fillEllipse(17.4, 12.8, 7, 6.4); // yellow breast
			f(g, '#e8c23a').fillEllipse(21, 10.2, 4, 3); // yellow throat
			g.lineStyle(1.1, C('#1e1a16'), 1).lineBetween(15.4, 11, 17.8, 13.2).lineBetween(17.8, 13.2, 20.2, 11); // black V
			streaks(g, '#5e4a30', [
				[8, 10],
				[11, 9],
				[9, 13],
			]);
			brow(g, '#e8dcb8');
			eye(g);
		},
	},
	'red-tailed-hawk': {
		body: '#6e5038',
		marks: (g) => {
			belly(g, '#efe6d6');
			breast(g, '#efe6d6');
			streaks(g, '#5e4028', [
				[12, 16],
				[15, 17],
				[18, 16],
			]); // dark belly band
			tail(g, '#b5532f'); // the brick-red tail
			raptorEye(g);
		},
	},
	mallard: {
		// drake: green head, white collar, chestnut breast, grey body
		body: '#a9a69d',
		head: '#2f6b3e',
		bill: '#e5c93a',
		marks: (g) => {
			f(g, '#7a4a32').fillEllipse(21, 14, 7, 6); // chestnut breast
			g.lineStyle(1, C('#f4f1ea'), 1).lineBetween(20, 12.6, 25, 12.6); // white neck ring
			f(g, '#1e1e20').fillTriangle(2, 12, 6, 15, 4, 17); // black tail
			f(g, '#3a5aa0').fillRect(9, 12, 5, 1.6); // blue speculum
		},
	},
	'red-winged-blackbird': {
		body: '#1c1c1e',
		bill: '#2a2a2e',
		marks: (g) => {
			f(g, '#d8322a').fillEllipse(12, 10.6, 6, 3.4); // red shoulder patch
			f(g, '#e8c84a').fillEllipse(12, 12.6, 6, 1.6); // yellow lower edge
			paleEye(g);
		},
	},
	'sandhill-crane': {
		// wader plan: head at 20,6 r4
		body: '#9a9a94',
		bill: '#3a3a3a',
		legs: '#3a3a3a',
		marks: (g) => {
			f(g, '#d8322a').fillEllipse(20.5, 3.6, 5, 3); // red crown
			f(g, '#ece8de').fillEllipse(19.5, 8, 4, 2.4); // pale cheek
			f(g, '#7a5a3e', 0.35).fillEllipse(12, 15, 12, 7); // rusty wash
			eye(g, 21, 6);
		},
	},
	'great-blue-heron': {
		// heron plan: head at 22,5 r4.2
		body: '#7e8fa0',
		head: '#ece9e2',
		bill: '#e0a93f',
		legs: '#8a7a5a',
		marks: (g) => {
			g.lineStyle(1.4, C('#1e1e22'), 1).lineBetween(20, 3.6, 25, 3.2).lineBetween(20, 3.6, 15, 6); // black stripe + plume
			eye(g, 23, 4.5);
		},
	},
	'white-tailed-ptarmigan': {
		// winter white; chunky plan, head at 20,6
		body: '#f4f2ec',
		bill: '#1e1e20',
		marks: (g) => {
			f(g, '#d8322a').fillEllipse(20.5, 4.2, 3.6, 1.6); // red comb over the eye
			eye(g);
		},
	},
	nutcracker: {
		// Clark's nutcracker: grey, black wings with white patch, long dark bill
		body: '#9c9c98',
		bill: '#1e1e20',
		marks: (g) => {
			wing(g, '#1e1e22');
			f(g, '#f4f1ea').fillRect(12, 13.5, 4, 1.8); // white wing patch
			f(g, '#ece8de').fillEllipse(22, 9, 4, 2.4); // pale face
			eye(g);
		},
	},
	'gray-crowned-rosy-finch': {
		body: '#6e4a3a',
		bill: '#d8b25a',
		marks: (g) => {
			f(g, '#c98aa0').fillEllipse(12, 15.5, 11, 5); // rosy belly
			f(g, '#c98aa0').fillEllipse(9, 12, 6, 3); // rosy wing
			f(g, '#b8b8b4').fillEllipse(19, 4.4, 7, 3.8); // grey crown
			f(g, '#1e1a18').fillEllipse(21.5, 3.6, 3.6, 2); // black forehead
			eye(g);
		},
	},
	pipit: {
		body: '#8a7a62',
		bill: '#3a3530',
		marks: (g) => {
			belly(g, '#dccaa4');
			streaks(g, '#6e5a40', [
				[15, 13],
				[18, 13],
				[16.5, 15.5],
			]);
			brow(g, '#e8dcc0');
			eye(g);
		},
	},
	'mountain-chickadee': {
		// grey, black cap and bib, the white eyebrow that sets it apart
		body: '#9a9c9a',
		head: '#f4f2ec',
		bill: '#1e1e20',
		marks: (g) => {
			belly(g, '#ece8e0');
			cap(g, '#1e1e22');
			f(g, '#1e1e22').fillEllipse(21.2, 10.6, 3, 2.2); // black bib
			f(g, '#1e1e22').fillRect(18, 6.4, 5.6, 1.4); // black eye line
			brow(g);
			eye(g);
		},
	},
	'golden-eagle': { body: '#4e3624' },
	'bald-eagle': {
		body: '#3e2a1e',
		head: '#f4f2ec',
		marks: (g) => f(g, '#f4f2ec').fillTriangle(2, 8, 9, 13, 3, 15), // white tail
	},
	'brant-goose': {
		body: '#4a4038',
		head: '#1a1a1a',
		bill: '#1a1a1a',
		marks: (g) => {
			g.lineStyle(1, C('#f4f1ea'), 1).lineBetween(20, 8.6, 23.4, 8.6); // white necklace
			f(g, '#ece8e0').fillEllipse(6, 16.4, 6, 3); // white stern
		},
	},
	gull: {
		// western gull: white with dark grey back, yellow bill with a red spot
		body: '#f2f1ec',
		bill: '#e8c23a',
		marks: (g) => {
			f(g, '#5e646c').fillEllipse(11, 12, 15, 5); // dark grey mantle
			f(g, '#1e1e20').fillTriangle(2, 11, 6, 13, 3, 14); // black wingtips
			f(g, '#d8322a').fillCircle(29, 9.6, 0.8); // red gonys spot
		},
	},
	sanderling: {
		body: '#d4d2cc',
		bill: '#1e1e20',
		legs: '#1e1e20',
		marks: (g) => {
			f(g, '#f8f7f4').fillEllipse(12, 14.5, 12, 6); // white underparts
			f(g, '#2a2a2e').fillEllipse(13, 9.6, 4, 2.4); // dark shoulder
			eye(g, 19, 5);
		},
	},
	'snowy-plover': {
		body: '#d2bf9a',
		bill: '#1e1e20',
		legs: '#5a5a5a',
		marks: (g) => {
			f(g, '#f8f7f4').fillEllipse(12, 14.5, 12, 6);
			f(g, '#3a3530').fillEllipse(16.5, 10.6, 2.6, 3); // dark breast-side patch
			f(g, '#3a3530').fillRect(18, 3.6, 3, 1.2); // dark forehead bar
			eye(g, 19, 5);
		},
	},
	'brown-pelican': {
		body: '#76726a',
		head: '#f2ead2',
		bill: '#c9a35c',
	},
	'desert-hummingbird': {
		// Costa's: green back, pale belly, violet crown and gorget
		body: '#6e9a6a',
		marks: (g) => {
			belly(g, '#e8e6dc');
			f(g, '#6b3a9a').fillEllipse(20.4, 10, 5, 3.6); // violet gorget
			f(g, '#6b3a9a').fillEllipse(19.6, 4.4, 5.6, 2.8); // violet crown
			eye(g);
		},
	},
	quail: {
		// Gambel's quail: grey, chestnut crown and flanks, black face, the forward plume
		body: '#8a8e96',
		bill: '#2a2a2e',
		marks: (g) => {
			f(g, '#efe2bc').fillEllipse(14, 17.6, 12, 5); // buff belly
			f(g, '#9a4a2a').fillEllipse(8.6, 13, 9, 6); // chestnut flank
			g.lineStyle(0.8, C('#f4f1ea'), 1).lineBetween(5, 11.4, 11, 13).lineBetween(5, 14, 11, 15.4); // white flank streaks
			f(g, '#9a4a2a').fillEllipse(19.4, 3, 6.4, 3); // chestnut crown
			f(g, '#1e1e20').fillEllipse(22, 9.4, 4, 3.6); // black face and throat
			g.lineStyle(0.8, C('#f4f1ea'), 1).lineBetween(18, 5, 23.6, 5); // white eyebrow
			g.lineStyle(1, C('#1e1e20'), 1).lineBetween(20, 2, 22, 0.8); // plume stalk
			f(g, '#1e1e20').fillEllipse(23, 1.6, 3.2, 2.4); // the teardrop topknot, tipped forward
			eye(g, 21, 7);
		},
	},
	'cactus-woodpecker': {
		// Gila woodpecker: buff head and belly, black-and-white barred back
		body: '#b8a890',
		marks: (g) => {
			wing(g, '#2a2a2e');
			g.lineStyle(0.8, C('#f4f1ea'), 1)
				.lineBetween(6, 10, 15, 10)
				.lineBetween(5, 12, 15, 12)
				.lineBetween(6, 14, 14, 14);
			f(g, '#c0392b').fillCircle(19.6, 3.4, 2); // small red cap
			eye(g);
		},
	},
	'cactus-wren': {
		body: '#8a6a4a',
		bill: '#3a3026',
		marks: (g) => {
			belly(g, '#ece0c8');
			breast(g, '#ece0c8');
			f(g, '#2a2420');
			for (const [x, y] of [
				[15, 12],
				[18, 12],
				[16.5, 14],
				[19, 14.5],
				[13, 15],
			] as const)
				g.fillCircle(x, y, 0.8); // spotted breast
			cap(g, '#5a3e2a');
			brow(g);
			g.lineStyle(0.6, C('#f4f1ea'), 1).lineBetween(6, 10, 14, 10).lineBetween(6, 12, 14, 12); // streaked back
			eye(g);
		},
	},
	roadrunner: {
		// roadrunner plan: head at 21,6 r4
		body: '#7a6450',
		bill: '#3a3026',
		legs: '#6e8aa0',
		marks: (g) => {
			f(g, '#e8dcc6').fillEllipse(15, 15, 10, 5); // pale belly
			f(g, '#ece4d4');
			for (const [x, y] of [
				[9, 10],
				[12, 9],
				[15, 10],
				[11, 12],
				[14, 12],
			] as const)
				g.fillEllipse(x, y, 1.6, 1); // pale-edged streaks
			f(g, '#3a6ab8').fillCircle(23.6, 6.6, 1); // bare blue skin behind the eye
			f(g, '#d8502a').fillCircle(24.6, 6.8, 0.6);
			g.fillStyle(DK, 1).fillCircle(22, 5, 1.1);
		},
	},
	'wood-duck': {
		// duck plan: head at 23,9 r5
		body: '#8a6a4a',
		head: '#2e5a44',
		bill: '#d04a32',
		marks: (g) => {
			f(g, '#7a3a2e').fillEllipse(21, 15, 7, 6); // chestnut breast
			f(g, '#d8c08a').fillEllipse(13, 16, 10, 4); // buff flank
			g.lineStyle(0.8, C('#f4f1ea'), 1)
				.lineBetween(20, 15.6, 22, 12) // white shoulder bar
				.lineBetween(19, 6, 27, 7.6) // white face stripes
				.lineBetween(20, 10.6, 25, 11.6);
			f(g, '#f4f1ea').fillEllipse(24.6, 12.4, 3, 2); // white chin
			f(g, '#3a5a8a').fillTriangle(17, 7, 21, 4, 16, 11); // swept-back crest
			f(g, '#d8322a').fillCircle(25, 8.5, 1.3); // red eye
			g.fillStyle(DK, 1).fillCircle(25, 8.5, 0.6);
		},
	},
	'pileated-woodpecker': {
		body: '#1e1e20',
		bill: '#3a3a3a',
		marks: (g) => {
			g.lineStyle(1.2, C('#f4f1ea'), 1).lineBetween(17, 8.4, 23, 9.4).lineBetween(17, 8.4, 14, 12); // white face-and-neck stripe
			f(g, '#c0392b').fillTriangle(16, 4, 20, -0.4, 23, 4); // pointed red crest
			g.fillStyle(0xf4f1ea, 1).fillCircle(21, 7, 1.1);
			g.fillStyle(DK, 1).fillCircle(21.2, 7, 0.6);
		},
	},
	'american-goldfinch': {
		body: '#f2d23a',
		bill: '#e8a060',
		marks: (g) => {
			wing(g, '#1e1e20');
			g.lineStyle(1, C('#f4f1ea'), 1).lineBetween(7, 13, 14, 13); // white wing bar
			tail(g, '#1e1e20');
			f(g, '#1e1e20').fillEllipse(21.4, 4, 5, 3.4); // black forehead cap
			eye(g);
		},
	},
	bluebird: {
		body: '#3f6fc4',
		bill: '#2a2a2e',
		marks: (g) => {
			breast(g, '#c9733a');
			f(g, '#c9733a').fillEllipse(21, 10.4, 4, 3);
			f(g, '#f2ede4').fillEllipse(12, 17, 9, 4); // white belly
			eye(g);
		},
	},
	'marsh-wren': {
		body: '#8a6440',
		bill: '#3a3026',
		marks: (g) => {
			belly(g, '#e8dcc6');
			f(g, '#1e1a16').fillEllipse(11, 10, 7, 3); // black back patch
			g.lineStyle(0.6, C('#f4f1ea'), 1).lineBetween(8, 9.6, 14, 9.6).lineBetween(8, 10.8, 14, 10.8); // white back stripes
			cap(g, '#4a3424');
			brow(g);
			eye(g);
		},
	},
	kingfisher: {
		// belted kingfisher: blue-grey, white collar, blue breast band, ragged crest
		body: '#5a7a9a',
		bill: '#2a2a2e',
		marks: (g) => {
			belly(g, '#f4f1ea');
			f(g, '#5a7a9a').fillEllipse(15.5, 13.6, 9, 2.4); // blue breast band
			f(g, '#f4f1ea').fillEllipse(21, 11, 6, 2.6); // white collar
			f(g, '#f4f1ea').fillCircle(22.6, 5.6, 0.9); // white spot before the eye
			eye(g);
		},
	},
	'desert-hawk': {
		// Harris's hawk: dark brown, chestnut shoulders and thighs, white tail base
		body: '#3a2a20',
		marks: (g) => {
			f(g, '#9a4a2a').fillEllipse(13, 11, 9, 4.4); // chestnut shoulder
			f(g, '#9a4a2a').fillEllipse(14, 17, 7, 3.6); // chestnut thigh
			f(g, '#f4f1ea').fillTriangle(5, 11.6, 8, 13, 5.4, 15); // white tail base
			raptorEye(g, '#e0b040');
		},
	},
	goshawk: {
		// grey back, dark cap, bold white eyebrow, pale grey breast, red eye
		body: '#6e7884',
		marks: (g) => {
			belly(g, '#cfd2d4');
			breast(g, '#cfd2d4');
			cap(g, '#2a2e36');
			g.lineStyle(1.1, C('#f4f1ea'), 1).lineBetween(17.6, 5.6, 23.4, 6); // white brow
			f(g, '#c0392b').fillCircle(21, 7.4, 1.6);
			g.fillStyle(DK, 1).fillCircle(21.3, 7.4, 0.9);
		},
	},
	'peregrine-falcon': {
		// slate back, black hood and moustache, pale breast, yellow eye-ring
		body: '#5e6672',
		marks: (g) => {
			belly(g, '#e8e4dc');
			breast(g, '#efece4');
			f(g, '#1e2026').fillEllipse(19.6, 4.6, 8, 5); // black hood
			f(g, '#1e2026').fillTriangle(19, 7, 21.6, 7, 20, 11); // moustache stripe
			f(g, '#f2c033').fillCircle(21, 6.6, 1.6); // yellow eye-ring
			g.fillStyle(DK, 1).fillCircle(21.2, 6.6, 0.9);
		},
	},
	raven: { body: '#1a1a20' },
	'black-swift': { body: '#26262e' },
	'burrowing-owl': { body: '#8a6a46' },
	'elf-owl': { body: '#8a7e6a' },
	'snowy-owl': { body: '#f4f2ec' },
	'snow-bunting': {
		body: '#f2f0ea',
		bill: '#3a3a3a',
		marks: (g) => {
			f(g, '#1e1e20').fillEllipse(10, 11, 10, 4); // black back
			f(g, '#1e1e20').fillTriangle(2, 10, 8, 12, 4, 13.6); // black tail centre
			eye(g);
		},
	},

	// ------------------------------------------------------- reptiles and snakes
	'painted-turtle': {
		body: '#353d30',
		marks: (g) => {
			f(g, '#c8402a').fillEllipse(15, 16.2, 20, 2); // red-edged rim
			g.lineStyle(0.7, C('#e8c84a'), 1).lineBetween(24, 11, 29, 11).lineBetween(24, 13, 29, 13); // yellow head stripes
			g.lineStyle(0.6, C('#c8a84a'), 0.6).strokeCircle(15, 11, 5);
			g.fillStyle(DK, 1).fillCircle(27, 11, 1);
		},
	},
	'river-cooter': {
		body: '#4e5238',
		marks: (g) => {
			g.lineStyle(0.7, C('#e8c84a'), 1).lineBetween(24, 11, 29, 11).lineBetween(24, 13, 29, 13); // yellow head stripes
			g.fillStyle(DK, 1).fillCircle(27, 11, 1);
		},
	},
	'snapping-turtle': { body: '#585440' },
	'desert-tortoise': {
		body: '#86684a',
		marks: (g) => {
			g.lineStyle(0.6, C('#5e4630'), 0.7)
				.strokeCircle(10, 10, 2.2)
				.strokeCircle(15, 8.4, 2.2)
				.strokeCircle(20, 10, 2.2); // growth-ringed scutes
			f(g, '#b89a72').fillCircle(26, 12, 3.4); // pale head
			f(g, '#b89a72').fillRect(7, 16, 3.4, 4).fillRect(20, 16, 3.4, 4); // thick elephantine legs
			g.fillStyle(DK, 1).fillCircle(27, 11, 1);
		},
	},
	'sea-turtle': {
		body: '#6a5e44',
		marks: (g) => {
			g.lineStyle(0.5, C('#3e3628'), 0.6)
				.strokeCircle(11, 10, 2.2)
				.strokeCircle(16, 8.6, 2.2)
				.strokeCircle(21, 10, 2.2); // scutes
		},
	},
	'horned-lizard': {
		body: '#b8a07a',
		marks: (g) => {
			f(g, '#6e5a3e');
			for (const [x, y] of [
				[10, 9],
				[15, 8],
				[20, 9],
			] as const)
				g.fillEllipse(x, y, 3, 2); // dark back blotches
			f(g, '#efe6d4');
			for (const sx of [8, 12, 16, 20]) g.fillTriangle(sx, 13.6, sx + 1, 12, sx + 2, 13.6); // fringe scales along the flank
		},
	},
	'garter-snake': { body: '#2e3a2e' },
	ratsnake: { body: '#26262a' },
	rattlesnake: { body: '#b09a72' },

	// --------------------------------------------------------------- amphibians
	'chorus-frog': {
		body: '#8a8f6a',
		marks: (g) => {
			g.lineStyle(1.1, C('#4a4e36'), 1).lineBetween(10, 9, 9, 15).lineBetween(13, 8, 13, 16).lineBetween(16, 9, 17, 15); // three dark back stripes
			g.lineStyle(1, C('#2e2a22'), 1).lineBetween(4, 9, 8, 9).lineBetween(18, 9, 22, 9); // dark eye stripes
			g.fillStyle(DK, 1).fillCircle(7, 7, 1.2).fillCircle(19, 7, 1.2);
		},
	},
	'boreal-toad': {
		body: '#6e6656',
		marks: (g) => {
			g.lineStyle(1.2, C('#e0d8c0'), 1).lineBetween(13, 7, 13, 17); // pale stripe down the back
			f(g, '#4a4236').fillCircle(9, 11, 1.3).fillCircle(17, 13, 1.3).fillCircle(16, 9.6, 1.1).fillCircle(9, 14.6, 1.2); // dark warts
		},
	},
	'leopard-frog': {
		body: '#6e9a4a',
		marks: (g) => {
			for (const [x, y] of [
				[9, 10],
				[16, 10],
				[12.5, 13],
				[8, 14],
				[18, 14],
			] as const) {
				f(g, '#d8e0b0').fillCircle(x, y, 1.9); // pale-rimmed
				f(g, '#2e3a22').fillCircle(x, y, 1.4); // dark spots
			}
		},
	},
	'wood-frog': {
		body: '#9a7452',
		marks: (g) => {
			f(g, '#2e2018').fillEllipse(5, 9.6, 5, 3).fillEllipse(21, 9.6, 5, 3); // dark robber's mask
			f(g, '#e8dcc6').fillEllipse(13, 15.6, 9, 3); // pale lip line
		},
	},

	// --------------------------------------------------------------------- fish
	minnow: {
		body: '#8a8a64',
		marks: (g) => {
			f(g, '#d8d4b8').fillEllipse(14, 10.6, 14, 3.6); // pale belly
			g.lineStyle(0.8, C('#4e4e36'), 1).lineBetween(7, 8, 21, 8); // dark lateral stripe
			g.fillStyle(DK, 1).fillCircle(20, 7, 1.2);
		},
	},
	anchovy: {
		body: '#5e7e90',
		marks: (g) => {
			f(g, '#dfe6ea').fillEllipse(14, 10.4, 15, 4); // silver belly
			g.lineStyle(0.9, C('#e8eef2'), 1).lineBetween(7, 8, 21, 8); // silver side stripe
			g.fillStyle(DK, 1).fillCircle(20, 7, 1.2);
		},
	},

	// ------------------------------------------------------------------ insects
	grasshopper: { body: '#8a8a4a' },
	bumblebee: {
		body: '#e8c23a',
		marks: (g) => f(g, '#1e1a16').fillCircle(18, 9, 3.4).fillEllipse(5.4, 11, 3, 6), // black head and tail
	},
	'cactus-bee': {
		body: '#b8a58a',
		marks: (g) => f(g, '#3a3026').fillCircle(18, 9, 3.4),
	},
	dragonfly: {
		// common green darner: green thorax, blue abdomen
		body: '#3f8a4a',
		marks: (g) => {
			f(g, '#3a6ab8').fillRect(3, 9, 12, 2.4);
			g.fillStyle(DK, 1).fillCircle(21, 9, 1);
		},
	},
	'water-strider': {
		body: '#3e3a32',
		marks: (g) => {
			g.lineStyle(0.8, C('#3e3a32'), 1)
				.lineBetween(14, 12, 23, 18)
				.lineBetween(9, 12, 1, 18)
				.lineBetween(14, 10, 24, 4)
				.lineBetween(9, 10, 0, 4); // long rowing legs
		},
	},

	// ------------------------------------------------------------ invertebrates
	'shore-crab': {
		body: '#5a3a46',
		marks: (g) => {
			g.lineStyle(0.6, C('#7a8a5a'), 1).lineBetween(7, 11, 19, 11).lineBetween(8, 14, 18, 14); // green-banded carapace
		},
	},
	'sea-star': { body: '#8a3a8a' }, // ochre stars run purple on the California coast
	anemone: { body: '#5aa06a' },
	mussel: { body: '#2e3442' },
	'freshwater-mussel': { body: '#6a5e3e' },
	scorpion: {
		// giant hairy scorpion: yellow with a dark back
		body: '#d8b25a',
		marks: (g) => f(g, '#6e5430').fillEllipse(12, 12, 9, 4),
	},
	'desert-tarantula': {
		body: '#c9a878',
		marks: (g) => {
			g.lineStyle(1.6, C('#3a2c22'), 1);
			for (const s of [-1, 1]) for (let i = 0; i < 4; i++) g.lineBetween(12, 11, 12 + s * (8 + i), 6 + i * 4); // dark legs
			f(g, '#7a4a2a').fillCircle(12, 13.6, 4.6); // reddish-brown abdomen
			f(g, '#c9a878').fillCircle(12, 6, 3);
			g.fillStyle(DK, 1).fillCircle(11, 5, 0.9).fillCircle(13, 5, 0.9);
		},
	},
	'garden-spider': {
		// yellow garden spider: black-and-yellow abdomen, silver head
		body: '#1e1e1e',
		marks: (g) => {
			f(g, '#e8c23a').fillEllipse(9.6, 11, 3, 5).fillEllipse(14.4, 11, 3, 5).fillEllipse(12, 15.6, 6, 2.4);
			f(g, '#d8d8d4').fillCircle(12, 6, 3);
			g.fillStyle(DK, 1).fillCircle(11, 5, 0.9).fillCircle(13, 5, 0.9);
		},
	},
};

/** True when the species has a real colour scheme (so its sprite is never tinted). */
export const hasLook = (id: string) => !!LOOKS[id];
