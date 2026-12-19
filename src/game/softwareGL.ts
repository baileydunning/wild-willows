// Software WebGL (SwiftShader, llvmpipe): detection and the two fixes for it.
//
// When Chrome has no usable GPU (blocklisted driver, hardware acceleration off,
// a virtual or remote desktop) it renders WebGL on the CPU with SwiftShader.
// Phaser 4 is much slower there than Phaser 3 was: in a standalone test, 500
// sprites ran at 35 fps on 3.90 and 12 fps on 4.3. Two causes, both pointed
// out by Phaser's author (photonstorm) on the Phaser Discord, Dec 2026:
//
//  1. Phaser 4 turns MSAA on by default (render.antialiasGL), which is very
//     expensive in software.
//  2. BatchHandlerQuad draws its quads in a way SwiftShader handles badly;
//     rebuilding its index buffer as plain TRIANGLES fixes that.
//
// Measured with SwiftShader (500 sprites on screen / plus 9,500 off screen):
//   3.90: 35 / 26 fps. 4.3: 12 / 3. 4.3 with both fixes: 55 / 43.
//
// Both are applied ONLY on a software renderer. On a real GPU MSAA is cheap and
// smooths the edges of live-drawn shapes, and the batch change makes no
// difference there, so real GPUs keep Phaser's stock path.

import type Phaser from 'phaser';

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

let cached: boolean | null = null;

/** True when WebGL in this browser is rendered on the CPU. Probes a throwaway
 *  context once (before Phaser boots) and releases it straight away. */
export function isSoftwareGL(): boolean {
	if (cached !== null) return cached;
	cached = false;
	try {
		const c = document.createElement('canvas');
		const gl = c.getContext('webgl2') || c.getContext('webgl');
		if (!gl) return cached;
		const dbg = gl.getExtension('WEBGL_debug_renderer_info');
		const name = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
		cached = SOFTWARE.test(name);
		gl.getExtension('WEBGL_lose_context')?.loseContext();
	} catch {
		/* no WebGL at all: Phaser will pick Canvas, nothing to fix */
	}
	return cached;
}

/** Rebuild the quad batch's index buffer as plain TRIANGLES (fix 2 above).
 *  Run from the game's postBoot callback. Reaches into renderer internals that
 *  Phaser's own author supplied this for; if a later Phaser renames them, it
 *  does nothing rather than throw. */
export function patchQuadBatchForSoftwareGL(game: Phaser.Game) {
	const renderer = game.renderer as any;
	if (!renderer?.gl || !renderer.renderNodes) return;
	const gl: WebGLRenderingContext = renderer.gl;
	try {
		// Add 'BatchHandlerTileSprite' here too if TileSprites or TilemapLayers
		// are ever used.
		for (const name of ['BatchHandlerQuad']) {
			const batch = renderer.renderNodes.getNode(name);
			if (!batch) continue;
			const instances: number = batch.instancesPerBatch;
			const buffer = new ArrayBuffer(instances * 6 * 2);
			const indices = new Uint16Array(buffer);
			let o = 0;
			for (let i = 0; i < instances; i++) {
				const base = i * 4;
				indices[o++] = base;
				indices[o++] = base + 2;
				indices[o++] = base + 1;
				indices[o++] = base + 1;
				indices[o++] = base + 2;
				indices[o++] = base + 3;
			}
			renderer.glWrapper.updateVAO({ vao: null });
			const oldBuffer = batch.indexBuffer;
			batch.topology = gl.TRIANGLES;
			batch.indexBuffer = renderer.createIndexBuffer(buffer, gl.STATIC_DRAW);
			batch.programManager.indexBuffer = batch.indexBuffer;
			batch.programManager.programs = {};
			renderer.deleteBuffer(oldBuffer);
		}
	} catch (e) {
		console.warn('[softwareGL] quad batch patch skipped', e);
	}
}
