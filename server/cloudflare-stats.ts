// Wild Willows — server: cloudflare-stats
//
// The pure half of /CloudflareStats/ (server/endpoints-cloudflare.ts): turning
// Cloudflare's GraphQL groups into the numbers the dashboard shows. Kept apart
// from the endpoint so it can be unit-tested without Harper's globals.

/** Cache statuses that mean the edge answered without asking the origin.
 *  `revalidated` is deliberately NOT here: the edge sent a conditional request
 *  and the origin answered it, so it reached Harper, even if only for a 304. */
export const SERVED_AT_EDGE = new Set(['hit', 'stale', 'updating']);

type Groups = { count: number; dimensions?: Record<string, any>; sum?: Record<string, number> }[];

export const num = (x: any) => (typeof x === 'number' && isFinite(x) ? x : 0);
export const total = (g: Groups) => g.reduce((s, r) => s + num(r.count), 0);

/** Requests answered by the edge vs. sent on to the origin, from cacheStatus groups. */
export function splitByCache(groups: Groups) {
	let edge = 0;
	let origin = 0;
	const byStatus: Record<string, number> = {};
	for (const g of groups || []) {
		const status = String(g.dimensions?.cacheStatus || 'unknown');
		const c = num(g.count);
		byStatus[status] = (byStatus[status] || 0) + c;
		if (SERVED_AT_EDGE.has(status)) edge += c;
		else origin += c;
	}
	const all = edge + origin;
	return { requests: all, servedAtEdge: edge, reachedOrigin: origin, edgeRatio: all ? edge / all : null, byStatus };
}

/** 2xx/3xx/4xx/5xx totals plus the codes worth naming. */
export function statusClasses(groups: Groups) {
	const classes: Record<string, number> = { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 };
	const codes: Record<string, number> = {};
	for (const g of groups || []) {
		const code = num(g.dimensions?.edgeResponseStatus);
		const c = num(g.count);
		const k = `${Math.floor(code / 100)}xx`;
		if (k in classes) classes[k] += c;
		if (code >= 400) codes[String(code)] = (codes[String(code)] || 0) + c;
	}
	return { classes, errorCodes: codes };
}

/** Sum the per-status worker groups. CPU quantiles cannot be added across
 *  groups, so p50 is the busiest group's and p99 the worst one seen. */
export function workerSummary(groups: any[]) {
	let requests = 0,
		errors = 0,
		subrequests = 0,
		p99: number | null = null,
		p50: number | null = null,
		biggest = -1;
	const byStatus: Record<string, number> = {};
	for (const g of groups || []) {
		const r = num(g?.sum?.requests);
		requests += r;
		errors += num(g?.sum?.errors);
		subrequests += num(g?.sum?.subrequests);
		const st = String(g?.dimensions?.status || 'unknown');
		byStatus[st] = (byStatus[st] || 0) + r;
		const q = g?.quantiles || {};
		if (typeof q.cpuTimeP99 === 'number') p99 = Math.max(p99 ?? 0, q.cpuTimeP99);
		if (r > biggest && typeof q.cpuTimeP50 === 'number') {
			biggest = r;
			p50 = q.cpuTimeP50;
		}
	}
	// cpuTime is reported in microseconds.
	return {
		requests,
		errors,
		subrequests,
		errorRate: requests ? errors / requests : null,
		cpuP50Ms: p50 == null ? null : p50 / 1000,
		cpuP99Ms: p99 == null ? null : p99 / 1000,
		byStatus,
	};
}

/** Hourly rows of {hour, edge, origin, visits, bytes}, from (hour × cacheStatus) groups. */
export function hourlySeries(groups: any[]) {
	const by = new Map<string, { hour: string; edge: number; origin: number; visits: number; bytes: number }>();
	for (const g of groups || []) {
		const hour = String(g?.dimensions?.datetimeHour || '');
		if (!hour) continue;
		const row = by.get(hour) || { hour, edge: 0, origin: 0, visits: 0, bytes: 0 };
		const c = num(g?.count);
		if (SERVED_AT_EDGE.has(String(g?.dimensions?.cacheStatus))) row.edge += c;
		else row.origin += c;
		row.visits += num(g?.sum?.visits);
		row.bytes += num(g?.sum?.edgeResponseBytes);
		by.set(hour, row);
	}
	return { hours: [...by.values()].sort((a, b) => a.hour.localeCompare(b.hour)), error: null };
}

export function tally(groups: any[], dim: string) {
	const out: Record<string, number> = {};
	for (const g of groups || []) {
		const k = String(g?.dimensions?.[dim] ?? 'unknown') || 'unknown';
		out[k] = (out[k] || 0) + num(g?.count);
	}
	return out;
}

/* ------------------------------------------------------------ per site
 *
 * One zone serves two different things: the website at wildwillows.app (a
 * proxied CNAME in front of Harper) and the browser demo at
 * play.wildwillows.app (a Worker on a custom domain). Totals across both say
 * little about either, so these split every host-aware group by hostname. */

