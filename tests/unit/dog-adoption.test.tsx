import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

// The adoption card (src/ui/DogAdoption.tsx), rendered: it explains how dogs
// work, shows the biome's two breeds with what each was bred for and its power,
// takes a name, and adopts. "Choose later" puts it off.

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('phaser', () => ({
	default: { Display: { Color: { HexStringToColor: (h: string) => ({ color: parseInt(h.slice(1), 16) }) } } },
}));

const game: any = {
	state: { player: { id: 'p1', dogs: {}, stations: { forest: 2 }, unlockedBiomes: ['meadow', 'forest'] } },
	dogAdoptBiome: 'forest',
	setPanel: vi.fn(),
	adoptDog: vi.fn(async () => true),
	deferDog: vi.fn(async () => {}),
};
vi.mock('../../src/state', () => ({ useGame: () => game }));

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
	game.adoptDog.mockClear();
	game.deferDog.mockClear();
	game.setPanel.mockClear();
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
	const { DogAdoptionPanel } = await import('../../src/ui/DogAdoption');
	act(() => root.render(<DogAdoptionPanel />));
}

describe('meeting the dogs', () => {
	it('explains how dogs work before showing the choice', async () => {
		await render();
		expect(host.textContent).toContain('Australian Shepherd'); // names both breeds
		expect(host.textContent).toContain('German Shepherd');
		expect(host.textContent).toContain('roams the whole preserve');
		expect(host.textContent).toContain('Hold interact');
		expect(host.textContent).toContain('never chase wildlife');
	});

	it('shows both breeds with what they were bred for and their powers', async () => {
		await render();
		click(byText('See the dogs'));
		const cards = Array.from(host.querySelectorAll('.dog-card'));
		expect(cards).toHaveLength(2);
		expect(cards[0].textContent).toContain('Round-Up');
		expect(cards[0].textContent).toContain('western United States');
		expect(cards[1].textContent).toContain('Keen Nose');
		expect(cards.every((c) => c.querySelector('img')?.getAttribute('src')?.startsWith('data:image/svg'))).toBe(true);
	});

	it('takes a name and adopts the chosen breed, then welcomes it home', async () => {
		await render();
		click(byText('See the dogs'));
		click(byText('Choose the Australian Shepherd'));
		const input = host.querySelector('input')!;
		act(() => {
			// React watches the value through its own tracker; reset it so the change registers
			input.value = '  Scout ';
			(input as any)._valueTracker?.setValue('');
			input.dispatchEvent(new Event('input', { bubbles: true }));
		});

		expect(byText('Adopt').textContent).toBe('Adopt Scout');
		await act(async () => byText('Adopt').click());
		expect(game.adoptDog).toHaveBeenCalledWith('forest', 'australian-shepherd', '  Scout ');
		expect(host.textContent).toContain('Scout is home');
	});

	it('uses the breed name when no name is given', async () => {
		await render();
		click(byText('See the dogs'));
		click(byText('Choose the German Shepherd'));
		expect(byText('Adopt').textContent).toBe('Adopt German Shepherd');
	});

	it('can be put off until later', async () => {
		await render();
		await act(async () => byText('Choose later').click());
		expect(game.deferDog).toHaveBeenCalledWith('forest');
		expect(game.setPanel).toHaveBeenCalledWith(null);
	});
});
