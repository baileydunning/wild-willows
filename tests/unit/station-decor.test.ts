import { describe, it, expect, vi } from 'vitest';
import { layoutOf } from '../../src/homePlan';
import { LIVE_STATIONS, tierDef } from '../../src/stations';
import { LIGHT_SHAPES, STATION_LOOKS, stationDressing } from '../../src/stationDecor';

// The sprite modules use Phaser only for its color helper.
vi.mock('phaser', () => ({
	default: { Display: { Color: { HexStringToColor: (h: string) => ({ color: parseInt(h.slice(1), 16) }) } } },
}));

// How each station is dressed (src/stationDecor.ts): nothing in the way of what
// you walk up to or through, and every tier visibly more than the one before.

const TIERS = [1, 2, 3] as const;

describe('station dressing', () => {
	it.each(LIVE_STATIONS.flatMap((b) => TIERS.map((t) => [b, t] as const)))(
		'%s tier %i keeps clear of fixtures, builds, the exit, doorways and windows',
		(biome, tier) => {
			const def = tierDef(biome, tier);
			const L = layoutOf(def.plan, 30, 20);
			const d = stationDressing(biome, tier);
			const roomOf = (id: string) => {
				const r = L.rooms.find((rm) => rm.id === id);
				expect(r, `${biome} ${tier} room ${id}`).toBeTruthy();
				return r!;
			};
			const taken = new Set<string>();
			for (const f of def.fixtures) {
				const r = roomOf(f.room);
				taken.add(`${r.x0 + f.dx},${r.y0 + f.dy}`);
			}
			for (const b of def.builds || [])
				if (b.where === 'inside') {
					const r = roomOf(b.room!);
					taken.add(`${r.x0 + (b.dx || 0)},${r.y0 + (b.dy || 0)}`);
				}
			const windows = new Set<string>();
			for (const w of d.windows) {
				const r = roomOf(w.room);
				expect(w.dx).toBeGreaterThanOrEqual(0);
				expect(r.x0 + w.dx).toBeLessThanOrEqual(r.x1);
				windows.add(`${r.x0 + w.dx},${r.y0 - 1}`);
			}
			const used = new Set<string>();
			const problems: string[] = [];
			for (const p of d.pieces) {
				const r = roomOf(p.room);
				const x = r.x0 + p.dx;
				const y = r.y0 + p.dy;
				const at = `${x},${y}`;
				const what = `${biome} ${tier} ${p.shape} at ${p.room} ${p.dx},${p.dy}`;
				const wall = p.dy === -1;
				const nextToDoorway = [...L.openings].some((o) => {
					const [ox, oy] = o.split(',').map(Number);
					return Math.abs(ox - x) <= 1 && oy === y;
				});
				if (x < r.x0 || x > r.x1) problems.push(`${what}: off the room`);
				if (wall && windows.has(at)) problems.push(`${what}: on a window`);
				if (!wall && (y < r.y0 || y > r.y1)) problems.push(`${what}: off the floor`);
				if (!wall && taken.has(at)) problems.push(`${what}: on a fixture`);
				// the exit, and the tile you walk in on above it
				if (!wall && x === L.doorX && y >= L.doorY - 1) problems.push(`${what}: in the way of the exit`);
				// either side of a doorway between rooms
				if (!wall && nextToDoorway) problems.push(`${what}: beside a doorway`);
				if (used.has(at)) problems.push(`${what}: shares a tile`);
				used.add(at);
			}
			expect(problems).toEqual([]);
		},
	);

	it('grows with every tier', () => {
		for (const b of LIVE_STATIONS) {
			const [one, two, three] = TIERS.map((t) => stationDressing(b, t));
			expect(two.pieces.length).toBeGreaterThan(one.pieces.length);
			expect(three.pieces.length).toBeGreaterThan(two.pieces.length);
			expect(two.windows.length).toBeGreaterThan(one.windows.length);
			expect([one.lamps, two.lamps, three.lamps]).toEqual([false, true, true]);
			expect([one.stringLights, two.stringLights, three.stringLights]).toEqual([false, false, true]);
			// something to light the lamps with from Tier 2
			expect(two.pieces.some((p) => LIGHT_SHAPES.has(p.shape))).toBe(true);
		}
	});

	it('every station has its own look', () => {
		const looks = LIVE_STATIONS.map((b) =>
			stationDressing(b, 3)
				.pieces.map((p) => p.shape)
				.join(),
		);
		expect(new Set(looks).size).toBe(LIVE_STATIONS.length);
		for (const b of LIVE_STATIONS) expect(STATION_LOOKS[b].view).toMatch(/^#[0-9a-f]{6}$/);
	});

	it('every piece is a sprite that exists, and none repeats a fixture of the same station', async () => {
		const { OBJECT_SPRITES } = await import('../../src/game/sprites/objects');
		for (const b of LIVE_STATIONS) {
			const fixtureShapes = new Set(tierDef(b, 3).fixtures.map((f) => f.shape));
			for (const t of TIERS)
				for (const p of stationDressing(b, t).pieces) {
					expect(OBJECT_SPRITES[p.shape], p.shape).toBeTruthy();
					expect(fixtureShapes.has(p.shape), `${b} ${p.shape}`).toBe(false);
				}
		}
	});
});
