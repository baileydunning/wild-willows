// Procedural placeholder art — every sprite in Wild Willows is generated at
// boot from simple shapes, so the game ships with zero asset files.
//
// This is the barrel the rest of the game imports from. The art itself lives in
// the modules below, grouped the way the game thinks about it: objects by biome,
// animals by taxon.

export { TEX_SCALE, INV_TEX_SCALE, PICKED, OUT } from './canvas';
export type { G, SpriteDef, SpriteSet } from './canvas';
export { makeBaseTextures } from './base';
export { spriteDataUri } from './svg';
export { CONN_N, CONN_E, CONN_S, CONN_W, connOf, ensureWaterTile } from './tiles';
export type { Conn } from './tiles';
export { PATH_SHAPES, ensurePathTile } from './objects/paths';
export { RUN_SHAPES, LIT_SHAPES, ensureRunTile } from './objects/lights';
export { makeNodeTextures, snapshotResourceIcons, snapshotObjectIcons } from './nodes';
export { makeObjectTextures, OBJECT_SPRITES, objectSpriteDataUri } from './objects';
export { PINWHEEL_POST, PINWHEEL_BLADES, PINWHEEL_HUB_DY, ensurePinwheelParts } from './objects';
export { EMBLEMS, emblemSpriteDataUri } from './emblems';
export { STORY_BOOKS, bookSpriteDataUri } from './books';
export { STATION_SPRITES, makeStationTexture, stationSpriteDataUri } from './stations';
export { DOG_PORTRAITS, DOG_SPRITES, dogPortraitDataUri, dogSpriteDataUri } from './dogs';
export { makePlayerTexture } from './player';
export {
	ANIMAL_SPRITES,
	makeAnimalTextures,
	ensureAnimalTexture,
	animalSpriteDataUri,
	animalTexture,
	animalScale,
} from './animals';
