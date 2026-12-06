import { test, expect, type Page } from '@playwright/test';

// The stations, dogs and journal update, played in the offline build: adopting
// the first dog from the card that announces it, reading its breed in the
// journal, the badge it earns and the completion row it moves, and every new
// journal section opening without spilling out of the panel.
//
// Late-game state comes from the dev panel, so the save is `bailey_test` (see
// DEV_SAVE in solo.spec.ts). Dev tools never award achievements; adopting goes
// through the real endpoint, which does.

const DEV_SAVE = 'bailey_test';
const shots = process.env.QA_SHOTS || '';
const shot = async (page: Page, name: string) => {
	if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};

// The offline build behaves as the desktop app does: solo, no backend.
test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => {
		(window as any).wildWillowsDesktop = { isDesktop: true };
	});
});

async function newSolo(page: Page, locale = 'en') {
	await page.addInitScript((l) => localStorage.setItem('ww:locale', l), locale);
	await page.goto('/');
	await page.getByRole('button', { name: locale === 'es' ? /Nueva partida/i : 'New Game' }).click();
	await page.getByPlaceholder(locale === 'es' ? 'Nombre de cuidador' : 'Caretaker name').fill(DEV_SAVE);
	await page.getByRole('button', { name: locale === 'es' ? 'Comenzar a restaurar' : 'Begin restoring' }).click();
	// Quick start: no tutorial, so the dog card is free to announce itself.
	await page.getByRole('button', { name: locale === 'es' ? /^Inicio rápido/i : /^Quick Start/ }).click();
	await expect(page.locator('.game-screen')).toBeVisible({ timeout: 30_000 });
	await expect(page.locator('canvas:not(.confetti-canvas)')).toBeVisible();
}

async function dev(page: Page, ...labels: string[]) {
	await page.keyboard.press('Control+Shift+Backspace');
	await expect(page.locator('.panel-head h2', { hasText: 'Dev tools' })).toBeVisible();
	for (const label of labels) {
		const btn = page.getByRole('button', { name: label });
		await btn.click();
		await expect(btn).toBeEnabled({ timeout: 20_000 });
	}
	await page.keyboard.press('Escape');
	await expect(page.locator('.panel-head h2', { hasText: 'Dev tools' })).toHaveCount(0);
}

/** Put off any dog card that announces itself, so the screen is free. */
async function dismissDogCards(page: Page, later = 'Choose later') {
	for (let i = 0; i < 8; i++) {
		const card = page.locator('.panel', { has: page.locator('.dog-pair-art') });
		if (!(await card.count())) {
			await page.waitForTimeout(600);
			if (!(await card.count())) return;
		}
		await page.getByRole('button', { name: later }).click();
	}
}

const journalSection = (page: Page, name: string | RegExp) =>
	page.locator('[data-pad-sections] button', { hasText: name });

/** Nothing inside the open panel is wider than the panel itself. */
async function noSpill(page: Page) {
	const spill = await page.evaluate(() => {
		const panel = document.querySelector('.panel');
		if (!panel) return ['no panel'];
		const edge = panel.getBoundingClientRect().right;
		const bad: string[] = [];
		for (const el of panel.querySelectorAll('.journal-section *')) {
			const r = el.getBoundingClientRect();
			if (r.width && r.right - edge > 1)
				bad.push(`${el.tagName}.${el.className}: ${(el.textContent || '').slice(0, 40)}`);
		}
		return bad.slice(0, 5);
	});
	expect(spill).toEqual([]);
}

