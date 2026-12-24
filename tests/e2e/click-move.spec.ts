import { test, expect, type Page } from '@playwright/test';

// Click to move, with real clicks on the real canvas. Outdoors the camera keeps
// the caretaker in the middle of the window, so a click some tiles off center is
// a click that many tiles away. Where they end up is read from
// `data-player-tile` (see camp.spec.ts). The finer rules are unit tested in
// tests/unit/click-walk*.test.ts.

/** On-screen size of a tile at 1280x720: applyZoom() fits a 30x20 tile window. */
const TILE_PX = 1280 / 30;

let errors: string[];

test.beforeEach(async ({ page }) => {
	errors = [];
	page.on('pageerror', (e) => errors.push(String(e)));
	await page.addInitScript(() => {
		(window as any).wildWillowsDesktop = { isDesktop: true };
		const pad = {
			id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
			index: 0,
			connected: true,
			mapping: 'standard',
			timestamp: 0,
			buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
			axes: [0, 0, 0, 0],
		};
		(window as any).__pad = pad;
		(window as any).__padOn = false;
		navigator.getGamepads = () => ((window as any).__padOn ? [pad as any, null, null, null] : [null, null, null, null]);
	});
	await page.goto('/');
	await page.getByRole('button', { name: 'New Game' }).click();
	await page.getByPlaceholder('Caretaker name').fill('Walker');
	await page.getByRole('button', { name: 'Begin restoring' }).click();
	await page.getByRole('button', { name: /^Quick Start/ }).click();
	await expect(page.locator('.game-screen')).toHaveAttribute('data-player-tile', /\d+,\d+/, { timeout: 30_000 });
	await page.waitForTimeout(800); // the camera settles on the caretaker
});

test.afterEach(() => {
	expect(errors).toEqual([]);
});

async function tile(page: Page) {
	const [x, y] = ((await page.locator('.game-screen').getAttribute('data-player-tile')) || '0,0')
		.split(',')
		.map(Number);
	return { x, y };
}

/** Click the tile this far from the caretaker. The HUD covers the left side and
 *  the bottom of the window, so the tests walk right. */
async function clickTile(page: Page, dx: number, dy: number) {
	await page.mouse.click(640 + dx * TILE_PX, 360 + dy * TILE_PX);
}

/** The caretaker has set off to the right. */
async function setOff(page: Page, from: { x: number }) {
	await expect.poll(async () => (await tile(page)).x, { intervals: [30], timeout: 5_000 }).toBeGreaterThan(from.x);
}

/** Standing still, and well short of where the click pointed. */
async function stoppedShort(page: Page, goalX: number) {
	await page.waitForTimeout(250);
	const here = await tile(page);
	await page.waitForTimeout(1_500);
	expect(await tile(page)).toEqual(here);
	expect(here.x).toBeLessThan(goalX - 1);
}

test('a click on the ground walks there', async ({ page }) => {
	const from = await tile(page);
	await clickTile(page, 6, 0);
	// Gathering spots are laid out per save. If one is under the click they stop in
	// reach of it instead, a few tiles short; either way they walked over.
	await expect.poll(async () => (await tile(page)).x, { timeout: 10_000 }).toBeGreaterThanOrEqual(from.x + 2);
});

test('a movement key takes over, and the walk does not resume', async ({ page }) => {
	const from = await tile(page);
	await clickTile(page, 9, 0);
	await setOff(page, from);
	await page.keyboard.down('a');
	await page.waitForTimeout(200);
	await page.keyboard.up('a');
	await stoppedShort(page, from.x + 9);
});

test('so does the controller stick', async ({ page }) => {
	const from = await tile(page);
	await clickTile(page, 9, 0);
	await setOff(page, from);
	await page.evaluate(() => {
		(window as any).__pad.axes = [-1, 0, 0, 0];
		(window as any).__padOn = true;
		const e: any = new Event('gamepadconnected');
		e.gamepad = (window as any).__pad;
		window.dispatchEvent(e);
	});
	await page.waitForTimeout(250);
	await page.evaluate(() => ((window as any).__pad.axes = [0, 0, 0, 0]));
	await stoppedShort(page, from.x + 9);
});

test('switching tools calls off a dig on the way to it', async ({ page }) => {
	await page.keyboard.press('2');
	await expect(page.locator('.tool-slot.on')).toHaveAttribute('data-tut', 'tool-shovel');
	const from = await tile(page);
	await clickTile(page, 9, 0);
	await setOff(page, from);
	await page.keyboard.press('1');
	await stoppedShort(page, from.x + 9);
});

test('walking to the tent goes inside, and the walk stays behind', async ({ page }) => {
	const screen = page.locator('.game-screen');
	// Get well clear of the tent (it stands at 20,4), then click it from there.
	const from = await tile(page);
	await page.keyboard.down('s');
	await expect.poll(async () => (await tile(page)).y, { intervals: [30] }).toBeGreaterThanOrEqual(from.y + 3);
	await page.keyboard.up('s');
	await page.waitForTimeout(1_000);
	const here = await tile(page);
	await clickTile(page, 20.5 - here.x, 4.5 - here.y);
	await expect(screen).toHaveAttribute('data-player-area', 'home', { timeout: 15_000 });

	// Nothing carried over: they stand where they came in.
	await page.waitForTimeout(500);
	const inside = await tile(page);
	await page.waitForTimeout(1_200);
	expect(await tile(page)).toEqual(inside);

	// Clicking to walk works in the new scene (its ring is drawn afresh).
	await page.keyboard.press('e', { delay: 150 }); // long enough for a slow frame to see it
	await expect(screen).toHaveAttribute('data-player-area', 'meadow', { timeout: 15_000 });
	await page.waitForTimeout(1_000);
	const out = await tile(page);
	await clickTile(page, 6, 1);
	await expect.poll(async () => (await tile(page)).x, { timeout: 10_000 }).toBeGreaterThanOrEqual(out.x + 2);
});
