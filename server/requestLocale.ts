// Per-request language for the hosted server.
//
// Environment-free on purpose: rate-limit.ts imports this, and rate-limit.ts is
// also part of the in-app solo backend that runs in the renderer. The Node-only
// half (AsyncLocalStorage, the Spanish catalogs) lives in hostedLocale.ts, which
// only the hosted entry point (resources.ts) imports and which installs the hook
// below. With no hook installed — solo play, unit tests — this does nothing and
// the server follows the UI's global locale exactly as before.

type Hook = (headers: any) => void;
let hook: Hook | null = null;

export function setRequestLocaleHook(fn: Hook | null): void {
	hook = fn;
}

/** Called once at the top of every HTTP request (from rateLimit). */
export function applyRequestLocale(headers: any): void {
	hook?.(headers);
}
