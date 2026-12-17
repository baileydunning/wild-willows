// Type shims for Phaser 4 (no runtime code).
//
// Graphics.fillPoints is typed to take `Phaser.Math.Vector2[]` since v4, but it
// only ever reads `.x` and `.y` from each point (src/gameobjects/graphics/
// Graphics.js: moveTo(points[0].x, points[0].y), then lineTo per point). Every
// sprite in sprites/ passes plain `{ x, y }` literals, which is what v3 typed
// it as and what the code has always done, so this overload lets them keep
// doing that instead of allocating a Vector2 per vertex at boot. Drop it if a
// later Phaser starts calling Vector2 methods on these points.
declare namespace Phaser.GameObjects {
	interface Graphics {
		fillPoints(
			points: Phaser.Types.Math.Vector2Like[],
			closeShape?: boolean,
			closePath?: boolean,
			endIndex?: number,
		): this;
	}
}
