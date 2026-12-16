// The renderer benchmark and the fixed scenes it (and the visual tests) run on.
//
// Built for the Phaser 3.90 -> 4.x migration: the same scenes, measured the same
// way, before and after, on the machines that matter (Steam Deck, school
// Chromebooks, a laptop). It runs inside the game, from the dev panel on a
// `bailey_test` save, so it works anywhere the game does: the browser build on a
// Chromebook, the AppImage on a Deck, Electron on a Mac. `npm run bench` drives
// the same code through Playwright on a real (headed) GPU.
//
// What it measures is deliberately engine-agnostic: requestAnimationFrame
// intervals and long tasks on the main thread, plus the boot marks set in
// PhaserGame.tsx and WorldScene.create. Nothing here reaches into Phaser's
// internals, so the numbers mean the same thing on v3 and v4.
//
// Every scene is built from dev actions with a FIXED populate seed, so each run
// lays out the same preserve (same trees, same lake, every object and animal),
// and the visual tests can compare screenshots of it across versions.

import Phaser from 'phaser';
import { api } from './api';
import { perfSnapshot } from './perf';
import { getPrefs } from './prefs';
import { stationArea } from './stations';
import { BENCH_SCENES, BENCH_SEED, BENCH_STORAGE_KEY, benchFileName, type BenchScene } from './benchScenes';

export { BENCH_SCENES, BENCH_SEED, BENCH_STORAGE_KEY, benchFileName } from './benchScenes';
export type { BenchScene, BenchPhase } from './benchScenes';

export interface BenchContext {
	changeArea: (area: string) => Promise<void>;
	refresh: () => Promise<void>;
	/** Current area, read fresh each time (the save moves under us). */
	currentArea: () => string | undefined;
	/** Close whatever card or panel would cover the canvas (a dog announcement,
	 *  the station intro), so nothing DOM sits over the world while it is measured. */
	quiet?: () => Promise<void>;
}

/** Time to let a scene come to rest before it is measured or photographed:
 *  the weather fade, the light tween and the camera follow all ease in. */
const SETTLE_MS = 3000;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const populated = new Set<string>();

/**
 * Put the world into one bench scene and wait for it to settle. Sets
 * `document.body.dataset.benchScene` to the scene id once it is ready, which is
 * what the visual tests wait on.
 */
export async function setupBenchScene(ctx: BenchContext, scene: BenchScene): Promise<void> {
	delete document.body.dataset.benchScene;
	// An area change restarts the scene; wait until the save says we are there
	// AND the new scene has finished create(), not just until changeArea resolves.
	const go = async (area: string) => {
		if (ctx.currentArea() === area) return;
		const before = performance.getEntriesByName('ww:scene-created', 'mark').length;
		await ctx.changeArea(area);
		const until = Date.now() + 20_000;
		while (
			Date.now() < until &&
			(ctx.currentArea() !== area || performance.getEntriesByName('ww:scene-created', 'mark').length <= before)
		)
			await sleep(100);
		if (ctx.currentArea() !== area) throw new Error(`could not reach ${area}`);
		await sleep(500);
	};
	if (scene.populate && !populated.has(scene.populate)) {
		await go(scene.populate);
		await api.dev('populate-biome', { area: scene.populate, seed: BENCH_SEED });
		populated.add(scene.populate);
		await ctx.refresh();
		await ctx.quiet?.();
	}
	await api.dev('set-weather', { value: { type: scene.weather, season: scene.season } });
	await api.dev('set-time', { value: scene.time });
	await ctx.refresh();
	// Walk in fresh, always through the same door. Entering an area is what
	// SNAPS the day/night tint and pre-fills the weather (installClocks in
	// WorldScene); changing them in place eases over ~15 s instead, which would be
	// measured and photographed mid-fade. And where the caretaker spawns depends
	// on the area they came from, so a fixed neighbour gives a fixed view.
	const hop = scene.area === 'meadow' ? stationArea('meadow') : 'meadow';
	await go(hop);
	await go(scene.area);
	await ctx.quiet?.();
	await sleep(SETTLE_MS);
	document.body.dataset.benchScene = scene.id;
}

export interface FrameStats {
	frames: number;
	seconds: number;
	fps: number;
	/** Frame interval percentiles, ms. */
	p50: number;
	p95: number;
	p99: number;
	max: number;
	/** Frames over 25 ms (a dropped frame at 60 Hz) and over 50 ms (a visible hitch). */
	over25: number;
	over50: number;
	longTasks: number;
	longTaskMs: number;
}

