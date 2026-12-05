import { describe, it, expect, beforeEach } from 'vitest';
import { freshWorld, appearance, type World } from './harness';

// New Game asks Guided or Quick Start. Guided starts the step-by-step tutorial at
// its first card; Quick Start starts past it (step 99, the tutorial's "done"),
// so every menu is open from the first frame and the contextual tips teach.

let w: World;

beforeEach(async () => {
	w = await freshWorld();
});

describe('onboarding choice', () => {
	it('Quick Start begins past the tutorial and records the choice', async () => {
		const a = await w.post('CreatePlayer', { name: 'Quinn', passcode: 'pw-quick', appearance, onboarding: 'quick' });
		expect(a.state.player.tutorialStep).toBe(99);
		expect(a.state.player.onboarding).toBe('quick');
	});

	it('Guided begins at the first card', async () => {
		const a = await w.post('CreatePlayer', { name: 'Gale', passcode: 'pw-guide', appearance, onboarding: 'guided' });
		expect(a.state.player.tutorialStep).toBe(0);
		expect(a.state.player.onboarding).toBe('guided');
	});

	// An older client sends nothing, and anything unexpected is treated the same:
	// the guided tutorial, which is what every save had before the choice existed.
	it('defaults to Guided when the field is missing or unknown', async () => {
		const none = await w.post('CreatePlayer', { name: 'Old', passcode: 'pw-old1', appearance });
		const odd = await w.post('CreatePlayer', { name: 'Odd', passcode: 'pw-odd1', appearance, onboarding: 'skip' });
		for (const r of [none, odd]) {
			expect(r.state.player.tutorialStep).toBe(0);
			expect(r.state.player.onboarding).toBe('guided');
		}
	});
});
