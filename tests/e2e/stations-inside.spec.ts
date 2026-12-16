import { test, expect, type Page } from '@playwright/test';

// Inside the stations, played in the offline build: every station's rooms at
// every tier, and one activity from the first card to the end, sort and all.
//
// The dev panel raises the stations and steps inside, so the save is
// `bailey_test` (see DEV_SAVE in solo.spec.ts).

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

async function newSolo(page: Page) {
	await page.goto('/');
	await page.getByRole('button', { name: 'New Game' }).click();
	await page.getByPlaceholder('Caretaker name').fill(DEV_SAVE);
	await page.getByRole('button', { name: 'Begin restoring' }).click();
	await page.getByRole('button', { name: /^Quick Start/ }).click();
	await expect(page.locator('.game-screen')).toBeVisible({ timeout: 30_000 });
	await expect(page.locator('canvas:not(.confetti-canvas)')).toBeVisible();
}

async function dev(page: Page, label: string) {
	await page.keyboard.press('Control+Shift+Backspace');
	await expect(page.locator('.panel-head h2', { hasText: 'Dev tools' })).toBeVisible();
	await page.getByRole('button', { name: label }).click();
	// Going inside closes the panel itself; the other tools leave it open.
	await page.waitForTimeout(1200);
	if (await page.locator('.panel-head h2', { hasText: 'Dev tools' }).count()) await page.keyboard.press('Escape');
	await expect(page.locator('.panel-head h2', { hasText: 'Dev tools' })).toHaveCount(0);
}

/** Put off any dog card that announces itself, so the screen is free. */
async function dismissDogCards(page: Page) {
	for (let i = 0; i < 8; i++) {
		const later = page.getByRole('button', { name: 'Choose later' });
		if (!(await later.count())) {
			await page.waitForTimeout(400);
			if (!(await later.count())) return;
		}
		await later.first().click();
	}
}

const stationIntro = (page: Page) => page.getByRole('heading', { name: 'Welcome to the Meadow Ecology Center' });

/** The meadow station explains itself on the first walk in (StationIntro.tsx).
 *  Close it when it comes up, so a test about something else can carry on. */
async function closeStationIntro(page: Page) {
	try {
		await stationIntro(page).waitFor({ timeout: 2000 });
	} catch {
		return; // not this station, or already seen
	}
	await page.keyboard.press('Escape');
	await expect(stationIntro(page)).toHaveCount(0);
}

/** Step inside a station from the dev panel. A dog card can announce itself on
 *  the way and keep the door from opening; put it off and go again. */
async function goInside(page: Page, biome: string) {
	for (let attempt = 0; attempt < 3; attempt++) {
		await dismissDogCards(page);
		await dev(page, `Inside the ${biome} station`);
		await dismissDogCards(page);
		// The intro covers the door prompt this loop looks for, so it goes first.
		if (biome === 'meadow') {
			await closeStationIntro(page);
			await dismissDogCards(page); // one can announce itself while that waits
		}
		if (await page.getByText('Step back outside').count()) return;
		await page.waitForTimeout(1500);
		if (await page.getByText('Step back outside').count()) return;
	}
	await expect(page.locator('body')).toContainText('Step back outside');
}

async function hold(page: Page, key: string, ms: number) {
	await page.keyboard.down(key);
	await page.waitForTimeout(ms);
	await page.keyboard.up(key);
	await page.waitForTimeout(150);
}

test('every station, inside, at every tier', async ({ page }) => {
	test.setTimeout(240_000);
	await newSolo(page);
	await dev(page, 'Unlock all biomes');
	await dismissDogCards(page);
	for (const tier of [1, 2, 3]) {
		if (tier > 1) await dev(page, 'Stations up one tier');
		for (const b of ['meadow', 'forest', 'wetland', 'desert', 'alpine', 'coastal']) {
			await goInside(page, b);
			await page.waitForTimeout(600);
			await shot(page, `inside-${b}-${tier}`);
		}
	}
});

