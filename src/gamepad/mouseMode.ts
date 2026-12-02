// Mouse mode: pressing either stick in (L3 or R3) turns the controller into a
// mouse. Either stick moves a drawn pointer, the d-pad scrolls what is under
// it, A clicks and B still backs out. Pressing a stick in again goes back to
// walking (and to the focus ring in menus). For anything that is easier to point at than to
// reach with the ring: claiming a reward on the goal board, a small button in a
// busy panel, an animal wandering past.

import { useSyncExternalStore } from 'react';

let on = false;
const listeners = new Set<() => void>();

export function mouseModeOn(): boolean {
	return on;
}
export function setMouseMode(next: boolean) {
	if (next === on) return;
	on = next;
	if (typeof document !== 'undefined') document.body.classList.toggle('pad-mouse-mode', on);
	listeners.forEach((fn) => fn());
}
function subscribe(fn: () => void) {
	listeners.add(fn);
	return () => listeners.delete(fn);
}
export function useMouseMode(): boolean {
	return useSyncExternalStore(subscribe, mouseModeOn, mouseModeOn);
}
