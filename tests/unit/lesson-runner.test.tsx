import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { LessonRunner } from '../../src/ui/Lesson';

// The lesson runner (src/ui/Lesson.tsx), rendered. It never grades: a choice
// explains whatever was picked and marks the best fit, a sort deals one card at
// a time and puts each where it belongs, and the player always gets to the end.

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

// The sprite modules use Phaser only for its color helper.
vi.mock('phaser', () => ({
	default: { Display: { Color: { HexStringToColor: (h: string) => ({ color: parseInt(h.slice(1), 16) }) } } },
}));

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
	host = document.createElement('div');
	document.body.appendChild(host);
	root = createRoot(host);
});
afterEach(() => {
	act(() => root.unmount());
	host.remove();
	vi.useRealTimers();
});

const buttons = () => Array.from(host.querySelectorAll<HTMLButtonElement>('button'));
const byText = (text: string) => buttons().find((b) => b.textContent?.includes(text))!;
const click = (b: HTMLElement) => act(() => b.click());

describe('LessonRunner', () => {
	it('walks a choice: Next waits for a pick, then the reason and the best fit show', () => {
		act(() => root.render(<LessonRunner id="track-plate" onFinish={() => {}} />));
		expect(host.textContent).toContain('Reading a track');
		click(byText('Next'));
		expect(byText('Next').disabled).toBe(true);
		expect(host.querySelectorAll('.lesson-tile').length).toBe(3);
		expect(host.querySelector('.lesson-hero svg')).not.toBeNull(); // the print in the plate
		click(byText('Raccoon')); // not the best fit, and that is fine
		// the choices are the animals, never their prints: the print is the question
		expect(host.querySelectorAll('.lesson-tile svg').length).toBe(0);
		expect(byText('Next').disabled).toBe(false);
		expect(host.textContent).toContain('Not quite.');
		expect(host.textContent).toContain('small human hand'); // why the raccoon does not fit
		expect(host.textContent).toContain('pulled in'); // and why the bobcat does
		expect(byText('Bobcat').textContent).toContain('Best fit');
		expect(byText('Bobcat').classList.contains('fits')).toBe(true);
		expect(byText('Raccoon').classList.contains('miss')).toBe(true);
	});

	it('deals a sort one card at a time, and every card lands where it belongs', () => {
		vi.useFakeTimers();
		act(() => root.render(<LessonRunner id="caching-diorama" onFinish={() => {}} />));
		click(byText('Next'));
		expect(host.textContent).toContain('Card 1 of 3');
		expect(byText('Next').disabled).toBe(true);
		// every card into the first group, including the chipmunk, which does not belong there
		const deal = () => click(byText('Many small hiding spots'));
		const wait = () =>
			act(() => {
				vi.advanceTimersByTime(2000);
			});
		deal();
		wait();
		deal();
		wait();
		deal();
		expect(host.textContent).toContain('Belongs in: One big store in its burrow');
		wait();
		expect(host.querySelector('.lesson-card')).toBeNull();
		expect(host.textContent).toContain('All sorted.');
		expect(byText('One big store in its burrow').querySelectorAll('.lesson-group-chip').length).toBe(1);
		expect(byText('Many small hiding spots').querySelectorAll('.lesson-group-chip').length).toBe(2);
		expect(byText('Next').disabled).toBe(false);
	});

	it('ends on its last question: Finish there reports back, with no card after', () => {
		const onFinish = vi.fn();
		act(() => root.render(<LessonRunner id="research-desk" onFinish={onFinish} />));
		click(byText('Next'));
		click(byText('Not enough yet'));
		expect(host.textContent).toContain("That's it.");
		click(byText('Next'));
		// the last step: its button finishes the lesson
		expect(byText('Finish')).toBeTruthy();
		expect(buttons().some((b) => b.textContent === 'Next')).toBe(false);
		click(byText('Finish'));
		expect(onFinish).toHaveBeenCalledTimes(1);
		expect(host.textContent).not.toContain('Good surveys repeat'); // no takeaway card
	});

	it('can step back without losing an answer', () => {
		act(() => root.render(<LessonRunner id="track-plate" onFinish={() => {}} />));
		click(byText('Next'));
		click(byText('Bobcat'));
		click(byText('Next'));
		click(byText('Back'));
		expect(byText('Bobcat').getAttribute('aria-pressed')).toBe('true');
	});
});
