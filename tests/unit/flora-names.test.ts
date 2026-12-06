import { describe, it, expect } from 'vitest';
import objects from '../../data/habitat-objects.json';
import es from '../../src/i18n/es/content.json';

// Plants carry real species names (the journal's Flora section teaches them).
// The generic six were renamed in place: same ids, so every save keeps them,
// new names and descriptions. Two plants with one name would be one name on
// screen for two different things, which is how "Desert Brush" nearly became a
// second Creosote Bush.

const plants = (objects as any).records.filter((o: any) => o.plantable);
const esName = (id: string) => (es as any).content.habitatObject?.[id]?.name;

describe('plant names', () => {
	it('gives the six generic plants their species names', () => {
		const names = Object.fromEntries(plants.map((o: any) => [o.id, o.name]));
		expect(names).toMatchObject({
			'wildflower-patch': 'Blanket Flower',
			'berry-bush': 'Serviceberry',
			'cactus-patch': 'Hedgehog Cactus',
			'desert-brush': 'Brittlebush',
			'alpine-wildflower-patch': 'Alpine Forget-me-not',
			'beach-shrub': 'Coyote Brush',
		});
	});

	it('never gives two plants the same name, in English or Spanish', () => {
		const dupes = (list: string[]) => list.filter((n, i) => list.indexOf(n) !== i);
		expect(dupes(plants.map((o: any) => o.name.toLowerCase()))).toEqual([]);
		expect(dupes(plants.map((o: any) => (esName(o.id) || o.name).toLowerCase()))).toEqual([]);
	});

	it('describes every plant in both languages', () => {
		for (const o of plants) {
			expect(o.description, o.id).toBeTruthy();
			expect((es as any).content.habitatObject?.[o.id]?.description, o.id).toBeTruthy();
		}
	});
});
