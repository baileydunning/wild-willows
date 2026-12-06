import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { LessonRunner } from '../../src/ui/Lesson';

// The lesson runner (src/ui/Lesson.tsx), rendered. It never grades: a choice
// explains whatever was picked and marks the best fit, a sort shows where each
// item belongs, and the player always gets to the end.

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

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
		click(byText('Raccoon')); // not the best fit, and that is fine
		expect(byText('Next').disabled).toBe(false);
		expect(host.textContent).toContain('small human hand'); // why the raccoon does not fit
		expect(host.textContent).toContain('pulled in'); // and why the bobcat does
		expect(byText('Bobcat').textContent).toContain('Best fit');
	});

	it('walks a sort: Check waits for every item, then shows where each belongs', () => {
		act(() => root.render(<LessonRunner id="caching-diorama" onFinish={() => {}} />));
		click(byText('Next'));
		const rows = Array.from(host.querySelectorAll('.lesson-sort li'));
		expect(byText('Check').disabled).toBe(true);
		// put every animal in the first group, including the chipmunk, which does not belong there
		for (const row of rows) click(row.querySelector<HTMLButtonElement>('.lesson-bins button')!);
		click(byText('Check'));
		expect(host.querySelectorAll('.lesson-sort li.right').length).toBe(2);
		expect(host.textContent).toContain('Belongs in: One big store in its burrow');
		expect(byText('Next').disabled).toBe(false);
	});

	it('ends on the takeaway and its sources, and Finish reports back', () => {
		const onFinish = vi.fn();
		act(() => root.render(<LessonRunner id="research-desk" onFinish={onFinish} />));
		click(byText('Next'));
		click(byText('Not enough yet'));
		click(byText('Next'));
		click(byText('Next'));
		expect(host.textContent).toContain('Good surveys repeat');
		expect(host.querySelector('a')?.getAttribute('href')).toBe('https://www.nps.gov/');
		click(byText('Finish'));
		expect(onFinish).toHaveBeenCalledTimes(1);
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
