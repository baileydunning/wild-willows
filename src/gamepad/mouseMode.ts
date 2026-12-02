// Mouse mode: R3 (pressing the right stick in) turns the controller into a
// mouse. The left stick moves a drawn pointer, the right stick scrolls what is
// under it, A clicks and B still backs out. R3 again goes back to walking (and
// to the focus ring in menus). For anything that is easier to point at than to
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
