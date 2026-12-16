// Compare two renderer-benchmark results (src/bench.ts), e.g. Phaser 3.90 and 4.3
// on the same machine:
//
//   npm run bench:compare -- bench-results/before.json bench-results/after.json
//
// Prints a Markdown table (it pastes straight into Discord or a PR) of fps,
// p95 and p99 frame time, and dropped frames per scene, plus the boot timings.
// Lower is better for everything except fps.

import { readFileSync } from 'node:fs';

const [aPath, bPath] = process.argv.slice(2);
if (!aPath || !bPath) {
	console.error('usage: node scripts/bench-compare.mjs <before.json> <after.json>');
	process.exit(1);
}
const a = JSON.parse(readFileSync(aPath, 'utf8'));
const b = JSON.parse(readFileSync(bPath, 'utf8'));

const delta = (x, y, higherIsBetter = false) => {
	if (x == null || y == null) return '';
	if (x === 0) return y === 0 ? '0%' : '';
	const pct = ((y - x) / x) * 100;
	const better = higherIsBetter ? pct > 0 : pct < 0;
	const sign = pct > 0 ? '+' : '';
	return `${sign}${pct.toFixed(0)}%${Math.abs(pct) >= 5 ? (better ? ' ✓' : ' ✗') : ''}`;
};
const cell = (x, y, higherIsBetter) => `${x ?? '–'} → ${y ?? '–'} (${delta(x, y, higherIsBetter)})`;

const sameDevice = a.renderer?.gpu === b.renderer?.gpu;
console.log(`**Phaser ${a.phaser} → ${b.phaser}** · ${b.label || 'device'}`);
console.log(
	`GPU: ${b.renderer?.gpu || 'unknown'} (${b.renderer?.api}) · canvas ${b.renderer?.canvasPx} · DPR ${b.devicePixelRatio} · quality ${b.graphicsQuality}`,
);
if (!sameDevice) console.log(`\n> Note: these runs are on different GPUs (${a.renderer?.gpu} vs ${b.renderer?.gpu}).`);
if (a.graphicsQuality !== b.graphicsQuality)
	console.log(
		`\n> Note: Graphics Quality differs (${a.graphicsQuality} vs ${b.graphicsQuality}); set it the same before comparing.`,
	);
if (a.renderer?.api !== b.renderer?.api)
	console.log(`\n> Note: renderer changed: ${a.renderer?.api} → ${b.renderer?.api}.`);
console.log('');
console.log('| Scene | fps | p95 ms | p99 ms | frames > 25 ms |');
console.log('|---|---|---|---|---|');
const bScenes = new Map(b.scenes.map((s) => [s.id, s]));
for (const s of a.scenes) {
	const t = bScenes.get(s.id);
	if (!t) continue;
	const drops = (x) => (x.frames ? `${((x.over25 / x.frames) * 100).toFixed(1)}%` : '–');
	console.log(
		`| ${s.id} | ${cell(s.fps, t.fps, true)} | ${cell(s.p95, t.p95)} | ${cell(s.p99, t.p99)} | ${drops(s)} → ${drops(t)} |`,
	);
}
console.log('');
console.log('| Boot | ms |');
console.log('|---|---|');
for (const k of ['textureBakeMs', 'createMs', 'bootToCreateMs', 'pageToWorldMs']) {
	console.log(`| ${k} | ${cell(a.boot?.[k], b.boot?.[k])} |`);
}
