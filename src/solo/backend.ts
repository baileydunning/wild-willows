// The in-app solo backend. It runs the REAL game server logic
// (server/resources.ts) inside the app, against an in-memory LocalDb, so solo
// play needs no Harper server and works fully offline. Hosted play is unaffected — it
// still talks to the hosted Harper over HTTP (see src/api.ts).
//
// How the reuse works: server/resources.ts expects two Harper globals,
// `Resource` (a base class) and `databases`. We install lightweight shims on
// globalThis BEFORE importing the module (its `class … extends Resource` runs at
// import time), then dispatch HTTP-shaped calls to the exported endpoint classes.

import { t } from '../i18n';
import {
	dbWriteVersion,
	hydrateSave,
	makeLocalDatabase,
	serializeSave,
	serializeSaveDataJson,
	type LocalDatabase,
} from './localDb';

// Minimal stand-in for Harper's Resource base class. Endpoints only ever read
// `this.getId()` (the trailing URL segment, e.g. the playerId in /GameState/x).
class ResourceShim {
	private readonly __ctx: any;
	constructor(ctx?: any) {
		this.__ctx = ctx;
	}
	getId() {
		const c = this.__ctx;
		if (c == null) return undefined;
		return typeof c === 'string' ? c : c.id;
	}
}

let activeDb: LocalDatabase | null = null;
let endpointsPromise: Promise<Record<string, any>> | null = null;

// Load the server module exactly once, with globals in place first.
async function endpoints(): Promise<Record<string, any>> {
	if (!endpointsPromise) {
		const g = globalThis as any;
		g.Resource = ResourceShim;
		// `databases.wildwillows` is read fresh on every db() call in the server, so
		// pointing the getter at our swappable `activeDb` lets us change saves.
		g.databases = {
			get wildwillows() {
				return activeDb;
			},
		};
		endpointsPromise = import('../../server/resources').then((m) => m as Record<string, any>);
	}
	return endpointsPromise;
}

/** Swap in a fresh, empty world (static defs seeded). */
function freshDb(): LocalDatabase {
	activeDb = makeLocalDatabase();
	return activeDb;
}

export interface SoloResult {
	status: number;
	body: any;
}

// Single-writer queue. The LocalDb has no transactions, so two requests that
// interleave at `await` points could each read state before the other's writes
// land — e.g. two near-simultaneous recalcs both deciding the same animal just
// "returned", spamming the feed and doing redundant work. Serializing requests
// gives each one a consistent view (one committed write at a time), which is
// exactly what a single-player local backend wants.
let queue: Promise<any> = Promise.resolve();

/**
 * Dispatch an HTTP-shaped request to the in-app server logic, serialized so
 * requests never interleave. `path` is like '/GameState/foo' or
 * '/CollectResource/'; `method` is GET/POST.
 */
export function soloRequest(path: string, method: string, body?: any): Promise<SoloResult> {
	const run = () => dispatch(path, method, body);
	const result = queue.then(run, run);
	// Keep the chain alive even if a request rejects (dispatch never throws, but
	// be defensive).
	queue = result.then(
		() => undefined,
		() => undefined,
	);
	return result;
}

async function dispatch(path: string, method: string, body?: any): Promise<SoloResult> {
	const mod = await endpoints();
	// Ensure a world exists so static reads (e.g. GameData on the title screen)
	// work offline before any save is started. New/load reset this explicitly.
	if (!activeDb) freshDb();
	const clean = path.split('?')[0].replace(/^\/+|\/+$/g, '');
	const [name, ...rest] = clean.split('/');
	const Cls = mod[name];
	if (typeof Cls !== 'function') {
		return { status: 404, body: { title: `No solo endpoint for ${name}` } };
	}
	const id = rest.length ? decodeURIComponent(rest.join('/')) : undefined;
	try {
		const inst = new Cls(id);
		const out = method.toUpperCase() === 'GET' ? await inst.get() : await inst.post(body ?? {});
		return { status: 200, body: out };
	} catch (e: any) {
		// Mirror the server's GameError → HTTP status mapping.
		const status = e?.statusCode || 400;
		return { status, body: { title: e?.message || t('app.error.generic') } };
	}
}

/** Start a brand-new solo save in a fresh world. Returns the create payload. */
export async function newSoloGame(
	name: string,
	appearance: any,
	creationMs = 0,
	onboarding: 'guided' | 'quick' = 'guided',
): Promise<any> {
	freshDb();
	// Solo has no passcode; createPlayer still requires one server-side, so we
	// pass a fixed local token that is never shown or verified.
	const res = await soloRequest('/CreatePlayer/', 'POST', {
		name,
		passcode: SOLO_PASSCODE,
		appearance,
		creationMs,
		onboarding,
	});
	if (res.status !== 200)
		throw Object.assign(new Error(res.body?.title || t('app.error.generic')), { status: res.status });
	return res.body;
}

/** Load an existing solo save's records into a fresh world and return its snapshot. */
export async function loadSoloGame(playerId: string, saveData: Record<string, any[]>): Promise<any> {
	freshDb();
	hydrateSave(activeDb!, saveData);
	const res = await soloRequest(`/GameState/${encodeURIComponent(playerId)}`, 'GET');
	if (res.status !== 200)
		throw Object.assign(new Error(res.body?.title || t('app.error.loadSave')), { status: res.status });
	return res.body;
}

/** Snapshot the active world's dynamic tables for writing to disk. */
export function serializeActiveSave(): Record<string, any[]> | null {
	return activeDb ? serializeSave(activeDb) : null;
}

/** The active world's dynamic tables as save-file JSON, reusing the per-table
 *  caches so an autosave only re-stringifies what the last action touched. */
export function serializeActiveSaveJson(): string | null {
	return activeDb ? serializeSaveDataJson(activeDb) : null;
}

/** One row out of the active world, without dumping every table. */
export function activeSaveRow(table: string, id: string): any | null {
	return activeDb?.[table]?.peek(id) ?? null;
}

/** Write counter across all dynamic tables — lets the autosave skip a write
 *  when no game state has changed since the last one. */
export const activeSaveVersion = (): number => dbWriteVersion();

export function hasActiveSolo(): boolean {
	return activeDb != null;
}

export function endSolo(): void {
	activeDb = null;
}

// Fixed, never-shown passcode used so the shared server logic (which requires
// one) is satisfied for local solo saves. Solo never verifies it.
const SOLO_PASSCODE = 'local-solo-save';
