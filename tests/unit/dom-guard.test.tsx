import { describe, it, expect, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';

// A browser translator (or an extension) rewriting the text React rendered must
// not take the interface down. This is the "Failed to execute 'removeChild'"
// crash a playtester hit opening Crafting in Chrome: React went to remove a
// count it had drawn, the translator had already swapped it for its own
// <font> nodes, and the browser threw. See src/domGuard.ts.

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const reports: string[] = [];
vi.mock('../../src/clientErrors', () => ({
	reportClientError: (_err: unknown, where: string) => reports.push(where),
}));

/** What Chrome's translator does to a page: every text node becomes
 *  <font><font>text</font></font>, and React is not told. */
function translate(root: HTMLElement) {
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	const texts: Text[] = [];
	while (walker.nextNode()) texts.push(walker.currentNode as Text);
	for (const t of texts) {
		if (!t.data.trim()) continue;
		const outer = document.createElement('font');
		const inner = document.createElement('font');
		inner.textContent = t.data;
		outer.appendChild(inner);
		t.parentNode!.replaceChild(outer, t);
	}
}

// The shape of a crafting card's material count: a number, and a chest count
// that comes and goes beside it.
let setChest: (n: number) => void = () => {};
function Count() {
	const [chest, set] = useState(3);
	setChest = set;
	return (
		<em>
			{5}
			{chest > 0 && <> + {chest}</>}
		</em>
	);
}

describe('the DOM guard', () => {
	it('keeps rendering after a translator rewrote the text, and reports it once', async () => {
		const { installDomGuard } = await import('../../src/domGuard');
		installDomGuard();
		const host = document.createElement('div');
		document.body.appendChild(host);
		const root = createRoot(host);
		act(() => root.render(<Count />));
		translate(host);

		// Without the guard each of these throws NotFoundError.
		expect(() => act(() => setChest(0))).not.toThrow();
		expect(() => act(() => setChest(4))).not.toThrow();
		expect(() => act(() => setChest(0))).not.toThrow();
		expect(reports).toEqual(['dom-guard']);

		act(() => root.unmount());
		host.remove();
	});

	it('leaves ordinary removals and insertions alone', () => {
		const parent = document.createElement('div');
		const a = parent.appendChild(document.createElement('span'));
		const b = document.createElement('b');
		parent.insertBefore(b, a);
		expect([...parent.childNodes]).toEqual([b, a]);
		parent.removeChild(a);
		expect([...parent.childNodes]).toEqual([b]);
	});
});
