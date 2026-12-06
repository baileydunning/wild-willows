/**
 * Dog names, kept on this device only (ARCHITECTURE.md, "Dog names never leave
 * the device"). A name is free text the player wrote, so it is never sent to the
 * server, never written to the save and never counted in metrics; the save holds
 * the breed alone (src/dogs.ts).
 *
 * The cost of that rule is that a name does not follow a save to another
 * device. There the dog answers to its breed's name until it is named again.
 *
 * Browser storage can be missing or throw (private windows, some embeds), so
 * every read and write is guarded, and names live in memory for the session
 * either way.
 */

export const DOG_NAME_MAX = 20;

const memory = new Map<string, string>();
const storageKey = (playerId: string, biome: string) => `wild-willows:dog-name:${playerId}:${biome}`;

/** Tidy a typed name: trimmed, inner spaces collapsed, at most DOG_NAME_MAX characters. */
export function cleanDogName(raw: string): string {
	return Array.from(raw.replace(/\s+/g, ' ').trim()).slice(0, DOG_NAME_MAX).join('').trim();
}

export function getDogName(playerId: string, biome: string): string | null {
	const key = storageKey(playerId, biome);
	if (memory.has(key)) return memory.get(key) || null;
	try {
		const stored = localStorage.getItem(key);
		if (stored) memory.set(key, stored);
		return stored || null;
	} catch {
		return null;
	}
}

/** Save a name. An empty name clears it, and the dog goes back to its breed's name. */
export function setDogName(playerId: string, biome: string, raw: string): string | null {
	const key = storageKey(playerId, biome);
	const name = cleanDogName(raw);
	if (name) memory.set(key, name);
	else memory.delete(key);
	try {
		if (name) localStorage.setItem(key, name);
		else localStorage.removeItem(key);
	} catch {
		/* memory still has it for this session */
	}
	return name || null;
}
