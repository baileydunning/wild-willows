import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { BENCH_STORAGE_KEY, benchFileName } from '../../src/benchScenes';
import { asDesktop, loadBenchWorld, openDev } from './benchHelpers';

// Runs the in-game renderer benchmark (src/bench.ts) and saves its JSON to
// bench-results/. Use `npm run bench`, which runs it HEADED: a headless browser
// renders WebGL in software, so its frame times say nothing about a real GPU.
// BENCH_LABEL names the machine in the file (defaults to the host name).
//
// It plays the imported fixture save (benchHelpers.ts). On a Steam Deck or a
// Chromebook, import that same file (tests/fixtures/bench-world.wildwillows.json)
// from Load Game > Import Save, then use the dev panel's "Run benchmark" button:
// same scenes, same code, and it downloads the same file.

test.beforeEach(async ({ page }) => asDesktop(page));

test('renderer benchmark', async ({ page }, testInfo) => {
	test.setTimeout(600_000);
	await loadBenchWorld(page);
	// The -sim profiles slow the CPU the way DevTools' performance panel does.
	const cpuThrottle = Number(testInfo.project.metadata.cpuThrottle || 1);
	if (cpuThrottle > 1) {
		const cdp = await page.context().newCDPSession(page);
		await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuThrottle });
	}
	await page.waitForTimeout(3000);

	await openDev(page);
	await page.getByLabel('Device label').fill(`${process.env.BENCH_LABEL || hostname()}-${testInfo.project.name}`);
	await page.getByRole('button', { name: 'Run benchmark' }).click();

	await expect(page.locator('body[data-bench-running]')).toHaveCount(1, { timeout: 10_000 });
	await expect(page.locator('body[data-bench-running]')).toHaveCount(0, { timeout: 540_000 });
	const raw = await page.evaluate((k) => localStorage.getItem(k), BENCH_STORAGE_KEY);
	expect(raw, 'the benchmark should leave its result in localStorage').toBeTruthy();
	const result = JSON.parse(raw!);
	mkdirSync('bench-results', { recursive: true });
	const file = `bench-results/${benchFileName(result)}`;
	writeFileSync(file, JSON.stringify(result, null, 2) + '\n');
	console.log(`Saved ${file}`);
	for (const s of result.scenes) console.log(`  ${s.id.padEnd(18)} ${s.fps} fps  p95 ${s.p95} ms  p99 ${s.p99} ms`);
});
