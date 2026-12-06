import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import biomes from '../../data/biomes.json';
import tools from '../../data/tools.json';
import { SPECIMENS } from '../../src/structures';
import { journalNav } from '../../src/ui/journalNav';

// The journal panel with its sections, rendered: the section row switches
// between Animals, Stations and the Notebook in the one panel, an open entry is
// a stop Back returns from, and Animals is untouched underneath.

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

// The sprite modules use Phaser only for its color helper.
vi.mock('phaser', () => ({
	default: { Display: { Color: { HexStringToColor: (h: string) => ({ color: parseInt(h.slice(1), 16) }) } } },
}));

const sketched = SPECIMENS.find((s) => s.area === 'forest')!;
const game: any = {
	data: {
		biomes: biomes.records,
		tools: tools.records,
		animals: [
			{ id: 'bluebird', name: 'Bluebird', biome: 'meadow', requirements: { objects: { 'berry-bush': 1 } } },
			{ id: 'black-bear', name: 'Black Bear', biome: 'forest', requirements: { objects: { 'berry-bush': 2 } } },
		],
		habitatObjects: [
			{
				id: 'berry-bush',
				name: 'Serviceberry',
				plantable: true,
				biomes: ['meadow', 'forest'],
				shape: 'berrybush',
				description: 'White flowers in spring.',
			},
			{
				id: 'wildflower-patch',
				name: 'Blanket Flower',
				plantable: true,
				biomes: ['meadow'],
				shape: 'wildflowers',
				description: '',
			},
			{ id: 'oak-bench', name: 'Bench', biomes: ['meadow'], shape: 'bench' },
		],
		homeStyles: { cabin: { name: 'Cabin' } },
		homeTracks: {
			space: { name: 'Space', blurb: '', levels: [{}, {}, {}] },
			comfort: { name: 'Comfort', blurb: '', levels: [{}, {}, {}] },
		},
	},
	state: {
		player: {
			area: 'meadow',
			unlockedBiomes: ['meadow', 'forest'],
			stations: { forest: 2 },
			stationHistory: { forest: { 2: Date.UTC(2026, 10, 1) } },
			found: { specimens: [sketched.id], flora: { 'berry-bush': Date.UTC(2026, 9, 1) } },
			tools: {},
			home: { style: 'cabin', space: 2, comfort: 1, decor: 1, light: 1, styleLocked: true },
			id: 'p1',
			dogs: { forest: { breed: 'german-shepherd', adoptedAt: Date.UTC(2026, 10, 2) } },
		},
		discoveries: [{ animalId: 'bluebird' }],
		biomeStates: [],
		customGoals: [],
	},
	setPanel: vi.fn(),
	setAnimalCardId: vi.fn(),
	openDogMenu: vi.fn(),
	openDogAdoption: vi.fn(),
};
vi.mock('../../src/state', () => ({ useGame: () => game }));

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
	while (journalNav.canBack()) journalNav.back();
	journalNav.visit({ kind: 'view', tab: 'meadow', view: 'list' });
	while (journalNav.canBack()) journalNav.back();
	host = document.createElement('div');
	document.body.appendChild(host);
	root = createRoot(host);
});

afterEach(() => {
	act(() => root.unmount());
	host.remove();
});

async function render() {
	const { JournalPanel } = await import('../../src/ui/Journal');
	act(() => root.render(<JournalPanel />));
}

const sectionButton = (name: string) =>
	Array.from(host.querySelectorAll<HTMLButtonElement>('[data-pad-sections] button')).find((b) =>
		b.textContent?.includes(name),
	)!;
const click = (el: HTMLElement) => act(() => el.click());
const heading = () => host.querySelector('h2')?.textContent || '';

