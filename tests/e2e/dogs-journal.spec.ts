import { test, expect, type Page } from '@playwright/test';

// The stations, dogs and journal update, played in the offline build: adopting
// the first dog from the card that announces it, reading both breeds in the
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
	await dev(page, 'Build: Log Cabin');

	// Building the house opens the meadow pair, and the card announces it.
	await expect(page.getByRole('heading', { name: 'Meet your dogs' })).toBeVisible({ timeout: 20_000 });
	await shot(page, '01-adopt-intro');
	await page.getByRole('button', { name: 'Meet them' }).click();
	await shot(page, '02-adopt-choose');
	await page.getByRole('button', { name: 'Choose the Great Pyrenees' }).click();
	await page.getByLabel('Name your Great Pyrenees').fill('Juniper');
	await page.getByRole('button', { name: 'Adopt Juniper' }).click();
	await expect(page.getByText('Juniper is home')).toBeVisible();
	await shot(page, '03-adopt-done');
	await page.keyboard.press('Escape');

	// The journal's Dogs section: both breeds readable, yours named.
	await page.keyboard.press('j');
	await journalSection(page, 'Dogs').click();
	const tile = (name: string) =>
		page.locator('.journal-section .journal-tile', { has: page.locator('.journal-tile-name', { hasText: name }) });
	await expect(page.locator('.dog-faces')).toContainText('Juniper'); // your dogs, faces first
	await expect(tile('Great Pyrenees')).toContainText('Juniper');
	await expect(tile('Border Collie')).toBeVisible();
	await noSpill(page);
	await shot(page, '04-journal-dogs');
	await tile('Border Collie').click();
	await expect(page.locator('.journal-section')).toContainText('The border country between Scotland and England');
	await expect(page.locator('.journal-section')).not.toContainText('Your dog');
	// The one of the pair you did not take is not anywhere: no home, no wait.
	await expect(page.locator('.journal-section')).not.toContainText('lives at');
	await expect(page.locator('.journal-section')).not.toContainText('Waiting to meet you');
	await page.locator('.journal-section button.link', { hasText: 'All dogs' }).click();
	await tile('Great Pyrenees').click();
	await expect(page.locator('.journal-section')).toContainText('The Pyrenees Mountains, between France and Spain');
	await expect(page.locator('.journal-section')).toContainText('Your dog: Juniper');
	const links = page.locator('.dog-sources a');
	expect(await links.count()).toBeGreaterThan(0);
	for (const href of await links.evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href)))
		expect(href).toMatch(/^https:\/\//);
	await noSpill(page);
	await shot(page, '05-journal-pyrenees');

	// Its menu, from the journal, lets it roam: a new dog walks with you first.
	await page.getByRole('button', { name: "Open Juniper's menu" }).click();
	await expect(page.getByRole('button', { name: 'Let it roam' })).toBeVisible();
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
		['Dogs', '11-dogs-all-met'],
		['Flora', '12-flora'],
		['Lessons', '13-lessons'],
		['Notebook', '14-notebook'],
	] as const) {
		await journalSection(page, name).click();
		await expect(journalSection(page, name)).toHaveClass(/on/);
		await expect(page.locator('.journal-section')).toBeVisible();
		await noSpill(page);
		await shot(page, file);
	}
	// Every pair is met: nothing in the Dogs section is still locked.
	await journalSection(page, 'Dogs').click();
	await expect(page.locator('.journal-section')).not.toContainText('You will meet them');
	await expect(page.locator('.journal-section')).toContainText('Nova Scotia Duck Tolling Retriever');
	await page
		.locator('.journal-section .journal-tile', {
			has: page.locator('.journal-tile-name', { hasText: 'Nova Scotia Duck Tolling Retriever' }),
		})
		.click();
	await expect(page.locator('.journal-section')).toContainText('Waiting to meet you at the Coastal Discovery Center.');
	await noSpill(page);
	await shot(page, '15-journal-toller');
});

test('the Dogs section reads in Spanish', async ({ page }) => {
	await newSolo(page, 'es');
	await dev(page, 'Build: Log Cabin');
	await dismissDogCards(page, 'Elegir más tarde');
	await page.keyboard.press('j');
	await journalSection(page, 'Perros').click();
	await page
		.locator('.journal-section .journal-tile', {
			has: page.locator('.journal-tile-name', { hasText: 'Perro de montaña de los Pirineos' }),
		})
		.click();
	await expect(page.locator('.journal-section')).toContainText('Los montes Pirineos');
	await noSpill(page);
	await shot(page, '20-es-pyrenees');
});
