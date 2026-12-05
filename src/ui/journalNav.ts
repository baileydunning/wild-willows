/**
 * Session-scoped, browser-style history for the field journal. Every stop you
 * visit — a biome's entry list, its food web, the all-animals overview, or an
 * individual animal card — is recorded, and back/forward walk the trail in
 * order (playtest request: flip between entries AND the list/food-web views).
 * Module-scoped so it survives the panel closing and reopening, like the
 * crafting menu's memory.
 */

/**
 * A stop on the trail. `view` and `animal` are the Animals section (a biome's
 * list, food web or roles, and one animal's card). `section` is any other
 * section of the journal (src/ui/journalSections.ts), with the entry open in it
 * if there is one, so Back can step from an open station or specimen to the
 * section's list and on to wherever you were before.
 */
export type JournalLoc =
	| { kind: 'view'; tab: string; view: 'list' | 'web' | 'roles' }
	| { kind: 'animal'; id: string }
	| { kind: 'section'; section: string; item?: string };

const same = (a: JournalLoc | undefined, b: JournalLoc): boolean => {
	if (!a || a.kind !== b.kind) return false;
	if (a.kind === 'animal' && b.kind === 'animal') return a.id === b.id;
	if (a.kind === 'view' && b.kind === 'view') return a.tab === b.tab && a.view === b.view;
	if (a.kind === 'section' && b.kind === 'section') return a.section === b.section && a.item === b.item;
	return false;
};

const hist: JournalLoc[] = [];
let idx = -1;
const listeners = new Set<() => void>();
const notify = () => {
	for (const l of listeners) l();
};

export const journalNav = {
	current(): JournalLoc | undefined {
		return hist[idx];
	},
	/**
	 * Record a visit. Re-visiting the current stop is a no-op — that's what
	 * keeps back/forward from re-recording the stops they navigate to.
	 */
	visit(loc: JournalLoc) {
		if (same(hist[idx], loc)) return;
		hist.splice(idx + 1); // a fresh visit clears the forward tail
		hist.push(loc);
		idx = hist.length - 1;
		notify();
	},
	/**
	 * Jump straight to a biome's entry list — what a field journal stand does when
	 * you read it, so the journal always opens on the biome you're standing in.
	 *
	 * Recorded as an ordinary visit so Back still returns to wherever you were,
	 * and it notifies, so a journal panel that's ALREADY open retargets instead of
	 * quietly staying on its old tab.
	 */
	openAt(tab: string) {
		// Keep whichever view you were last reading (list or food web): the last
		// Animals stop on the trail, which need not be the current one.
		let view: 'list' | 'web' | 'roles' = 'list';
		for (let i = idx; i >= 0; i--) {
			const h = hist[i];
			if (h.kind === 'view') {
				view = h.view;
				break;
			}
			if (h.kind === 'animal') break;
		}
		this.visit({ kind: 'view', tab, view });
	},
	/** Open another section of the journal, optionally on one of its entries. */
	openSection(section: string, item?: string) {
		this.visit(item ? { kind: 'section', section, item } : { kind: 'section', section });
	},
	/**
	 * Which section the journal should show when it opens: the section of the
	 * current stop, so closing the journal on the Notebook and opening it again
	 * finds the Notebook. Everything else (an animal card, a biome list, nothing
	 * yet) is Animals.
	 */
	currentSection(): string {
		const cur = hist[idx];
		return cur?.kind === 'section' ? cur.section : 'animals';
	},
	canBack(): boolean {
		return idx > 0;
	},
	canForward(): boolean {
		return idx < hist.length - 1;
	},
	back(): JournalLoc | undefined {
		if (!this.canBack()) return undefined;
		const loc = hist[--idx];
		notify();
		return loc;
	},
	forward(): JournalLoc | undefined {
		if (!this.canForward()) return undefined;
		const loc = hist[++idx];
		notify();
		return loc;
	},
	/** The journal panel listens so back/forward can retarget its tab/view. */
	subscribe(fn: () => void): () => void {
		listeners.add(fn);
		return () => {
			listeners.delete(fn);
		};
	},
};
