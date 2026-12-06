import { describe, it, expect } from 'vitest';
import { STATION_SITES, stationBlocksAt, stationDoor } from '../../src/structures';
import { LIVE_STATIONS } from '../../src/stations';
import { habitatReport } from '../../src/habitatProgress';

// A station's door, and the sign beside it, sit right in front of the building
// as it stands at each tier, not out where the Tier 3 front will one day be.

describe('station doors', () => {
	it('open on the south face of the building at every tier, never inside it', () => {
		for (const b of LIVE_STATIONS)
			for (const tier of [1, 2, 3]) {
				const d = stationDoor(b, tier);
				const fp = STATION_SITES[b].footprint[tier as 1 | 2 | 3];
				expect(d.y, `${b} ${tier}`).toBe(fp.y1 + 1);
				expect(d.x, `${b} ${tier}`).toBeGreaterThanOrEqual(fp.x0);
				expect(d.x, `${b} ${tier}`).toBeLessThanOrEqual(fp.x1);
				expect(stationBlocksAt(b, tier, (d.x + 0.5) * 32, (d.y + 0.5) * 32), `${b} ${tier}`).toBe(false);
			}
	});
});

describe('the habitat card after placing something', () => {
	it('does not count an animal that placement just brought home as "already back"', () => {
		const data: any = {
			animals: [{ id: 'song-sparrow', biome: 'meadow', requirements: { objects: { 'hidden-grass-nest': 1 } } }],
		};
		const state: any = { discoveries: [{ animalId: 'song-sparrow' }], placements: [], player: {} };
		expect(habitatReport(data, state, 'hidden-grass-nest', 'meadow').comforts).toBe(1);
		expect(habitatReport(data, state, 'hidden-grass-nest', 'meadow', ['song-sparrow']).comforts).toBe(0);
	});
});
