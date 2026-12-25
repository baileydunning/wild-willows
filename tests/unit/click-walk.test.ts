import { describe, expect, it, vi } from 'vitest';
import { ClickWalk, WALK_STUCK_MS } from '../../src/game/clickWalk';

// The rules of a click-to-move walk (src/game/clickWalk.ts): when it ends, what
// it still does at the end, and what it must forget.

const open = () => false;

describe('arriving', () => {
	it('heads for the spot and stops on it', () => {
		const w = new ClickWalk();
		w.start({ x: 100, y: 0, click: 1 });
		expect(w.steer(0, 0, false)).toEqual({ vx: 1, vy: 0 });
		expect(w.steer(96, 0, false)).toBeNull();
		expect(w.target).toBeNull();
	});

	it('runs its action once, after the walk is over', () => {
		const w = new ClickWalk();
		const seen: unknown[] = [];
		w.start({ x: 100, y: 0, click: 1, arrived: () => true, onArrive: () => seen.push(w.target) });
		w.steer(0, 0, false);
		w.steer(0, 0, false);
		expect(seen).toEqual([null]);
	});

	it('leaves a walk its own action started alone', () => {
		const w = new ClickWalk();
		w.start({ x: 1, y: 0, click: 1, onArrive: () => w.start({ x: 500, y: 0, click: 1 }) });
		w.steer(0, 0, false);
		expect(w.target?.x).toBe(500);
	});
});

describe('being interrupted', () => {
	it('drops the walk and its action, even on the frame it would have arrived', () => {
		const act = vi.fn();
		const ended = vi.fn();
		const w = new ClickWalk(ended);
		w.start({ x: 0, y: 0, click: 1, arrived: () => true, onArrive: act });
		expect(w.steer(0, 0, true)).toBeNull();
		w.steer(0, 0, false);
		expect(act).not.toHaveBeenCalled();
		expect(ended).toHaveBeenCalledTimes(1);
	});

	it('a later click ends it, the click that started it does not', () => {
		const w = new ClickWalk();
		w.start({ x: 100, y: 0, click: 1 });
		w.clicked(1);
		expect(w.target).not.toBeNull();
		w.clicked(2);
		expect(w.target).toBeNull();
	});

	it('a new target replaces the old action', () => {
		const old = vi.fn();
		const w = new ClickWalk();
		w.start({ x: 0, y: 0, click: 1, onArrive: old });
		w.start({ x: 0, y: 0, click: 2 });
		w.steer(0, 0, false);
		expect(old).not.toHaveBeenCalled();
	});

	it('cancelAction leaves a plain stroll walking', () => {
		const w = new ClickWalk();
		w.start({ x: 100, y: 0, click: 1 });
		w.cancelAction();
		expect(w.target).not.toBeNull();
		w.start({ x: 100, y: 0, click: 2, onArrive: () => {} });
		w.cancelAction();
		expect(w.target).toBeNull();
	});
});

describe('something in the way', () => {
	it('gives up after a moment, says why, and never runs the action', () => {
		const act = vi.fn();
		const w = new ClickWalk();
		w.start({ x: 100, y: 0, click: 1, onArrive: act, stuckToast: 'closer' });
		expect(w.stepped(false, WALK_STUCK_MS)).toBeUndefined();
		expect(w.stepped(false, 1)).toBe('closer');
		expect(w.target).toBeNull();
		expect(act).not.toHaveBeenCalled();
	});

	it('starts the wait again after progress, a cancel, or a new target', () => {
		const w = new ClickWalk();
		const far = { x: 100, y: 0, click: 1 };
		const nearlyStuck = () => w.stepped(false, WALK_STUCK_MS - 1);
		w.start(far);
		nearlyStuck();
		w.stepped(true, 16);
		nearlyStuck();
		expect(w.target).not.toBeNull();
		w.start(far);
		nearlyStuck();
		expect(w.target).not.toBeNull();
		w.cancel();
		w.start(far);
		nearlyStuck();
		expect(w.target).not.toBeNull();
	});

	it('does not overshoot the spot, or snap onto one that cannot be stood on', () => {
		const w = new ClickWalk();
		w.start({ x: 10, y: 0, click: 1 });
		expect(w.limitStep(0, 0, 30, 0, open)).toEqual({ x: 10, y: 0 });
		expect(w.limitStep(0, 0, 5, 0, open)).toEqual({ x: 5, y: 0 });
		expect(w.limitStep(0, 0, 30, 0, () => true)).toEqual({ x: 30, y: 0 });
	});
});
