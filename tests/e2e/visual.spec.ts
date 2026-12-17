import { test, expect, type TestInfo } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import sharp from 'sharp';
import { BENCH_SCENES } from '../../src/benchScenes';
import { asDesktop, clearCards, loadBenchWorld, setUpScene } from './benchHelpers';

// Screenshots of the fixed bench scenes (src/benchScenes.ts), compared against
// stored baselines. Made for the Phaser 3.90 -> 4.x migration: take the
// baselines on 3.90 (`npm run test:visual:update`), upgrade, then run
// `npm run test:visual`. Every scene that moved fails with its expected, actual
// and diff images in test-results/ and in the HTML report (`npx playwright show-report`).
//
// Only the canvas is compared: every DOM element is hidden first, so a HUD or
// toast change can never read as a renderer change. The scenes are built on an
// imported fixture save (benchHelpers.ts), so the meadow is laid out the same
// every run.
//
// Why not toHaveScreenshot: its comparator skips pixels it decides are
// anti-aliasing, and softer or harder edges are exactly what a renderer change
// (and Phaser 4.3's SDF shapes) produce. With `pixelArt` filtering switched on
// as a stand-in for such a change, it passed five of the six scenes.
//
// The metric, measured rather than guessed (SwiftShader, Dec 2026): the share of
// pixels where any channel moved by more than LEVELS. Two runs of the same
// build differ in about 2% of the pixels outdoors (wandering animals, the
// caretaker's pulsing ring, water ripples). `pixelArt` moved 3.7-10%. The cap
// sits between. The interior has no wildlife, so it is held much tighter.
// VISUAL_RATIO overrides every cap for a one-off look (VISUAL_RATIO=0 fails
// every scene, so every expected / actual / diff gets attached).
//
// Baselines are per platform (`-linux`/`-darwin` in the name) and per GPU, so
// compare on the machine that took them.

const LEVELS = 4;
const CAP: Record<string, number> = { 'meadow-night': 0.023, 'station-meadow': 0.003 };
const capFor = (id: string) => Number(process.env.VISUAL_RATIO ?? CAP[id] ?? 0.028);

const HIDE_DOM = `
	body * { visibility: hidden !important; }
	.game-screen canvas:not(.confetti-canvas) { visibility: visible !important; }
`;

async function raw(png: Buffer) {
	const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
	return { data, width: info.width, height: info.height };
}

/** Share of pixels changed by more than LEVELS, and a picture of where. */
async function compare(expectedPng: Buffer, actualPng: Buffer) {
	const e = await raw(expectedPng);
	const a = await raw(actualPng);
	if (e.width !== a.width || e.height !== a.height) return { ratio: 1, diff: null, size: true };
	const out = Buffer.alloc(e.data.length);
	let changed = 0;
	for (let i = 0; i < e.data.length; i += 4) {
		const d = Math.max(
			Math.abs(e.data[i] - a.data[i]),
			Math.abs(e.data[i + 1] - a.data[i + 1]),
			Math.abs(e.data[i + 2] - a.data[i + 2]),
		);
		const hit = d > LEVELS;
		if (hit) changed++;
		out[i] = hit ? 255 : e.data[i] * 0.3;
		out[i + 1] = hit ? 0 : e.data[i + 1] * 0.3;
		out[i + 2] = hit ? 0 : e.data[i + 2] * 0.3;
		out[i + 3] = 255;
	}
	const diff = await sharp(out, { raw: { width: e.width, height: e.height, channels: 4 } })
		.png()
		.toBuffer();
	return { ratio: changed / (e.width * e.height), diff, size: false };
}

async function checkScene(testInfo: TestInfo, id: string, actual: Buffer) {
	const baseline = testInfo.snapshotPath(`${id}.png`);
	const mode = testInfo.config.updateSnapshots;
	const write = () => {
		mkdirSync(dirname(baseline), { recursive: true });
		writeFileSync(baseline, actual);
	};
	if (!existsSync(baseline)) {
		write();
		console.log(`  ${id}: no baseline, wrote one`);
		return;
	}
	if (mode === 'all') {
		write();
		console.log(`  ${id}: baseline rewritten`);
		return;
	}
	const { ratio, diff, size } = await compare(readFileSync(baseline), actual);
	const cap = capFor(id);
	console.log(`  ${id}: ${(ratio * 100).toFixed(2)}% changed (cap ${(cap * 100).toFixed(1)}%)`);
	if (ratio <= cap) return;
	if (mode === 'changed') {
		write();
		console.log(`  ${id}: over the cap, baseline rewritten`);
		return;
	}
	// Written to test-results/ as files and attached to the HTML report.
	const save = async (name: string, body: Buffer) => {
		const path = testInfo.outputPath(`${id}-${name}.png`);
		writeFileSync(path, body);
		await testInfo.attach(`${id}-${name}.png`, { path, contentType: 'image/png' });
	};
	await save('expected', readFileSync(baseline));
	await save('actual', actual);
	if (diff) await save('diff', diff);
	expect
		.soft(
			ratio,
			size ? `${id}: the canvas changed size` : `${id}: share of pixels changed by more than ${LEVELS} levels`,
		)
		.toBeLessThanOrEqual(cap);
}

test.beforeEach(async ({ page }) => asDesktop(page));

test('bench scenes look the same', async ({ page }, testInfo) => {
	test.setTimeout(300_000);
	// An engine upgrade can break things that still draw: fail on any uncaught
	// exception the page throws while the scenes are built.
	const pageErrors: string[] = [];
	page.on('pageerror', (e) => pageErrors.push(e.stack || e.message));
	await loadBenchWorld(page);
	await clearCards(page);
	for (const scene of BENCH_SCENES) {
		await test.step(scene.id, async () => {
			await setUpScene(page, scene.id);
			const style = await page.addStyleTag({ content: HIDE_DOM });
			const shot = await page.locator('.game-screen canvas:not(.confetti-canvas)').screenshot();
			await style.evaluate((el) => el.remove());
			await checkScene(testInfo, scene.id, shot);
		});
	}
	expect(pageErrors, 'uncaught exceptions in the page').toEqual([]);
});
