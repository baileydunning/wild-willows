import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { getCompanion, getDogName, setCompanion, setDogName } from '../../src/dogNames';

// A dog's own menu (src/ui/DogMenu.tsx), opened from its page in the journal:
// its name can be changed, its power is shown, and it comes along or goes off
// exploring.
// Both the name and who is along stay on this device.

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('phaser', () => ({
	default: { Display: { Color: { HexStringToColor: (h: string) => ({ color: parseInt(h.slice(1), 16) }) } } },
}));
const emitted: string[] = [];
vi.mock('../../src/game/bridge', () => ({ bridge: { emit: (ev: string) => emitted.push(ev), shared: {} } }));

const game: any = {
	state: {
		player: {
			id: 'p1',
			dogs: {
				forest: { breed: 'australian-shepherd', adoptedAt: 1 },
				desert: { breed: 'dalmatian', adoptedAt: 2 },
			},
		},
	},
	dogMenuBiome: 'forest',
	setPanel: vi.fn(),
	notify: vi.fn(),
};
vi.mock('../../src/state', () => ({ useGame: () => game }));

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
	localStorage.clear();
	setCompanion('p1', null);
	setDogName('p1', 'forest', '');
	setDogName('p1', 'desert', '');
	emitted.length = 0;
	game.setPanel.mockClear();
	game.notify.mockClear();
	host = document.createElement('div');
	document.body.appendChild(host);
	root = createRoot(host);
});
afterEach(() => {
	act(() => root.unmount());
	host.remove();
});

const byText = (text: string) =>
	Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.includes(text))!;
const click = (b: HTMLElement) => act(() => b.click());
async function render() {
	const { DogMenuPanel } = await import('../../src/ui/DogMenu');
	act(() => root.render(<DogMenuPanel />));
}

describe("a dog's menu", () => {
	it('shows the breed, where it lives and its power, under its breed name until named', async () => {
		await render();
		expect(host.querySelector('h2')?.textContent).toContain('Australian Shepherd');
		expect(host.textContent).toContain('Roams the preserve');
		expect(host.textContent).toContain('Round-Up');
	});

	it('renames the dog on this device', async () => {
		await render();
		const input = host.querySelector('input')!;
		act(() => {
			input.value = 'Scout';
			(input as any)._valueTracker?.setValue('');
			input.dispatchEvent(new Event('input', { bubbles: true }));
		});
		click(byText('Save'));
		expect(getDogName('p1', 'forest')).toBe('Scout');
		expect(emitted).toContain('dogs-changed');
	});

	it('brings the dog along, and lets it roam again', async () => {
		await render();
		click(byText('Come along'));
		expect(getCompanion('p1')).toBe('forest');
		expect(emitted).toContain('dog-companion-changed');
		expect(game.setPanel).toHaveBeenCalledWith(null);
		act(() => root.unmount());
		root = createRoot(host);
		await render();
		click(byText('Let it roam'));
		expect(getCompanion('p1')).toBeNull();
	});

	it('says which dog goes off exploring when another is along', async () => {
		setCompanion('p1', 'desert');
		setDogName('p1', 'desert', 'Pepper');
		await render();
		expect(host.textContent).toContain('Pepper will go off exploring');
		click(byText('Come along'));
		expect(getCompanion('p1')).toBe('forest');
	});
});
