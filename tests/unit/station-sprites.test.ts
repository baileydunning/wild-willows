import { describe, it, expect, vi } from 'vitest';
import { LIVE_STATIONS, STATIONS, plantCostFor } from '../../src/stations';

// The sprite modules import Phaser for its color helper only; this stands in
// for it so the sprite tables can be read without a canvas.
vi.mock('phaser', () => ({
	default: { Display: { Color: { HexStringToColor: (h: string) => ({ color: parseInt(h.slice(1), 16) }) } } },
}));

/** Size per tier, matching the 2x2, 4x3 and 6x4 footprints in src/structures.ts. */
const SIZES: Record<number, [number, number]> = { 1: [76, 96], 2: [140, 150], 3: [210, 172] };

describe('station sprites', () => {
	it('every live station has an outside sprite for every tier, at the footprint size', async () => {
		const { STATION_SPRITES } = await import('../../src/game/sprites/stations');
		for (const b of LIVE_STATIONS)
			for (const tier of [1, 2, 3]) {
				const s = STATION_SPRITES[`station-${b}-${tier}`];
				expect(s, `station-${b}-${tier}`).toBeTruthy();
				expect([s.w, s.h]).toEqual(SIZES[tier]);
			}
	});

	it('every station sprite also draws as an SVG, for the menus and the journal', async () => {
		// The SVG painter knows fewer shapes than Phaser does; a sprite that uses
		// one it does not know throws here instead of on the player's screen.
		const { stationSpriteDataUri } = await import('../../src/game/sprites/stations');
		for (const b of LIVE_STATIONS)
			for (const tier of [1, 2, 3])
				expect(stationSpriteDataUri(`station-${b}-${tier}`), `station-${b}-${tier}`).toMatch(/^data:image\/svg/);
	});

	it('every fixture is drawn with an object sprite that exists', async () => {
		const { OBJECT_SPRITES } = await import('../../src/game/sprites/objects');
		for (const b of LIVE_STATIONS)
			for (const td of STATIONS[b].tiers)
				for (const f of td.fixtures) expect(OBJECT_SPRITES[f.shape], `${b} ${f.id} -> ${f.shape}`).toBeTruthy();
	});
});

describe('dog sprites', () => {
	it('every breed has a sprite, and the bigger breeds are drawn bigger', async () => {
		const { DOG_SPRITES } = await import('../../src/game/sprites/dogs');
		const { DOG_BREEDS } = await import('../../src/dogs');
		for (const b of DOG_BREEDS) expect(DOG_SPRITES[`dog-${b.id}`], b.id).toBeTruthy();
		expect(DOG_SPRITES['dog-saint-bernard'].h).toBeGreaterThan(DOG_SPRITES['dog-border-collie'].h);
	});
});

describe('plantCostFor (the Seed Library)', () => {
	const tree = { plantable: true, plantCost: { seeds: 2, sand: 1 } };
	const open = (desert: number) => ({ unlockedBiomes: ['meadow', 'desert'], stations: { desert } });

	it('drops seeds for a desert planting once the desert station is at Tier 3', () => {
		expect(plantCostFor(tree, open(3), 'desert')).toEqual({ sand: 1 });
	});

	it('charges the full cost below Tier 3, or outside the desert', () => {
		expect(plantCostFor(tree, open(2), 'desert')).toEqual({ seeds: 2, sand: 1 });
		expect(plantCostFor(tree, open(3), 'meadow')).toEqual({ seeds: 2, sand: 1 });
	});

	it('does not change the definition it was given', () => {
		plantCostFor(tree, open(3), 'desert');
		expect(tree.plantCost).toEqual({ seeds: 2, sand: 1 });
	});
});
