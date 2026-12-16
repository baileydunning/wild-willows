import { defineConfig, devices } from '@playwright/test';

// E2E suites, BOTH driving the production web build served by `vite preview`
// (Harper is endpoints-only — it serves no static files):
//
//  • solo  — the app nudged into offline solo mode (no backend). Fast +
//            hermetic, so it runs on every PR.
//  • i18n  — the same build with the interface language switched.
//
// Run one suite:  npx playwright test --project=solo
const PREVIEW_URL = process.env.PREVIEW_URL || 'http://localhost:4173';

export default defineConfig({
	testDir: './tests/e2e',
	timeout: 60_000,
	expect: { timeout: 15_000 },
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',

	projects: [
		{
			name: 'solo',
			// solo.spec.ts plus the offline UI regressions (button-hover.spec.ts) and
			// controller play (controller.spec.ts), the opening tutorial played
			// through with each input (tutorial.spec.ts), and the dogs and journal
			// sections played end to end (dogs-journal.spec.ts) — all against the same
			// hermetic, backend-free preview.
			testMatch: /(solo|button-hover|journal-overflow|controller|tutorial|dogs-journal|stations-inside)\.spec\.ts/,
			use: { ...devices['Desktop Chrome'], baseURL: PREVIEW_URL },
		},
		{
			// The language sweep: the same offline preview, booted in English,
			// Spanish, and plain-language mode, checking that every string in the
			// interface actually resolved and fits. Its own project so it can be run
			// (and re-run) alone from .github/workflows/i18n.yml without dragging the
			// rest of the solo suite along — `npx playwright test --project=i18n`.
			name: 'i18n',
			testMatch: /i18n-render\.spec\.ts/,
			use: { ...devices['Desktop Chrome'], baseURL: PREVIEW_URL },
		},
		{
			// Screenshots of the fixed renderer-bench scenes (src/benchScenes.ts)
			// against stored baselines, for the Phaser upgrade. Not part of CI: the
			// baselines belong to the machine that took them. `npm run test:visual`.
			name: 'visual',
			testMatch: /visual\.spec\.ts/,
			use: { ...devices['Desktop Chrome'], baseURL: PREVIEW_URL },
		},
		{
			// Rebuilds the save the visual and bench specs import
			// (tests/fixtures/bench-world.wildwillows.json). `npm run bench:fixture`.
			name: 'bench-fixture',
			testMatch: /bench-fixture\.spec\.ts/,
			use: { ...devices['Desktop Chrome'], baseURL: PREVIEW_URL },
		},
		// The renderer benchmark (src/bench.ts), saved to bench-results/.
		// `npm run bench` runs the real machine; the -sim profiles approximate
		// weaker ones on the same machine (`npm run bench:sim`). They are for
		// comparing Phaser versions under the same handicap, not for predicting a
		// device's real fps: Chrome can slow the CPU but not the GPU, so only
		// `bench-no-gpu` (software rendering, what a Chromebook with a blocklisted
		// GPU runs) stresses the GPU side.
		...(
			[
				['bench', {}, 1, []],
				['bench-chromebook-sim', { width: 1366, height: 768 }, 6, []],
				['bench-deck-sim', { width: 1280, height: 800 }, 2, []],
				['bench-no-gpu', {}, 1, ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']],
			] as const
		).map(([name, viewport, cpuThrottle, extraArgs]) => ({
			name,
			testMatch: /\/bench\.spec\.ts/,
			metadata: { cpuThrottle },
			use: {
				...devices['Desktop Chrome'],
				...(viewport.width ? { viewport } : {}),
				baseURL: PREVIEW_URL,
				// Uncapped: with vsync on, any machine fast enough just reports the
				// display's refresh rate (120 fps on a ProMotion Mac) and the
				// before/after would read identical however much faster v4 is.
				launchOptions: { args: ['--disable-gpu-vsync', '--disable-frame-rate-limit', ...extraArgs] },
			},
		})),
	],

	// Both suites are served by `vite preview`. SKIP_PREVIEW=1 opts out if you're
	// already running a preview server yourself.
	webServer: process.env.SKIP_PREVIEW
		? undefined
		: {
				command: 'npm run build:web && npx vite preview --port 4173 --strictPort',
				url: PREVIEW_URL,
				timeout: 180_000,
				reuseExistingServer: !process.env.CI,
			},
});