const pct = (sorted: number[], p: number) =>
	sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] : 0;
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Sample requestAnimationFrame intervals for `ms`, with long tasks alongside. */
export function sampleFrames(ms: number): Promise<FrameStats> {
	return new Promise((resolve) => {
		const deltas: number[] = [];
		let longTasks = 0;
		let longTaskMs = 0;
		let obs: PerformanceObserver | null = null;
		try {
			obs = new PerformanceObserver((list) => {
				for (const e of list.getEntries()) {
					longTasks++;
					longTaskMs += e.duration;
				}
			});
			obs.observe({ type: 'longtask', buffered: false });
		} catch {
			obs = null; // not in every engine; the frame numbers still stand
		}
		let start = 0;
		let last = 0;
		const tick = (t: number) => {
			if (!start) {
				start = last = t;
			} else {
				deltas.push(t - last);
				last = t;
			}
			if (t - start < ms) {
				requestAnimationFrame(tick);
				return;
			}
			obs?.disconnect();
			const sorted = [...deltas].sort((a, b) => a - b);
			const seconds = (last - start) / 1000;
			resolve({
				frames: deltas.length,
				seconds: r1(seconds),
				fps: r1(deltas.length / (seconds || 1)),
				p50: r1(pct(sorted, 50)),
				p95: r1(pct(sorted, 95)),
				p99: r1(pct(sorted, 99)),
				max: r1(sorted[sorted.length - 1] || 0),
				over25: deltas.filter((d) => d > 25).length,
				over50: deltas.filter((d) => d > 50).length,
				longTasks,
				longTaskMs: Math.round(longTaskMs),
			});
		};
		requestAnimationFrame(tick);
	});
}

/** Which context the game canvas holds, and the GPU behind it. Asking a canvas
 *  for the context type it already has returns that context; any other type
 *  returns null, so this never creates one. */
function rendererInfo() {
	const canvas = document.querySelector<HTMLCanvasElement>('.game-screen canvas:not(.confetti-canvas)');
	const out: Record<string, unknown> = {
		canvasPx: canvas ? `${canvas.width}x${canvas.height}` : null,
		canvasCss: canvas ? `${canvas.clientWidth}x${canvas.clientHeight}` : null,
	};
	if (!canvas) return { ...out, api: 'none' };
	for (const kind of ['webgl2', 'webgl'] as const) {
		const gl = canvas.getContext(kind) as WebGLRenderingContext | null;
		if (!gl) continue;
		const dbg = gl.getExtension('WEBGL_debug_renderer_info');
		return {
			...out,
			api: kind,
			vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
			gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
			maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE),
		};
	}
	return { ...out, api: 'canvas' };
}

/** Boot durations from the marks set in PhaserGame.tsx and WorldScene.create.
 *  The first of each is used: a scene restart sets them again. */
function bootTimings() {
	const at = (name: string) => performance.getEntriesByName(name, 'mark')[0]?.startTime;
	const boot = at('ww:phaser-boot');
	const create = at('ww:scene-create');
	const textures = at('ww:textures-baked');
	const created = at('ww:scene-created');
	const span = (a?: number, b?: number) => (a !== undefined && b !== undefined ? Math.round(b - a) : null);
	return {
		/** new Phaser.Game() to the scene's create() */
		bootToCreateMs: span(boot, create),
		/** Rasterizing every procedural sprite (installTextures). */
		textureBakeMs: span(create, textures),
		/** All of create(). */
		createMs: span(create, created),
		/** Page load to a running world. */
		pageToWorldMs: created !== undefined ? Math.round(created) : null,
	};
}

function heapMB(): number | null {
	const m = (performance as any).memory;
	return m ? Math.round(m.usedJSHeapSize / 1048576) : null;
}

export interface BenchResult {
	v: 1;
	when: string;
	phaser: string;
	label: string;
	userAgent: string;
	devicePixelRatio: number;
	screen: string;
	graphicsQuality: string;
	renderer: Record<string, unknown>;
	boot: ReturnType<typeof bootTimings>;
	scenes: (FrameStats & { id: string; heapMB: number | null; flushes: ReturnType<typeof perfSnapshot> })[];
}

/** Run every scene, measuring each for `measureMs`. */
export async function runBenchmark(
	ctx: BenchContext,
	opts: { measureMs?: number; label?: string; onScene?: (id: string, i: number, n: number) => void } = {},
): Promise<BenchResult> {
	const measureMs = opts.measureMs ?? 10_000;
	document.body.dataset.benchRunning = '1';
	try {
		const scenes: BenchResult['scenes'] = [];
		for (let i = 0; i < BENCH_SCENES.length; i++) {
			const scene = BENCH_SCENES[i];
			opts.onScene?.(scene.id, i, BENCH_SCENES.length);
			await setupBenchScene(ctx, scene);
			const stats = await sampleFrames(measureMs);
			scenes.push({ id: scene.id, ...stats, heapMB: heapMB(), flushes: perfSnapshot() });
		}
		const result: BenchResult = {
			v: 1,
			when: new Date().toISOString(),
			phaser: Phaser.VERSION,
			label: opts.label || '',
			userAgent: navigator.userAgent,
			devicePixelRatio: window.devicePixelRatio,
			screen: `${screen.width}x${screen.height}`,
			graphicsQuality: getPrefs().graphicsQuality,
			renderer: rendererInfo(),
			boot: bootTimings(),
			scenes,
		};
		try {
			localStorage.setItem(BENCH_STORAGE_KEY, JSON.stringify(result));
		} catch {
			/* storage off; the download below still carries it */
		}
		return result;
	} finally {
		delete document.body.dataset.benchRunning;
	}
}

export function lastBenchResult(): BenchResult | null {
	try {
		const raw = localStorage.getItem(BENCH_STORAGE_KEY);
		return raw ? (JSON.parse(raw) as BenchResult) : null;
	} catch {
		return null;
	}
}

export function downloadBenchResult(r: BenchResult) {
	const blob = new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' });
	const a = document.createElement('a');
	a.href = URL.createObjectURL(blob);
	a.download = benchFileName(r);
	document.body.appendChild(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