const hostOf = (g: any) => String(g?.dimensions?.clientRequestHTTPHost || 'unknown');

function groupByHost(rows: any[] | null | undefined): Map<string, any[]> {
	const out = new Map<string, any[]>();
	for (const g of rows || []) {
		const h = hostOf(g);
		const list = out.get(h);
		if (list) list.push(g);
		else out.set(h, [g]);
	}
	return out;
}

/** A finite number, or null — for timings, where 0 would read as "instant". */
const ms = (x: any): number | null => (typeof x === 'number' && isFinite(x) ? x : null);

export type SiteInput = {
	byHost?: any[] | null;
	hostStatus?: any[] | null;
	hostCache?: any[] | null;
	pages?: any[] | null;
	timingAvg?: any[] | null;
	ttfbQ?: any[] | null;
	originQ?: any[] | null;
};

/**
 * Everything the dashboard shows per hostname: traffic, cache, errors, timing
 * and the pages people opened. A group that Cloudflare refused is passed as
 * null and leaves its part of every site null, so the panel can say why rather
 * than show a zero.
 */
export function siteBreakdown(R: SiteInput) {
	const status = groupByHost(R.hostStatus);
	const cache = groupByHost(R.hostCache);
	const pages = groupByHost(R.pages);
	const avg = new Map((R.timingAvg || []).map((g: any) => [hostOf(g), g]));
	const ttfb = new Map((R.ttfbQ || []).map((g: any) => [hostOf(g), g]));
	const origin = new Map((R.originQ || []).map((g: any) => [hostOf(g), g]));

	return (R.byHost || [])
		.map((g: any) => {
			const host = hostOf(g);
			const a = avg.get(host);
			const t = ttfb.get(host)?.quantiles || {};
			const o = origin.get(host)?.quantiles || {};
			return {
				host,
				requests: num(g?.count),
				visits: num(g?.sum?.visits),
				bytes: num(g?.sum?.edgeResponseBytes),
				cache: R.hostCache ? splitByCache(cache.get(host) || []) : null,
				status: R.hostStatus ? statusClasses(status.get(host) || []) : null,
				timing: R.timingAvg
					? {
							ttfbAvgMs: ms(a?.avg?.edgeTimeToFirstByteMs),
							originAvgMs: ms(a?.avg?.originResponseDurationMs),
							ttfbP50Ms: ms(t.edgeTimeToFirstByteMsP50),
							ttfbP95Ms: ms(t.edgeTimeToFirstByteMsP95),
							originP50Ms: ms(o.originResponseDurationMsP50),
							originP95Ms: ms(o.originResponseDurationMsP95),
						}
					: null,
				pages: R.pages
					? (pages.get(host) || [])
							.map((p: any) => ({
								path: String(p?.dimensions?.clientRequestPath || '/'),
								views: num(p?.count),
								visits: num(p?.sum?.visits),
								bytes: num(p?.sum?.edgeResponseBytes),
							}))
							.sort((x, y) => y.views - x.views)
					: null,
			};
		})
		.sort((x, y) => y.requests - x.requests);
}

/** Where the waiting goes: paths ranked by total time to first byte, so a
 *  slow page that few people open ranks below a quick one everyone hits. */
export function slowPaths(rows: any[] | null | undefined) {
	const all = (rows || []).map((g: any) => ({
		host: hostOf(g),
		path: String(g?.dimensions?.clientRequestPath || '/'),
		requests: num(g?.count),
		totalMs: num(g?.sum?.edgeTimeToFirstByteMs),
		ttfbAvgMs: ms(g?.avg?.edgeTimeToFirstByteMs),
		originAvgMs: ms(g?.avg?.originResponseDurationMs),
	}));
	const grand = all.reduce((s, r) => s + r.totalMs, 0);
	return all.map((r) => ({ ...r, share: grand ? r.totalMs / grand : null }));
}

/** Wall time for the Worker: how long each invocation stayed open, including
 *  the wait on Harper, which CPU time leaves out. Same rule as workerSummary:
 *  quantiles cannot be added, so p50 is the busiest group's and p99 the worst. */
export function workerWall(groups: any[] | null | undefined) {
	let p50: number | null = null;
	let p99: number | null = null;
	let biggest = -1;
	for (const g of groups || []) {
		const r = num(g?.sum?.requests);
		const q = g?.quantiles || {};
		if (typeof q.wallTimeP99 === 'number') p99 = Math.max(p99 ?? 0, q.wallTimeP99);
		if (r > biggest && typeof q.wallTimeP50 === 'number') {
			biggest = r;
			p50 = q.wallTimeP50;
		}
	}
	// Reported in microseconds, like cpuTime.
	return { wallP50Ms: p50 == null ? null : p50 / 1000, wallP99Ms: p99 == null ? null : p99 / 1000 };
}