/** Contrast ratio between an element's text and its own background. */
async function contrastOf(locator: import('@playwright/test').Locator) {
	return locator.evaluate((el) => {
		const rgb = (c: string) => (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
		const lum = ([r, g, b]: number[]) => {
			const f = (v: number) => {
				const s = v / 255;
				return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
			};
			return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
		};
		const cs = getComputedStyle(el);
		const a = lum(rgb(cs.color));
		const b = lum(rgb(cs.backgroundColor));
		return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
	});
}

test('the first dog: announced, adopted, read about, and counted', async ({ page }) => {
	await newSolo(page);
	await dev(page, 'Stations up one tier');

	// The Meadow Ecology Center's first upgrade opens the meadow pair, and the card announces it.
	await expect(page.getByRole('heading', { name: 'Adopt a dog' })).toBeVisible({ timeout: 20_000 });
	await shot(page, '01-adopt-intro');
	await page.getByRole('button', { name: 'See the dogs' }).click();
	await shot(page, '02-adopt-choose');
	await page.getByRole('button', { name: 'Choose the Great Pyrenees' }).click();
	await page.getByLabel('Name your Great Pyrenees').fill('Juniper');
	await page.getByRole('button', { name: 'Adopt Juniper' }).click();
	await expect(page.getByText('Juniper is home')).toBeVisible();
	await shot(page, '03-adopt-done');
	await page.keyboard.press('Escape');

	// The journal's Dogs section: only your own dog, and a full page on its breed.
	await page.keyboard.press('j');
	await journalSection(page, 'Dogs').click();
	await expect(page.locator('.dog-faces')).toContainText('Juniper');
	await expect(page.locator('.journal-section')).not.toContainText('Border Collie'); // the other of the pair
	await expect(page.locator('.journal-section .journal-tile')).toHaveCount(0);
	await noSpill(page);
	await shot(page, '04-journal-dogs');
	await page.locator('.dog-face', { hasText: 'Juniper' }).click();
	const pageText = page.locator('.journal-section');
	await expect(pageText).toContainText('Your dog: Juniper');
	await expect(pageText).toContainText('The Pyrenees Mountains, between France and Spain');
	for (const part of ['Working Group', '10 to 12 years', 'History', 'Temperament', 'Care', 'Learn more'])
		await expect(pageText).toContainText(part);
	const links = page.locator('.dog-sources a');
	expect(await links.count()).toBeGreaterThan(2);
	for (const href of await links.evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href)))
		expect(href).toMatch(/^https:\/\//);
	await noSpill(page);
	await shot(page, '05-journal-pyrenees');
	await page
		.locator('.journal-body, .panel-body')
		.first()
		.evaluate((el) => el.scrollTo(0, el.scrollHeight));
	await shot(page, '05b-journal-pyrenees-more');

	// Its menu, from the journal, can bring it along: a new dog starts out roaming.
	await page.getByRole('button', { name: "Open Juniper's menu" }).click();
	await expect(page.getByRole('button', { name: 'Come along' })).toBeVisible();
	await page.locator('.panel-head button[aria-label="Close"]').first().click();
	await expect(page.locator('.panel')).toHaveCount(0);
	await page.waitForTimeout(1500);
	await shot(page, '06-world-with-dog');

	// The badge and the completion row.
	await page.keyboard.press('k');
	await expect(page.locator('.ach-card.earned', { hasText: 'Good Company' })).toBeVisible();
	await page.locator('.ach-card.earned', { hasText: 'Good Company' }).scrollIntoViewIfNeeded();
	await shot(page, '07-badge');
	const completionSwitch = page.locator('.ach-views button').nth(1);
	await completionSwitch.click();
	// A selected button stays readable under the pointer (white on green, not
	// white on paper): the hover tint is only for buttons that are not selected.
	await completionSwitch.hover();
	await page.waitForTimeout(300); // past the background transition
	expect(await contrastOf(completionSwitch)).toBeGreaterThan(3);
	const dogsRow = page.locator('.comp-row', { hasText: 'Dogs adopted' });
	await expect(dogsRow).toContainText('1');
	await expect(page.locator('.comp')).toContainText('Field journal');
	await shot(page, '08-completion');
});

test('every journal section opens, and fits, with the stations raised', async ({ page }) => {
	await newSolo(page);
	await dev(page, 'Unlock all biomes', 'Build: Log Cabin', 'Stations to Tier 3 (open biomes)');
	await dismissDogCards(page);

	await page.keyboard.press('j');
	for (const [name, file] of [
		['Stations', '10-stations'],
		['Flora', '12-flora'],
		['Lessons', '13-lessons'],
	] as const) {
		await journalSection(page, name).click();
		await expect(journalSection(page, name)).toHaveClass(/on/);
		await expect(page.locator('.journal-section')).toBeVisible();
		await noSpill(page);
		await shot(page, file);
	}
	// Every pair is met but none is adopted: the Dogs section waits for a dog of your own.
	await expect(journalSection(page, 'Dogs')).toHaveCount(0);
});

/** What the dev panel says the world is drawing of your dogs right here. */
async function dogsHere(page: Page) {
	// Any card still closing swallows the shortcut, so wait for a clear screen
	// and press again until the dev panel is up.
	await expect(page.locator('.panel')).toHaveCount(0);
	const line = page.getByTestId('dev-dogs');
	await expect(async () => {
		if (!(await line.count())) await page.keyboard.press('Control+Shift+Backspace');
		await expect(line).toBeVisible({ timeout: 1500 });
	}).toPass({ timeout: 10_000 });
	const text = (await line.textContent()) || '';
	await page.locator('.panel-head button[aria-label="Close"]').first().click();
	await expect(page.locator('.panel-head h2', { hasText: 'Dev tools' })).toHaveCount(0);
	return text;
}

