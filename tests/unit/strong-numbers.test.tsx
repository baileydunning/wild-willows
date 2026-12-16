import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { withStrongNumbers } from '../../src/ui/strongNumbers';

// Goal text bolds its counts so they read at a glance (playtest request:
// "25 animals across the preserve (10 now)").
describe('withStrongNumbers', () => {
	const html = (text: string) => renderToStaticMarkup(<>{withStrongNumbers(text)}</>);

	it('bolds every number and leaves the words alone', () => {
		expect(html('25 animals across the preserve (10 now)')).toBe(
			'<b class="num-strong">25</b> animals across the preserve (<b class="num-strong">10</b> now)',
		);
	});

	it('keeps a number with a separator or decimal together', () => {
		expect(html('Gather 1,200 seeds')).toBe('Gather <b class="num-strong">1,200</b> seeds');
		expect(html('2.5 tiles')).toBe('<b class="num-strong">2.5</b> tiles');
	});

	it('returns text with no digits unchanged', () => {
		expect(withStrongNumbers('Plant a flower')).toBe('Plant a flower');
	});
});
