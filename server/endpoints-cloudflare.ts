// Wild Willows — server: endpoints-cloudflare
//
// GET /CloudflareStats/ — what Cloudflare saw, as opposed to what reached Harper.
//
// Every other number on the dashboard is counted by Harper, which means it only
// ever sees the requests the edge let through. The architecture rests on that
// gap being large (see ARCHITECTURE.md §5: the cache rule on /GameData* is what
// keeps the origin rate limit honest), and until now nothing measured it. This
// reads Cloudflare's GraphQL Analytics API so the dashboard can show both sides.
//
// CREDENTIALS. One read-only token, CLOUDFLARE_ANALYTICS_TOKEN, scoped to
// Zone → Analytics → Read and Account → Account Analytics → Read. It is NOT the
// purge token (scripts/purge-cache.mjs), which can change the cache and has no
// business sitting on a server. It arrives as process.env through Harper's
// loadEnv plugin (config.yaml), from a .env that deploy.sh writes into the staged
// component — and never into the repo. Without it the endpoint answers
// `configured: false` and the panel says what is missing instead of erroring.
//
// The account and zone ids are not secrets (they are in every dashboard URL, and
// wrangler.jsonc already commits the account id), so they live here with an env
// override.
//
// COST. Twelve GraphQL requests (see GROUPS), sent in parallel and cached
// in-process for five minutes per window. Cloudflare allows 300 GraphQL queries
// per five minutes per user, so even every Harper thread on every node missing
// the cache at once stays well inside it. A group that fails is retried node by
// node, and whatever still fails is reported with Cloudflare's own error text
// next to the card it would have filled; everything else still renders.
//
// SAMPLED. These datasets use adaptive sampling. Cloudflare says not to treat
// them as billing figures, so the panel presents them as trends, not counts.

import { DashboardEndpoint } from './endpoints-game';
import { queryOne } from './endpoints-metrics';
import {
	SERVED_AT_EDGE,
	hourlySeries,
	num,
	siteBreakdown,
	slowPaths,
	splitByCache,
	statusClasses,
	tally,
	total,
	workerSummary,
	workerWall,
} from './cloudflare-stats';

const GRAPHQL_URL = 'https://api.cloudflare.com/client/v4/graphql';
const DEFAULT_ACCOUNT_ID = 'cabc4f5dbdd465a7fd1ad27e499fa1ef'; // same id as wrangler.jsonc
const DEFAULT_ZONE_ID = '27d58e2079bd8109d14fc7c53429b4e7'; // wildwillows.app, from the zone Overview page
const WORKER_SCRIPT = 'wildwillows-play'; // wrangler.jsonc "name"
const APEX_HOST = 'wildwillows.app'; // the proxied CNAME in front of Harper
const CACHE_MS = 5 * 60_000;
const ERROR_CACHE_MS = 60_000;
const TIMEOUT_MS = 8_000;

type Block<T> = { ok: true; data: T } | { ok: false; error: string };

/* Read through globalThis rather than the bare `process` global: the server is
 * type-checked without Node's type definitions (there is no @types/node in
 * this repo), the same way it reaches Harper's own globals in endpoints-admin. */
function env(name: string): string {
	const v = (globalThis as any).process?.env?.[name];
	return typeof v === 'string' ? v.trim() : '';
}

function config() {
	return {
		token: env('CLOUDFLARE_ANALYTICS_TOKEN'),
		accountId: env('CLOUDFLARE_ACCOUNT_ID') || DEFAULT_ACCOUNT_ID,
		zoneId: env('CLOUDFLARE_ZONE_ID') || DEFAULT_ZONE_ID,
	};
}