test('the first walk into the Meadow Ecology Center explains stations and dogs', async ({ page }) => {
	test.setTimeout(120_000);
	await newSolo(page);
	await dev(page, 'Inside the meadow station');
	await expect(stationIntro(page)).toBeVisible({ timeout: 10_000 });
	await expect(page.locator('.station-intro')).toContainText('hands-on activities');
	await shot(page, 'station-intro-1');
	await page.getByRole('button', { name: 'Next' }).click();
	await expect(page.getByRole('heading', { name: 'How a station grows' })).toBeVisible();
	await expect(page.locator('.station-intro')).toContainText('Tier 2 needs Willow Meadow at 45% health');
	await shot(page, 'station-intro-2');
	await page.getByRole('button', { name: 'Next' }).click();
	await expect(page.getByRole('heading', { name: 'Why the station brings dogs home' })).toBeVisible();
	await expect(page.locator('.station-intro')).toContainText('never chase wildlife');
	await shot(page, 'station-intro-3');
	await page.getByRole('button', { name: 'Got it' }).click();
	await expect(page.locator('.station-intro')).toHaveCount(0);

	// Once per save: out and back in, and it stays closed.
	await dev(page, 'Go to Willow Meadow');
	await dev(page, 'Inside the meadow station');
	await page.waitForTimeout(2000);
	await expect(page.locator('.station-intro')).toHaveCount(0);
});

test('an activity: picture cards, a dealt sort, and the card to keep', async ({ page }) => {
	test.setTimeout(120_000);
	await newSolo(page);
	await dev(page, 'Unlock all biomes');
	await dismissDogCards(page);
	await goInside(page, 'forest');
	// From the door up to the Forest Layers Poster (main room, column 5, row 1),
	// in short steps until the prompt names it: a busy machine walks unevenly.
	const poster = page.getByText(/E — Forest Layers Poster/);
	await hold(page, 'ArrowUp', 600);
	for (let i = 0; i < 16 && !(await poster.count()); i++)
		await hold(page, ['ArrowUp', 'ArrowRight', 'ArrowUp', 'ArrowLeft'][i % 4], i % 4 === 3 ? 60 : 90);
	await expect(poster).toBeVisible();
	// A key press can land while the scene is still settling, so press again until it opens.
	const lesson = page.locator('.lesson');
	await expect(async () => {
		if (!(await lesson.count())) await page.keyboard.press('e');
		await expect(lesson).toBeVisible({ timeout: 1500 });
	}).toPass({ timeout: 10_000 });
	await expect(lesson.locator('.lesson-hero')).toBeVisible();
	await shot(page, 'activity-1-intro');

	// The sort deals five cards, one at a time; every tap moves it on.
	await page.getByRole('button', { name: 'Next' }).click();
	await expect(lesson).toContainText('Card 1 of 5');
	await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
	const groups = lesson.locator('.lesson-group');
	await expect(groups).toHaveCount(5);
	for (let i = 0; i < 5; i++) {
		await groups.first().click();
		if (i === 1) {
			// the maples are not canopy: the right group lights up and the card goes there
			await expect(lesson.locator('.lesson-card.miss')).toBeVisible();
			await expect(lesson).toContainText('Belongs in: Understory');
			await shot(page, 'activity-2-sort');
		}
		await expect(lesson.locator('.lesson-card.fits, .lesson-card.miss')).toHaveCount(0, { timeout: 3000 });
	}
	await expect(lesson).toContainText('All sorted.');
	await expect(lesson.locator('.lesson-group-chip')).toHaveCount(5);

	// A choice of picture cards; the reason shows at once.
	await page.getByRole('button', { name: 'Next' }).click();
	await expect(lesson.locator('.lesson-tile')).toHaveCount(3);
	await lesson.locator('.lesson-tile', { hasText: 'Forest floor' }).click();
	await expect(lesson.locator('.lesson-tile.fits')).toContainText('Forest floor');
	await expect(lesson.locator('.lesson-why')).toContainText("That's it.");
	await shot(page, 'activity-3-choice');

	// The choice is the last step: Finish closes the lesson, with no card after it.
	await page.getByRole('button', { name: 'Finish' }).click();
	await expect(page.locator('.lesson')).toHaveCount(0);
	await shot(page, 'activity-4-done');

	// and the journal has it
	await page.keyboard.press('Escape');
	await page.keyboard.press('j');
	await page.locator('[data-pad-sections] button', { hasText: 'Lessons' }).click();
	await expect(
		page.locator('.journal-tile', { hasText: 'Forest Layers Poster' }).locator('.journal-tile-badge'),
	).toBeVisible();
});