describe('the journal sections', () => {
	it('opens on Animals with the biome tabs', async () => {
		await render();
		expect(sectionButton('Animals').classList.contains('on')).toBe(true);
		expect(host.querySelector('.tabs')).not.toBeNull();
	});

	it('Stations lists the home first, then open and locked stations', async () => {
		await render();
		click(sectionButton('Stations'));
		expect(heading()).toContain('Stations');
		expect(heading()).toContain('(2/15)'); // forest at Tier 2, nothing else open
		expect(host.querySelector('.tabs')).toBeNull(); // the biome tabs belong to Animals
		const cards = Array.from(host.querySelectorAll('.journal-card')).map((c) => c.textContent || '');
		expect(cards[0]).toContain('Cabin');
		expect(cards[1]).toContain('Wildlife Observatory');
		expect(cards.some((c) => c.includes('Opens when'))).toBe(true);
	});

	it('opens a station record, and Back returns to the list', async () => {
		await render();
		click(sectionButton('Stations'));
		click(
			Array.from(host.querySelectorAll<HTMLElement>('.journal-card')).find((c) =>
				c.textContent?.includes('Observatory'),
			)!,
		);
		expect(host.textContent).toContain('Tier 2 built');
		expect(host.textContent).toContain('Observation Board');
		expect(journalNav.current()).toEqual({ kind: 'section', section: 'stations', item: 'forest' });
		act(() => {
			journalNav.back();
		});
		expect(host.textContent).not.toContain('Tier 2 built'); // the list again
		expect(host.querySelectorAll('.journal-card').length).toBeGreaterThan(2);
	});

	it('the Notebook names only what was sketched', async () => {
		await render();
		click(sectionButton('Notebook'));
		expect(heading()).toContain(`(1/${SPECIMENS.length})`);
		expect(host.textContent).toContain('Not sketched yet');
		const link = Array.from(host.querySelectorAll<HTMLButtonElement>('.journal-section button.link'))[0];
		click(link);
		expect(host.querySelector('.finds-source')?.getAttribute('href')).toBe(sketched.source.url);
	});

	it('Flora lists every plant by biome and opens the ones grown', async () => {
		await render();
		click(sectionButton('Flora'));
		expect(heading()).toContain('(1/2)'); // the serviceberry counts once, though it grows in two biomes
		expect(host.textContent).toContain('Blanket Flower · not grown yet');
		const link = Array.from(host.querySelectorAll<HTMLButtonElement>('.journal-section button.link')).find(
			(b) => b.textContent === 'Serviceberry',
		)!;
		click(link);
		expect(host.textContent).toContain('White flowers in spring.');
		expect(host.textContent).toContain('Bluebird'); // back, so named
		expect(host.textContent).toContain('1 animal not back yet'); // the bear, not named
		expect(host.textContent).not.toContain('Black Bear');
	});

	it('Dogs shows the pairs met, a hint for the rest, and a breed page with its sources', async () => {
		await render();
		click(sectionButton('Dogs'));
		// The house is built and the forest station is at Tier 2: both pairs are met.
		expect(host.textContent).toContain('Great Pyrenees');
		expect(host.textContent).toContain('Australian Shepherd');
		expect(host.textContent).toContain('German Shepherd · your dog'); // no name set on this device
		expect(host.textContent).toContain('Waiting to meet you.'); // the meadow pair, not adopted
		expect(host.textContent).toContain('when the'); // a later pair's milestone
		expect(host.textContent).not.toContain('Siberian Husky');

		const link = Array.from(host.querySelectorAll<HTMLButtonElement>('.journal-section button.link')).find(
			(b) => b.textContent === 'Australian Shepherd',
		)!;
		click(link);
		expect(host.textContent).toContain('The western United States, despite its name');
		expect(host.textContent).toContain('Round-Up');
		expect(host.textContent).not.toContain('Your dog'); // the other one of the pair
		const sources = Array.from(host.querySelectorAll<HTMLAnchorElement>('.dog-sources a'));
		expect(sources.length).toBeGreaterThan(0);
		expect(sources.every((a) => a.href.startsWith('https://'))).toBe(true);
	});

	it("the adopted dog's page opens its menu", async () => {
		await render();
		click(sectionButton('Dogs'));
		click(
			Array.from(host.querySelectorAll<HTMLButtonElement>('.journal-section button.link')).find(
				(b) => b.textContent === 'German Shepherd',
			)!,
		);
		expect(host.textContent).toContain('Your dog: German Shepherd');
		click(
			Array.from(host.querySelectorAll<HTMLButtonElement>('button.btn')).find((b) => b.textContent?.includes('menu'))!,
		);
		expect(game.openDogMenu).toHaveBeenCalledWith('forest');
	});

	it('reopens on the section it was closed on', async () => {
		await render();
		click(sectionButton('Notebook'));
		act(() => root.unmount());
		root = createRoot(host);
		await render();
		expect(sectionButton('Notebook').classList.contains('on')).toBe(true);
	});

	it('a stand pointing the journal at a biome brings it back to Animals', async () => {
		await render();
		click(sectionButton('Stations'));
		act(() => journalNav.openAt('forest'));
		expect(sectionButton('Animals').classList.contains('on')).toBe(true);
	});
});
