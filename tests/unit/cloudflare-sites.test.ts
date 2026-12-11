import { describe, expect, it } from 'vitest';
import { siteBreakdown, workerWall } from '../../server/cloudflare-stats';

const host = (h: string, extra: Record<string, any> = {}) => ({ clientRequestHTTPHost: h, ...extra });

describe('CloudflareStats per site', () => {
	const R = {
		byHost: [
			{ count: 300, sum: { visits: 40, edgeResponseBytes: 9_000 }, dimensions: host('play.wildwillows.app') },
			{ count: 900, sum: { visits: 120, edgeResponseBytes: 50_000 }, dimensions: host('wildwillows.app') },
		],
		hostStatus: [
			{ count: 880, dimensions: host('wildwillows.app', { edgeResponseStatus: 200 }) },
			{ count: 20, dimensions: host('wildwillows.app', { edgeResponseStatus: 404 }) },
			{ count: 297, dimensions: host('play.wildwillows.app', { edgeResponseStatus: 200 }) },
			{ count: 3, dimensions: host('play.wildwillows.app', { edgeResponseStatus: 502 }) },
		],
		hostCache: [
			{ count: 600, dimensions: host('wildwillows.app', { cacheStatus: 'hit' }) },
			{ count: 300, dimensions: host('wildwillows.app', { cacheStatus: 'dynamic' }) },
			{ count: 300, dimensions: host('play.wildwillows.app', { cacheStatus: 'dynamic' }) },
		],
		pages: [
			{ count: 12, sum: { visits: 10 }, dimensions: host('wildwillows.app', { clientRequestPath: '/teachers' }) },
			{ count: 80, sum: { visits: 70 }, dimensions: host('wildwillows.app', { clientRequestPath: '/' }) },
			{ count: 35, sum: { visits: 30 }, dimensions: host('play.wildwillows.app', { clientRequestPath: '/' }) },
		],
	};

	it('splits traffic, errors, cache and pages by hostname, busiest site first', () => {
		const [site, demo] = siteBreakdown(R);
		expect(site.host).toBe('wildwillows.app');
		expect(site.status!.classes['4xx']).toBe(20);
		expect(site.cache!.edgeRatio).toBeCloseTo(600 / 900);
		expect(site.pages!.map((p) => p.path)).toEqual(['/', '/teachers']);
		expect(demo.host).toBe('play.wildwillows.app');
		expect(demo.status!.classes['5xx']).toBe(3);
		expect(demo.pages).toEqual([{ path: '/', views: 35, visits: 30, bytes: 0 }]);
	});

	it('leaves a refused group null for every site, so the panel can say why', () => {
		const [site] = siteBreakdown({ ...R, pages: null, hostCache: null });
		expect(site.pages).toBeNull();
		expect(site.cache).toBeNull();
		expect(site.status).not.toBeNull();
	});

	it("takes the Worker's wall time from the busiest status, worst p99, in ms", () => {
		const w = workerWall([
			{
				sum: { requests: 900 },
				quantiles: { wallTimeP50: 45_000, wallTimeP99: 400_000 },
				dimensions: { status: 'success' },
			},
			{
				sum: { requests: 5 },
				quantiles: { wallTimeP50: 9_000_000, wallTimeP99: 9_500_000 },
				dimensions: { status: 'clientDisconnected' },
			},
		]);
		expect(w.wallP50Ms).toBe(45);
		expect(w.wallP99Ms).toBe(9_500);
		expect(workerWall([])).toEqual({ wallP50Ms: null, wallP99Ms: null });
	});
});
