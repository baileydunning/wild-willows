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
