import { test, expect } from '@playwright/test';
import { BENCH_SCENES } from '../../src/benchScenes';
import { BENCH_FIXTURE, asDesktop, newSolo, clearCards, setUpScene } from './benchHelpers';

// Regenerates tests/fixtures/bench-world.wildwillows.json: a fresh bailey_test
// save with every biome the bench scenes populate built from BENCH_SEED, then
// exported the way a player would (Settings > Export save). Run it with
// `npm run bench:fixture`, then retake the visual baselines, since the layout
// will be new.

test.beforeEach(async ({ page }) => asDesktop(page));

test('build the bench world', async ({ page }) => {
	test.setTimeout(300_000);
	await newSolo(page);
	await clearCards(page);
	// One scene per populated biome is enough: setup populates on first use.
	const seen = new Set<string>();
	for (const s of BENCH_SCENES) {
		if (!s.populate || seen.has(s.populate)) continue;
		seen.add(s.populate);
		await setUpScene(page, s.id);
	}
	await page.keyboard.press('o');
	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Export save' }).click();
	await (await download).saveAs(BENCH_FIXTURE);
	await expect(page.getByText('Export save')).toBeVisible();
	console.log(`Saved ${BENCH_FIXTURE}`);
});