async function gql(token: string, query: string, variables: Record<string, unknown>): Promise<Block<any>> {
	try {
		const res = await fetch(GRAPHQL_URL, {
			method: 'POST',
			headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
			body: JSON.stringify({ query, variables }),
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		const body: any = await res.json().catch(() => null);
		// Cloudflare answers a bad token or a refused dataset with a 200 and an
		// `errors` array, so the status alone proves nothing. Read the body.
		const errs = Array.isArray(body?.errors) ? body.errors : [];
		if (!res.ok || errs.length || !body?.data) {
			const msg = errs
				.map((e: any) => e?.message)
				.filter(Boolean)
				.join('; ');
			return { ok: false, error: msg || `HTTP ${res.status}` };
		}
		return { ok: true, data: body.data };
	} catch (e: any) {
		return {
			ok: false,
			error: e?.name === 'TimeoutError' ? 'Cloudflare did not answer in time' : String(e?.message || e),
		};
	}
}

/* THE QUERIES, AS NAMED NODES IN GROUPS.
 *
 * Each group is one GraphQL request. Groups exist because the plan decides which
 * fields a zone may read, and a single refused field fails the WHOLE request it
 * is in: `clientRefererHost`, for one, is documented as paid-only. So the fields
 * that are certain on Free share a group, the doubtful ones are kept apart, and
 * when a group fails anyway it is retried node by node (see runGroup), so one
 * refused field costs one card rather than six.
 *
 * Variables are declared per request from what its nodes actually use, because
 * GraphQL rejects a request that declares a variable it never reads. */
type Node = { key: string; scope: 'zone' | 'account'; body: string };

const RANGE = 'datetime_geq: $since, datetime_lt: $until';
const PAGE_FILTER = ', edgeResponseContentTypeName: "html", edgeResponseStatus_lt: 400, requestSource: "eyeball"';
const H = 'httpRequestsAdaptiveGroups';
const top = (key: string, limit: number, dims: string, extra = '', sum = '') => ({
	key,
	scope: 'zone' as const,
	body: `${key}: ${H}(limit: ${limit}, orderBy: [count_DESC], filter: { ${RANGE}${extra} }) { count ${sum} dimensions { ${dims} } }`,
});

const GROUPS: Record<string, Node[]> = {
	core: [
		{
			key: 'total',
			scope: 'zone',
			body: `total: ${H}(limit: 1, filter: { ${RANGE} }) { count sum { edgeResponseBytes visits } }`,
		},
		top('byCache', 20, 'cacheStatus', '', 'sum { edgeResponseBytes }'),
		top('apexCache', 20, 'cacheStatus', ', clientRequestHTTPHost: $apex'),
		top('gameData', 20, 'cacheStatus', ', clientRequestHTTPHost: $apex, clientRequestPath_like: "/GameData%"'),
		top('byStatus', 40, 'edgeResponseStatus'),
		top('byHost', 10, 'clientRequestHTTPHost', '', 'sum { edgeResponseBytes visits }'),
	],
	// Over time, split by cache status so the chart can stack edge against origin.
	series: [
		{
			key: 'series',
			scope: 'zone',
			body: `series: ${H}(limit: 5000, orderBy: [datetimeHour_ASC], filter: { ${RANGE} }) { count sum { visits edgeResponseBytes } dimensions { datetimeHour cacheStatus } }`,
		},
	],
	geo: [
		top('countries', 250, 'clientCountryName', '', 'sum { visits edgeResponseBytes }'),
		top('colos', 25, 'coloCode'),
		top('asns', 15, 'clientASNDescription clientAsn'),
	],
	audience: [
		top('devices', 10, 'clientDeviceType', '', 'sum { visits }'),
		top('browsers', 12, 'userAgentBrowser', '', 'sum { visits }'),
		top('os', 12, 'userAgentOS', '', 'sum { visits }'),
		top('protocols', 8, 'clientRequestHTTPProtocol'),
		top('tls', 8, 'clientSSLProtocol'),
	],
	content: [
		top('paths', 25, 'clientRequestHTTPHost clientRequestPath', '', 'sum { edgeResponseBytes }'),
		top('contentTypes', 12, 'edgeResponseContentTypeName', '', 'sum { edgeResponseBytes }'),
		top('methods', 8, 'clientRequestHTTPMethodName'),
	],
	referers: [top('referers', 15, 'clientRefererHost', ', clientRefererHost_neq: ""', 'sum { visits }')],
	// The daily rollup carries the two figures the adaptive set does not: unique
	// visitor addresses and Cloudflare's own threat count.
	daily: [
		{
			key: 'daily',
			scope: 'zone',
			body: `daily: httpRequests1dGroups(limit: 10, orderBy: [date_ASC], filter: { date_geq: $sinceDate, date_leq: $untilDate }) { dimensions { date } uniq { uniques } sum { requests pageViews threats cachedRequests bytes } }`,
		},
	],
	firewall: [
		{
			key: 'fwActions',
			scope: 'zone',
			body: `fwActions: firewallEventsAdaptiveGroups(limit: 20, orderBy: [count_DESC], filter: { ${RANGE} }) { count dimensions { action source } }`,
		},
		{
			key: 'fwCountries',
			scope: 'zone',
			body: `fwCountries: firewallEventsAdaptiveGroups(limit: 10, orderBy: [count_DESC], filter: { ${RANGE} }) { count dimensions { clientCountryName } }`,
		},
		{
			key: 'fwPaths',
			scope: 'zone',
			body: `fwPaths: firewallEventsAdaptiveGroups(limit: 10, orderBy: [count_DESC], filter: { ${RANGE} }) { count dimensions { clientRequestPath } }`,
		},
	],
	// Per hostname: wildwillows.app and play.wildwillows.app are different
	// things on one zone, so status and cache are split by host as well.
	sites: [
		top('hostStatus', 80, 'clientRequestHTTPHost edgeResponseStatus'),
		top('hostCache', 60, 'clientRequestHTTPHost cacheStatus'),
	],
	// Pages people opened: HTML that came back fine, to a real visitor rather than
	// a Cloudflare-internal request. Bots are NOT filtered out: telling them apart
	// needs Bot Management, which this zone does not have.
	pages: [top('pages', 80, 'clientRequestHTTPHost clientRequestPath', PAGE_FILTER, 'sum { visits edgeResponseBytes }')],
	// Timing Insights. Cloudflare offers these fields on Pro plans and up; on a
	// Free zone every node here comes back refused and the panel says so. Each
	// node also runs alone on failure (runGroup), so one unknown field cannot
	// take the others with it.
	timing: [
		{
			key: 'timingAvg',
			scope: 'zone',
			body: `timingAvg: ${H}(limit: 10, orderBy: [count_DESC], filter: { ${RANGE}, requestSource: "eyeball" }) { count avg { edgeTimeToFirstByteMs originResponseDurationMs } dimensions { clientRequestHTTPHost } }`,
		},
		{
			key: 'ttfbQ',
			scope: 'zone',
			body: `ttfbQ: ${H}(limit: 10, orderBy: [count_DESC], filter: { ${RANGE}, requestSource: "eyeball" }) { count quantiles { edgeTimeToFirstByteMsP50 edgeTimeToFirstByteMsP95 } dimensions { clientRequestHTTPHost } }`,
		},
		{
			key: 'originQ',
			scope: 'zone',
			body: `originQ: ${H}(limit: 10, orderBy: [count_DESC], filter: { ${RANGE}, requestSource: "eyeball" }) { count quantiles { originResponseDurationMsP50 originResponseDurationMsP95 } dimensions { clientRequestHTTPHost } }`,
		},
		{
			key: 'slowPaths',
			scope: 'zone',
			body: `slowPaths: ${H}(limit: 20, orderBy: [sum_edgeTimeToFirstByteMs_DESC], filter: { ${RANGE}, requestSource: "eyeball" }) { count sum { edgeTimeToFirstByteMs } avg { edgeTimeToFirstByteMs originResponseDurationMs } dimensions { clientRequestHTTPHost clientRequestPath } }`,
		},
	],
	worker: [
		{
			key: 'workerWall',
			scope: 'account',
			body: `workerWall: workersInvocationsAdaptive(limit: 20, filter: { scriptName: $script, ${RANGE} }) { sum { requests } quantiles { wallTimeP50 wallTimeP99 } dimensions { status } }`,
		},
		{
			key: 'invocations',
			scope: 'account',
			body: `invocations: workersInvocationsAdaptive(limit: 20, filter: { scriptName: $script, ${RANGE} }) { sum { requests errors subrequests } quantiles { cpuTimeP50 cpuTimeP99 } dimensions { status } }`,
		},
	],
};

const VAR_TYPES: Record<string, string> = {
	zone: 'string!',
	account: 'string!',
	since: 'Time!',
	until: 'Time!',
	apex: 'string!',
	script: 'string!',
	sinceDate: 'Date!',
	untilDate: 'Date!',
};

function buildQuery(nodes: Node[]): string {
	const zone = nodes.filter((n) => n.scope === 'zone').map((n) => n.body);
	const acct = nodes.filter((n) => n.scope === 'account').map((n) => n.body);
	let inner = '';
	if (zone.length) inner += `zones(filter: { zoneTag: $zone }) { ${zone.join('\n')} }`;
	if (acct.length) inner += `accounts(filter: { accountTag: $account }) { ${acct.join('\n')} }`;
	const used = new Set([...inner.matchAll(/\$([A-Za-z]+)/g)].map((m) => m[1]));
	const decl = [...used].map((v) => `$${v}: ${VAR_TYPES[v]}`).join(', ');
	return `query (${decl}) { viewer { ${inner} } }`;
}

/** Run one group; on failure, retry its nodes one at a time so a single refused
 *  field does not take its neighbours down with it. Returns rows by node key and
 *  an error string per node that still failed. */
async function runGroup(token: string, nodes: Node[], vars: Record<string, string>) {
	const rows: Record<string, any[]> = {};
	const errors: Record<string, string> = {};
	const pick = (data: any, n: Node) => {
		const holder = n.scope === 'zone' ? data?.viewer?.zones?.[0] : data?.viewer?.accounts?.[0];
		rows[n.key] = Array.isArray(holder?.[n.key]) ? holder[n.key] : [];
	};
	const whole = await gql(token, buildQuery(nodes), vars);
	if (whole.ok) {
		for (const n of nodes) pick(whole.data, n);
		return { rows, errors };
	}
	if (nodes.length === 1) {
		errors[nodes[0].key] = whole.error;
		return { rows, errors };
	}
	const singles = await Promise.all(nodes.map((n) => gql(token, buildQuery([n]), vars)));
	singles.forEach((r, i) => {
		if (r.ok) pick(r.data, nodes[i]);
		else errors[nodes[i].key] = r.error;
	});
	return { rows, errors };
}

const memo = new Map<number, { at: number; ttl: number; body: any }>();

export class CloudflareStats extends DashboardEndpoint {
	async get(target?: any) {
		const hours = Math.min(Math.max(parseInt(queryOne(target, 'hours'), 10) || 24, 1), 168);
		const fresh = queryOne(target, 'fresh') === '1';
		const hit = memo.get(hours);
		if (hit && !fresh && Date.now() - hit.at < hit.ttl) return { ...hit.body, cached: true };

		const { token, accountId, zoneId } = config();
		const missing = [
			!token && 'CLOUDFLARE_ANALYTICS_TOKEN',
			!zoneId && 'CLOUDFLARE_ZONE_ID',
			!accountId && 'CLOUDFLARE_ACCOUNT_ID',
		].filter(Boolean);
		if (missing.length) return { configured: false, missing };

		const until = new Date();
		const since = new Date(until.getTime() - hours * 3_600_000);
		const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');
		const vars = {
			zone: zoneId,
			account: accountId,
			apex: APEX_HOST,
			script: WORKER_SCRIPT,
			since: iso(since),
			until: iso(until),
			sinceDate: iso(since).slice(0, 10),
			untilDate: iso(until).slice(0, 10),
		};

		const names = Object.keys(GROUPS);
		const results = await Promise.all(names.map((g) => runGroup(token, GROUPS[g], vars)));
		const R: Record<string, any[]> = {};
		const errors: Record<string, string> = {};
		for (const r of results) {
			Object.assign(R, r.rows);
			Object.assign(errors, r.errors);
		}
		const has = (k: string) => !(k in errors);
		const err = (...keys: string[]) => keys.map((k) => errors[k]).find(Boolean) || null;

		const t = R.total?.[0] || {};
		const hosts: Record<string, { requests: number; bytes: number; visits: number }> = {};
		for (const g of R.byHost || [])
			hosts[String(g?.dimensions?.clientRequestHTTPHost || 'unknown')] = {
				requests: num(g?.count),
				bytes: num(g?.sum?.edgeResponseBytes),
				visits: num(g?.sum?.visits),
			};

		const edge = has('total')
			? {
					requests: num(t.count),
					bytes: num(t.sum?.edgeResponseBytes),
					visits: num(t.sum?.visits),
					cache: has('byCache') ? splitByCache(R.byCache) : null,
					cachedBytes: (R.byCache || []).reduce(
						(s: number, g: any) =>
							s + (SERVED_AT_EDGE.has(String(g?.dimensions?.cacheStatus)) ? num(g?.sum?.edgeResponseBytes) : 0),
						0,
					),
					apex: has('apexCache') ? splitByCache(R.apexCache) : null,
					gameData: has('gameData') ? splitByCache(R.gameData) : null,
					status: has('byStatus') ? statusClasses(R.byStatus) : null,
					hosts,
					error: null,
				}
			: { error: err('total') };

		const geo = {
			countries: has('countries')
				? (R.countries || []).map((g: any) => ({
						code: String(g?.dimensions?.clientCountryName || 'XX'),
						requests: num(g?.count),
						visits: num(g?.sum?.visits),
						bytes: num(g?.sum?.edgeResponseBytes),
					}))
				: null,
			colos: has('colos') ? tally(R.colos, 'coloCode') : null,
			networks: has('asns')
				? (R.asns || []).map((g: any) => ({
						name: String(g?.dimensions?.clientASNDescription || 'unknown'),
						asn: num(Number(g?.dimensions?.clientAsn)),
						requests: num(g?.count),
					}))
				: null,
			error: err('countries', 'colos', 'asns'),
		};

		const withVisits = (rows: any[], dim: string) =>
			(rows || []).map((g: any) => ({
				name: String(g?.dimensions?.[dim] || 'unknown'),
				requests: num(g?.count),
				visits: num(g?.sum?.visits),
			}));
		const audience = {
			devices: has('devices') ? withVisits(R.devices, 'clientDeviceType') : null,
			browsers: has('browsers') ? withVisits(R.browsers, 'userAgentBrowser') : null,
			os: has('os') ? withVisits(R.os, 'userAgentOS') : null,
			protocols: has('protocols') ? tally(R.protocols, 'clientRequestHTTPProtocol') : null,
			tls: has('tls') ? tally(R.tls, 'clientSSLProtocol') : null,
			referers: has('referers') ? withVisits(R.referers, 'clientRefererHost') : null,
			errors: {
				devices: errors.devices || null,
				browsers: errors.browsers || null,
				os: errors.os || null,
				protocols: errors.protocols || null,
				tls: errors.tls || null,
				referers: errors.referers || null,
			},
		};

		const content = {
			paths: has('paths')
				? (R.paths || []).map((g: any) => ({
						host: String(g?.dimensions?.clientRequestHTTPHost || ''),
						path: String(g?.dimensions?.clientRequestPath || ''),
						requests: num(g?.count),
						bytes: num(g?.sum?.edgeResponseBytes),
					}))
				: null,
			contentTypes: has('contentTypes')
				? (R.contentTypes || []).map((g: any) => ({
						name: String(g?.dimensions?.edgeResponseContentTypeName || 'unknown'),
						requests: num(g?.count),
						bytes: num(g?.sum?.edgeResponseBytes),
					}))
				: null,
			methods: has('methods') ? tally(R.methods, 'clientRequestHTTPMethodName') : null,
			errors: {
				paths: errors.paths || null,
				contentTypes: errors.contentTypes || null,
				methods: errors.methods || null,
			},
		};

		const series = has('series') ? hourlySeries(R.series) : { error: err('series') };

		const daily = has('daily')
			? (R.daily || []).map((g: any) => ({
					date: String(g?.dimensions?.date || ''),
					uniques: num(g?.uniq?.uniques),
					requests: num(g?.sum?.requests),
					pageViews: num(g?.sum?.pageViews),
					threats: num(g?.sum?.threats),
					cachedRequests: num(g?.sum?.cachedRequests),
					bytes: num(g?.sum?.bytes),
				}))
			: null;

		const fwRows = R.fwActions || [];
		const firewall = has('fwActions')
			? {
					events: total(fwRows),
					byAction: tally(fwRows, 'action'),
					bySource: tally(fwRows, 'source'),
					byCountry: has('fwCountries') ? tally(R.fwCountries, 'clientCountryName') : null,
					byPath: has('fwPaths') ? tally(R.fwPaths, 'clientRequestPath') : null,
					error: null,
				}
			: { error: err('fwActions') };

		const worker = has('invocations')
			? {
					script: WORKER_SCRIPT,
					...workerSummary(R.invocations || []),
					...(has('workerWall') ? workerWall(R.workerWall) : { wallP50Ms: null, wallP99Ms: null }),
					wallError: errors.workerWall || null,
					error: null,
				}
			: { script: WORKER_SCRIPT, error: err('invocations') };

		const sites = has('byHost')
			? siteBreakdown({
					byHost: R.byHost,
					hostStatus: has('hostStatus') ? R.hostStatus : null,
					hostCache: has('hostCache') ? R.hostCache : null,
					pages: has('pages') ? R.pages : null,
					timingAvg: has('timingAvg') ? R.timingAvg : null,
					ttfbQ: has('ttfbQ') ? R.ttfbQ : null,
					originQ: has('originQ') ? R.originQ : null,
				})
			: null;
		const performance = {
			slowPaths: has('slowPaths') ? slowPaths(R.slowPaths) : null,
			// Timing Insights is all or nothing per plan, so one error stands for it.
			error: err('timingAvg', 'ttfbQ', 'originQ', 'slowPaths'),
		};

		const body = {
			configured: true,
			windowHours: hours,
			since: vars.since,
			until: vars.until,
			generatedAt: until.toISOString(),
			sampled: true,
			edge,
			series,
			daily,
			dailyError: errors.daily || null,
			geo,
			audience,
			content,
			firewall,
			worker,
			sites,
			sitesError: err('byHost', 'hostStatus', 'hostCache'),
			pagesError: errors.pages || null,
			performance,
			errors,
		};
		const anyFailed = Object.keys(errors).length > 0;
		memo.set(hours, { at: Date.now(), ttl: anyFailed ? ERROR_CACHE_MS : CACHE_MS, body });
		return { ...body, cached: false };
	}
}
