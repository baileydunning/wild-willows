import { test, expect, type Page } from '@playwright/test';

// The onboarding choice New Game asks after the character creator: Guided (the
// step-by-step tutorial) or Quick Start (no tutorial; one-line tips raised when
// each becomes useful). tutorial.spec.ts plays the guided tutorial itself; this
// file covers the choice, the Quick Start path, and getting from one to the
// other.

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => {
		(window as any).wildWillowsDesktop = { isDesktop: true };
	});
});

/** Title screen → the creator, with a name typed in. */
async function toCreator(page: Page, name: string) {
	await page.goto('/');
	await page.getByRole('button', { name: 'New Game' }).click();
	await page.getByPlaceholder('Caretaker name').fill(name);
}

/** Through the creator and the choice, standing in the meadow. */
async function newSave(page: Page, path: 'Guided' | 'Quick Start', name: string) {
	await toCreator(page, name);
	await page.getByRole('button', { name: 'Begin restoring' }).click();
	await page.getByRole('button', { name: new RegExp(`^${path}`) }).click();
	await expect(page.locator('.game-screen')).toBeVisible({ timeout: 30_000 });
}

/** What the creator has picked: the selected swatch or chip in every row. */
const picks = (page: Page) =>
	page
		.locator('.creator-options .sel, .creator-options .on')
		.evaluateAll((els) =>
			els.map((e) => e.getAttribute('title') || e.getAttribute('aria-label') || e.textContent || e.className),
		);

test('the choice offers both paths, and Back keeps the caretaker you made', async ({ page }) => {
	await toCreator(page, 'Rowan');
	const before = await picks(page);
	expect(before.length).toBeGreaterThan(0);

	await page.getByRole('button', { name: 'Begin restoring' }).click();
	await expect(page.getByRole('heading', { name: 'How would you like to start?' })).toBeVisible();
	await expect(page.getByRole('button', { name: /^Guided/ })).toBeVisible();
	await expect(page.getByRole('button', { name: /^Quick Start/ })).toBeVisible();

	// Back is the same visit to the creator: nothing re-rolled, nothing cleared.
	await page.getByRole('button', { name: 'Back' }).click();
	await expect(page.getByPlaceholder('Caretaker name')).toHaveValue('Rowan');
	expect(await picks(page)).toEqual(before);
});

test('Quick Start: no tutorial, everything open, and a first tip down by the toolbelt', async ({ page }) => {
	await newSave(page, 'Quick Start', 'Quinn');

	await expect(page.locator('.tutorial-card')).toHaveCount(0);
	// The menus and the toolbelt are there from the first frame. On a guided
	// save the tutorial unfolds them one at a time.
	await expect(page.locator('[data-tut="nav-journal"]')).toBeVisible();
	await expect(page.locator('.tool-slot')).toHaveCount(3);

	const tip = page.locator('.coach-banner-moment');
	await expect(tip).toContainText('Move with', { timeout: 10_000 });

	// Low on the screen, clear of the toolbelt, and nowhere near the menu bar it
	// used to sit over.
	const tipBox = (await tip.boundingBox())!;
	const beltBox = (await page.locator('.tool-slot').first().boundingBox())!;
	const navBox = (await page.locator('[data-tut="nav-journal"]').boundingBox())!;
	expect(tipBox.y + tipBox.height).toBeLessThanOrEqual(beltBox.y);
	expect(tipBox.y).toBeGreaterThan(navBox.y + navBox.height);
});

test('Quick Start can start the guided tutorial from How to Play, and it still responds', async ({ page }) => {
	await newSave(page, 'Quick Start', 'Quill');
	await expect(page.locator('.coach-banner-moment')).toBeVisible({ timeout: 10_000 });

	await page.keyboard.press('h');
	await page.getByRole('button', { name: 'Guided tutorial' }).click();
	await expect(page.locator('.tutorial-title')).toHaveText('Welcome, caretaker');

	// The first card asks the player to walk. A Quick Start save has never done
	// the tutorial, so walking finishes the card the way it does on a first run,
	// rather than waiting for Next as a replay of a finished tutorial does.
	await page.keyboard.down('d');
	await page.waitForTimeout(500);
	await page.keyboard.up('d');
	await expect(page.locator('.tutorial-title')).toHaveText('Gather materials', { timeout: 20_000 });
});

test('a guided save gets no moment tips while the tutorial is running', async ({ page }) => {
	await newSave(page, 'Guided', 'Gale');
	await expect(page.locator('.tutorial-card')).toBeVisible();
	// Longer than the Quick Start tip takes to appear.
	await page.waitForTimeout(3_000);
	await expect(page.locator('.coach-banner-moment')).toHaveCount(0);
});
