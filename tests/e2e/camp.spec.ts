import { test, expect, type Page } from '@playwright/test';

// The camp in the meadow, walked with the keyboard. These steer by the
// `data-player-tile` attribute WorldScene keeps on the game screen (the tile
// under the caretaker's feet), since nothing else on the page says where the
// caretaker is standing.

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => {
		(window as any).wildWillowsDesktop = { isDesktop: true };
	});
	// Quick Start: no tutorial card in the way, and the meadow is all there.
	await page.goto('/');
	await page.getByRole('button', { name: 'New Game' }).click();
	await page.getByPlaceholder('Caretaker name').fill('Camper');
	await page.getByRole('button', { name: 'Begin restoring' }).click();
	await page.getByRole('button', { name: /^Quick Start/ }).click();
	await expect(page.locator('.game-screen')).toHaveAttribute('data-player-tile', /\d+,\d+/, { timeout: 30_000 });
});

async function tile(page: Page): Promise<{ x: number; y: number }> {
	const v = (await page.locator('.game-screen').getAttribute('data-player-tile')) || '0,0';
	const [x, y] = v.split(',').map(Number);
	return { x, y };
}

/**
 * Walk along one axis until the feet are on `target`, or until the caretaker
 * stops making progress (something solid in the way). Returns where it ended.
 */
async function walkAxis(page: Page, axis: 'x' | 'y', target: number) {
	for (let attempt = 0; attempt < 6; attempt++) {
		const here = await tile(page);
		if (here[axis] === target) return here;
		const key = axis === 'x' ? (here.x < target ? 'd' : 'a') : here.y < target ? 's' : 'w';
		await page.keyboard.down(key);
		let last = here[axis];
		let still = 0;
		for (let i = 0; i < 120; i++) {
			await page.waitForTimeout(25);
			const now = (await tile(page))[axis];
			if (now === target) break;
			if ((key === 'd' || key === 's') && now > target) break;
			if ((key === 'a' || key === 'w') && now < target) break;
			still = now === last ? still + 1 : 0;
			last = now;
			if (still > 30) break; // blocked
		}
		await page.keyboard.up(key);
		await page.waitForTimeout(80);
		if ((await tile(page))[axis] === last && last !== target && still > 30) break;
	}
	return tile(page);
}

async function walkTo(page: Page, steps: Array<['x' | 'y', number]>) {
	for (const [axis, v] of steps) await walkAxis(page, axis, v);
	return tile(page);
}

// The tent stands at tile column 20, its base on row 4. The strip of ground
// behind it (row 3) used to be solid: the old collision box ran a row past the
// back wall and a column past the right one.
test('the ground behind the tent can be walked', async ({ page }) => {
	const end = await walkTo(page, [
		['y', 2],
		['x', 20],
		['y', 3],
	]);
	expect(end).toEqual({ x: 20, y: 3 });
	// And straight across behind it, end to end.
	expect(await walkAxis(page, 'x', 18)).toEqual({ x: 18, y: 3 });
	expect(await walkAxis(page, 'x', 22)).toEqual({ x: 22, y: 3 });
});

test('walking up to the door and pressing E goes inside', async ({ page }) => {
	// Round the west side, then up to the door until the tent stops you.
	await walkTo(page, [
		['y', 7],
		['x', 20],
	]);
	await walkAxis(page, 'y', 0); // blocked by the tent's base well before row 0
	const atDoor = await tile(page);
	expect(atDoor.x).toBe(20);
	expect(atDoor.y).toBeGreaterThanOrEqual(5);

	// The signpost beside the door used to be the nearer interactable from here.
	await expect(page.locator('.hud-bottom')).toContainText('Step inside');
	await page.keyboard.press('e');
	await expect(page.locator('.game-screen')).toHaveAttribute('data-player-area', 'home', { timeout: 15_000 });
});

test('a key held through a right-click does not keep the caretaker walking', async ({ page }) => {
	// The browser's right-click menu swallows the keyup, so the game never hears
	// the key let go. Here the key is never released at all, which is what the
	// game saw: it must still stop once the menu opens.
	const start = await tile(page);
	await page.keyboard.down('a');
	await expect.poll(async () => (await tile(page)).x, { timeout: 5_000 }).toBeLessThan(start.x);
	await page.evaluate(() =>
		window.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 })),
	);
	await page.waitForTimeout(250);
	const stopped = await tile(page);
	await page.waitForTimeout(1_200);
	expect(await tile(page)).toEqual(stopped);
	await page.keyboard.up('a');

	// …and walking works again straight after.
	await page.keyboard.down('d');
	await expect.poll(async () => (await tile(page)).x, { timeout: 5_000 }).toBeGreaterThan(stopped.x);
	await page.keyboard.up('d');
});