/** Travel with the dev panel (its travel buttons close it), and wait for the HUD to name the place. */
async function travel(page: Page, button: string, place: string) {
	await expect(page.locator('.panel')).toHaveCount(0);
	await page.keyboard.press('Control+Shift+Backspace');
	await page.getByRole('button', { name: button }).click();
	await expect(page.locator('.hud-area-name')).toContainText(place, { timeout: 20_000 });
	await expect(page.locator('.panel')).toHaveCount(0);
}

/** Wait for the world to draw the dogs as expected, reading the dev panel. */
async function expectDogs(page: Page, re: RegExp) {
	await expect.poll(() => dogsHere(page), { timeout: 30_000, intervals: [700] }).toMatch(re);
}

test('your dog keeps up across areas, stations and a newly opened biome', async ({ page }) => {
	test.setTimeout(150_000);
	await newSolo(page);
	await dev(page, 'Stations up one tier');
	await page.getByRole('button', { name: 'See the dogs' }).click();
	await page.getByRole('button', { name: 'Choose the Great Pyrenees' }).click();
	await page.getByRole('button', { name: /^Adopt / }).click();
	await expect(page.getByRole('heading', { name: /is home$/ })).toBeVisible();
	await page.getByRole('button', { name: 'Done' }).click();

	// A new dog starts out roaming, and only the meadow is open.
	await expectDogs(page, /Roams: meadow\.$/);
	await expect.poll(() => dogsHere(page)).not.toMatch(/with you/);

	// Opening a biome restarts nothing, yet the dog adds it to where it roams.
	await dev(page, 'Unlock next area');
	await expectDogs(page, /Roams: meadow, forest\.$/);

	// Asked along from the journal, it walks beside you.
	await page.keyboard.press('j');
	await journalSection(page, 'Dogs').click();
	await page.locator('.dog-face').first().click();
	await page.getByRole('button', { name: /^Open .*'s menu$/ }).click();
	await page.getByRole('button', { name: 'Come along' }).click();
	await page.keyboard.press('Escape');
	await page.keyboard.press('Escape');
	await expect(page.locator('.panel')).toHaveCount(0);
	await expectDogs(page, /Dogs here: meadow with you [0-3] tiles\./);

	// Into the next biome, inside its station, and back out: it is beside you each time.
	await travel(page, 'Go to Old Hollow Forest', 'Old Hollow Forest');
	await expectDogs(page, /Dogs here: meadow with you [0-3] tiles\./);
	await travel(page, 'Inside the forest station', 'Wildlife Observatory');
	await expectDogs(page, /Dogs here: meadow with you [0-3] tiles\./);
	await travel(page, 'Go to Old Hollow Forest', 'Old Hollow Forest');
	await expectDogs(page, /Dogs here: meadow with you [0-3] tiles\./);

	// Let go, it roams the open air: a station interior has no roaming dogs.
	await page.keyboard.press('j');
	await journalSection(page, 'Dogs').click();
	await page.locator('.dog-face').first().click();
	await page.getByRole('button', { name: /^Open .*'s menu$/ }).click();
	await page.getByRole('button', { name: 'Let it roam' }).click();
	await page.keyboard.press('Escape');
	await page.keyboard.press('Escape');
	await expect(page.locator('.panel')).toHaveCount(0);
	await travel(page, 'Inside the forest station', 'Wildlife Observatory');
	await expectDogs(page, /Dogs here: none\. Roams: meadow, forest\.$/);
});

test('the Dogs section reads in Spanish', async ({ page }) => {
	await newSolo(page, 'es');
	await dev(page, 'Stations up one tier');
	await expect(page.getByRole('heading', { name: 'Adopta un perro' })).toBeVisible({ timeout: 20_000 });
	await page.getByRole('button', { name: 'Ver los perros' }).click();
	await page.getByRole('button', { name: 'Elegir: Perro de montaña de los Pirineos' }).click();
	await page.getByLabel('Ponle nombre a tu Perro de montaña de los Pirineos').fill('Nieve');
	await page.getByRole('button', { name: 'Adoptar a Nieve' }).click();
	await expect(page.getByRole('heading', { name: 'Nieve ya está en casa' })).toBeVisible();
	await page.keyboard.press('Escape');
	await page.keyboard.press('j');
	await journalSection(page, 'Perros').click();
	await page.locator('.dog-face', { hasText: 'Nieve' }).click();
	await expect(page.locator('.journal-section')).toContainText('Grupo de trabajo');
	await expect(page.locator('.journal-section')).toContainText('Para saber más');
	await expect(page.locator('.journal-section')).toContainText('Los montes Pirineos');
	await noSpill(page);
	await shot(page, '20-es-pyrenees');
});
