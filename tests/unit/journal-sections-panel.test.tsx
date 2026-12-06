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
/** A tile in a journal grid, by the name under its picture. */
const tile = (name: string) =>
	Array.from(host.querySelectorAll<HTMLButtonElement>('.journal-section button.journal-tile-btn')).find((b) =>
		b.querySelector('.journal-tile-name')?.textContent?.includes(name),
	)!;
const hiddenTiles = () => host.querySelectorAll('.journal-tile-hidden').length;
const heading = () => host.querySelector('h2')?.textContent || '';

describe('the journal sections', () => {
	it('opens on Animals with the biome tabs', async () => {
		await render();
		expect(sectionButton('Animals').classList.contains('on')).toBe(true);
		expect(host.querySelector('.tabs')).not.toBeNull();
	});

	it('Stations lists the home and the open stations, and keeps what is to come to itself', async () => {
		await render();
		click(sectionButton('Stations'));
		expect(heading()).toContain('Stations');
		expect(heading()).not.toMatch(/\(\d+\/\d+\)/); // no count of tiers still to build
		expect(host.querySelector('.tabs')).toBeNull(); // the biome tabs belong to Animals
		const cards = Array.from(host.querySelectorAll('.journal-card')).map((c) => c.textContent || '');
		expect(cards).toHaveLength(2); // the house and the one open station; nothing locked is named
		expect(cards[0]).toContain('Cabin');
		expect(cards[0]).toContain('Space 2'); // the level it is at, not how high it goes
		expect(cards[0]).not.toMatch(/\d\/\d/);
		expect(host.querySelector('.journal-section button.journal-card')?.textContent).not.toContain('Cabin'); // the house is not a door to its menu
		expect(cards[1]).toContain('Wildlife Observatory');
		expect(host.textContent).not.toContain('Open the home menu');
		expect(host.textContent).not.toContain('Opens when');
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
		expect(host.querySelectorAll('.journal-card').length).toBe(2); // the house and the open station
	});

	it('the Notebook names only what was sketched; the rest are silhouettes', async () => {
		await render();
		click(sectionButton('Notebook'));
		expect(heading()).toContain(`(1/${SPECIMENS.length})`);
		expect(host.textContent).not.toContain('Not sketched yet');
		expect(hiddenTiles()).toBeGreaterThan(0);
		click(tile(''));
		expect(host.querySelector('.finds-source')?.getAttribute('href')).toBe(sketched.source.url);
	});

	it('Flora shows a grid: grown plants named, the rest silhouettes with no name', async () => {
		await render();
		click(sectionButton('Flora'));
		expect(heading()).toContain('(1/2)'); // the serviceberry counts once, though it grows in two biomes
		expect(host.textContent).not.toContain('Blanket Flower'); // not grown: no name
		expect(host.textContent).not.toContain('not grown yet');
		expect(hiddenTiles()).toBe(1);
		click(tile('Serviceberry'));
		expect(host.textContent).toContain('White flowers in spring.');
		expect(host.textContent).toContain('Bluebird'); // back, so named
		expect(host.textContent).toContain('1 animal not back yet'); // the bear, not named
		expect(host.textContent).not.toContain('Black Bear');
	});

	it('Dogs shows only the pairs met, faces first, and a breed page with its sources', async () => {
		await render();
		click(sectionButton('Dogs'));
		expect(heading()).not.toMatch(/\(\d+\/\d+\)/); // how many dogs there are is a surprise
		// The house is built and the forest station is at Tier 2: both pairs are met.
		expect(host.textContent).toContain('Your dogs');
		expect(host.querySelectorAll('.dog-faces .dog-portrait')).toHaveLength(1);
		expect(host.textContent).toContain('Great Pyrenees');
		expect(host.textContent).toContain('Australian Shepherd');
		expect(tile('German Shepherd').textContent).toContain('your dog'); // no name set on this device
		expect(host.textContent).toContain('Waiting to meet you.'); // the meadow pair, not adopted
		expect(host.textContent).not.toContain('You will meet them'); // nothing about pairs to come
		expect(host.textContent).not.toContain('Siberian Husky');
		expect(host.textContent).not.toContain('twelve');

		click(tile('Australian Shepherd'));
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
		click(tile('German Shepherd'));
		expect(host.textContent).toContain('Your dog: German Shepherd');
		click(
			Array.from(host.querySelectorAll<HTMLButtonElement>('button.btn')).find((b) => b.textContent?.includes('menu'))!,
		);
		expect(game.openDogMenu).toHaveBeenCalledWith('forest');
	});

	it('keeps the Dogs section out of sight until the first pair is met', async () => {
		const before = { ...game.state.player };
		game.state.player = {
			...before,
			home: { ...before.home, styleLocked: false },
			stations: {},
			dogs: {},
		};
		try {
			await render();
			const names = Array.from(host.querySelectorAll('[data-pad-sections] button')).map((b) => b.textContent || '');
			expect(names.some((n) => n.includes('Dogs'))).toBe(false);
			expect(names.some((n) => n.includes('Flora'))).toBe(true);
		} finally {
			game.state.player = before;
		}
	});

	it('lists only the lessons a station already holds', async () => {
		await render();
		click(sectionButton('Lessons'));
		expect(heading()).not.toMatch(/\(\d+\/\d+\)/);
		// forest at Tier 2: its Tier 1 and 2 lessons, nothing from Tier 3 or a locked station
		expect(host.textContent).toContain('Track Plate');
		expect(host.textContent).toContain('Food Web Table');
		expect(host.textContent).not.toContain('Night Scope');
		expect(host.textContent).not.toContain('Sample Jars');
		expect(host.textContent).not.toContain('Tier');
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
