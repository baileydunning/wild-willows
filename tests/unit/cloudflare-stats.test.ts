import { describe, expect, it } from 'vitest';
import { hourlySeries, splitByCache, statusClasses, workerSummary } from '../../server/cloudflare-stats';

describe('CloudflareStats aggregation', () => {
	it('counts hit, stale and updating as answered at the edge and everything else as reaching the origin', () => {
		const r = splitByCache([
			{ count: 90, dimensions: { cacheStatus: 'hit' } },
			{ count: 4, dimensions: { cacheStatus: 'stale' } },
			{ count: 1, dimensions: { cacheStatus: 'updating' } },
			{ count: 3, dimensions: { cacheStatus: 'revalidated' } }, // a 304 from Harper is still Harper
			{ count: 2, dimensions: { cacheStatus: 'miss' } },
		]);
		expect(r.requests).toBe(100);
		expect(r.servedAtEdge).toBe(95);
		expect(r.reachedOrigin).toBe(5);
		expect(r.edgeRatio).toBeCloseTo(0.95);
		expect(r.byStatus.revalidated).toBe(3);
	});

	it('reports no ratio rather than 0% when there was no traffic', () => {
		expect(splitByCache([]).edgeRatio).toBeNull();
	});

	it('folds status codes into classes and names only the errors', () => {
		const r = statusClasses([
			{ count: 50, dimensions: { edgeResponseStatus: 200 } },
			{ count: 5, dimensions: { edgeResponseStatus: 304 } },
			{ count: 3, dimensions: { edgeResponseStatus: 429 } },
			{ count: 1, dimensions: { edgeResponseStatus: 502 } },
		]);
		expect(r.classes).toEqual({ '2xx': 50, '3xx': 5, '4xx': 3, '5xx': 1 });
		expect(r.errorCodes).toEqual({ '429': 3, '502': 1 });
	});

	it('sums Worker groups and converts CPU from microseconds without averaging quantiles', () => {
		const r = workerSummary([
			{
				sum: { requests: 900, errors: 0, subrequests: 400 },
				quantiles: { cpuTimeP50: 1200, cpuTimeP99: 4000 },
				dimensions: { status: 'success' },
			},
			{
				sum: { requests: 100, errors: 100, subrequests: 0 },
				quantiles: { cpuTimeP50: 300, cpuTimeP99: 9000 },
				dimensions: { status: 'scriptThrewException' },
			},
		]);
		expect(r.requests).toBe(1000);
		expect(r.errors).toBe(100);
		expect(r.errorRate).toBeCloseTo(0.1);
		expect(r.cpuP50Ms).toBeCloseTo(1.2); // the busiest group's, not a blend
		expect(r.cpuP99Ms).toBeCloseTo(9); // the worst seen
	});

	it('stacks hourly rows into cache and origin, in time order', () => {
		const r = hourlySeries([
			{
				count: 5,
				sum: { visits: 1, edgeResponseBytes: 10 },
				dimensions: { datetimeHour: '2026-12-11T01:00:00Z', cacheStatus: 'dynamic' },
			},
			{
				count: 20,
				sum: { visits: 2, edgeResponseBytes: 30 },
				dimensions: { datetimeHour: '2026-12-11T00:00:00Z', cacheStatus: 'hit' },
			},
			{
				count: 3,
				sum: { visits: 0, edgeResponseBytes: 5 },
				dimensions: { datetimeHour: '2026-12-11T00:00:00Z', cacheStatus: 'miss' },
			},
		]);
		expect(r.hours.map((h) => h.hour)).toEqual(['2026-12-11T00:00:00Z', '2026-12-11T01:00:00Z']);
		expect(r.hours[0]).toMatchObject({ edge: 20, origin: 3, visits: 2, bytes: 35 });
		expect(r.hours[1]).toMatchObject({ edge: 0, origin: 5 });
	});
});
