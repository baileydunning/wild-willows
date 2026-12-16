import { expect, type Page } from '@playwright/test';

// Shared by the renderer-bench specs (visual, bench, bench-fixture).

export const DEV_SAVE = 'bailey_test';

/** The populated meadow every bench scene is built on (BENCH_SEED, one fixed
 *  world). Populate mixes the save's world id into its seed, so a fresh save
 *  would lay the meadow out differently; importing this one keeps the layout
 *  identical across runs and machines. Regenerate with `npm run bench:fixture`
 *  if the scenes or the seed change. */
export const BENCH_FIXTURE = 'tests/fixtures/bench-world.wildwillows.json';

/** The offline build behaves as the desktop app does: solo, no backend. */
export async function asDesktop(page: Page) {
	await page.addInitScript(() => {
		(window as any).wildWillowsDesktop = { isDesktop: true };
	});
}

async function inWorld(page: Page) {
	await expect(page.locator('.game-screen')).toBeVisible({ timeout: 30_000 });
	await expect(page.locator('canvas:not(.confetti-canvas)')).toBeVisible();
}

export async function newSolo(page: Page) {
	await page.goto('/');
	await page.getByRole('button', { name: 'New Game' }).click();
	await page.getByPlaceholder('Caretaker name').fill(DEV_SAVE);
	await page.getByRole('button', { name: 'Begin restoring' }).click();
	await page.getByRole('button', { name: /^Quick Start/ }).click();
	await inWorld(page);
}

/** Import the bench fixture and play it. */
export async function loadBenchWorld(page: Page) {
	await page.goto('/');
	await page.locator('input[type="file"]').setInputFiles(BENCH_FIXTURE);
	await expect(page.locator('.form-notice', { hasText: 'Imported' })).toBeVisible({ timeout: 15_000 });
	await page.locator('.save-slot-main', { hasText: DEV_SAVE }).first().click();
	await inWorld(page);
}

export async function openDev(page: Page) {
	await page.keyboard.press('Control+Shift+Backspace');
	await expect(page.locator('.panel-head h2', { hasText: 'Dev tools' })).toBeVisible();
}

/** Put off any dog card or station intro that announces itself. */
export async function clearCards(page: Page) {
	for (let i = 0; i < 8; i++) {
		const later = page.getByRole('button', { name: 'Choose later' });
		if (await later.count()) {
			await later.first().click();
			continue;
		}
		if (await page.locator('.station-intro').count()) {
			await page.keyboard.press('Escape');
			continue;
		}
		return;
	}
}

/** Build one bench scene from the dev panel and wait until it has settled. */
export async function setUpScene(page: Page, id: string) {
	await openDev(page);
	await page.getByRole('button', { name: `Set up: ${id}` }).click();
	await expect(page.locator(`body[data-bench-scene="${id}"]`)).toHaveCount(1, { timeout: 90_000 });
	await clearCards(page);
}
