// Keep the interface alive when something outside the game rewrites its text.
//
// Chrome's built-in translator (and some extensions: Grammarly, dark-mode and
// dictionary add-ons) replace the text nodes React rendered with nodes of their
// own, typically <font><font>text</font></font>. React still holds the
// originals, so the next time it updates that spot it asks the parent to remove
// or insert next to a node that is no longer its child, the browser throws
// "Failed to execute 'removeChild' on 'Node'", and the whole interface falls to
// the error screen.
//
// This is the crash a playtester hit opening Crafting in Chrome. It is the
// most-reported interface crash on /dashboard (Problems): reported from inside
// an em, a span and a button, which are the menu's mixed text-and-number spots
// (the basket/chest counts on every recipe card).
//
// Two halves:
//   - index.html marks the page translate="no", so the translator leaves it
//     alone (the game carries its own languages, under Settings).
//   - installDomGuard() is the backstop for what translate="no" cannot stop:
//     an extension, or a player who translates anyway. A removal or insertion
//     against a node that has already been moved is skipped instead of thrown.
//     React keeps rendering, the stray translated text is left where it is, and
//     the next full redraw of that panel puts it right.
//
// The skip is reported once per page load, so the dashboard still shows how
// often it happens without counting every update.

import { reportClientError } from './clientErrors';

let installed = false;
let reported = false;

function noteOnce(kind: string) {
	if (reported) return;
	reported = true;
	reportClientError(new Error(`Skipped ${kind} of a node moved by something outside the game`), 'dom-guard');
}

export function installDomGuard(): void {
	if (installed || typeof Node === 'undefined') return;
	installed = true;

	const removeChild = Node.prototype.removeChild;
	Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
		if (child.parentNode !== this) {
			noteOnce('removal');
			return child;
		}
		return removeChild.call(this, child) as T;
	};

	const insertBefore = Node.prototype.insertBefore;
	Node.prototype.insertBefore = function <T extends Node>(this: Node, node: T, ref: Node | null): T {
		if (ref && ref.parentNode !== this) {
			noteOnce('insertion');
			return insertBefore.call(this, node, null) as T;
		}
		return insertBefore.call(this, node, ref) as T;
	};
}
