import { afterEach, describe, expect, it, vi } from 'vitest';
import { noteServerTime, resetServerClock, serverNow } from '../../src/serverClock';
import { basketSurelyFull, nodeReady } from '../../src/game/worldRules';

// The most refused action on /dashboard was "still regrowing": the client
// judged a node ready by its own clock, and a device running fast gathered
// early. Readiness now runs on the server's clock (src/serverClock.ts).

afterEach(() => {
	vi.useRealTimers();
	resetServerClock();
});

describe('serverNow', () => {
	it('follows the server when the device clock runs fast', () => {
		vi.useFakeTimers();
		vi.setSystemTime(1_000_000 + 8_000); // device 8s ahead
		noteServerTime(1_000_000);
		expect(serverNow()).toBe(1_000_000);
		vi.advanceTimersByTime(5_000);
		expect(serverNow()).toBe(1_005_000);
	});

	it('a node harvested 75s ago by the server clock is not ready early on a fast device', () => {
		vi.useFakeTimers();
		const harvestedAt = 1_000_000;
		vi.setSystemTime(harvestedAt + 70_000 + 8_000); // server: 70s later, device 8s ahead
		noteServerTime(harvestedAt + 70_000);
		expect(nodeReady(harvestedAt, 75, Date.now())).toBe(true); // the old check: wrong
		expect(nodeReady(harvestedAt, 75, serverNow())).toBe(false);
	});

	it('ignores a stamp it has already seen (optimistic patch, cached snapshot)', () => {
		vi.useFakeTimers();
		vi.setSystemTime(2_000_000);
		noteServerTime(2_000_000);
		vi.advanceTimersByTime(30_000);
		noteServerTime(2_000_000); // same snapshot again, 30s later
		expect(serverNow()).toBe(2_030_000);
	});

	it('ignores junk', () => {
		noteServerTime(undefined);
		noteServerTime('nope');
		noteServerTime(0);
		expect(Math.abs(serverNow() - Date.now())).toBeLessThan(5);
	});
});

describe('basketSurelyFull', () => {
	it('is full when the item count reaches capacity', () => {
		expect(basketSurelyFull({ seed: 150, stone: 50 }, 200)).toBe(true);
		expect(basketSurelyFull({ seed: 199 }, 200)).toBe(false);
	});

	it('leaves weight-only fullness to the server', () => {
		// 100 stone at weight 2 is full on the server; the client cannot know the
		// weight perks, so it lets the request through.
		expect(basketSurelyFull({ stone: 100 }, 200)).toBe(false);
	});

	it('never blocks on missing data', () => {
		expect(basketSurelyFull(undefined, 200)).toBe(false);
		expect(basketSurelyFull({ seed: 5 }, 0)).toBe(false);
	});
});
