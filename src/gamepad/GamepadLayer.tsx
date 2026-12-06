// Full controller support. Mounted once, inside GameProvider; renders nothing.
//
// Two modes, picked fresh every frame:
//
//  WORLD (no panel or popup open): the left stick walks and A does nearly
//  everything: interacts with what is beside you, or with a tool or an object
//  in hand, works the tile marked in front of you (the right stick moves the
//  mark). L1/R1 change tools, L2/R2 zoom, Y opens the journal, X crafting,
//  Menu Tools & Upgrades, d-pad ↑ the map and ↓ folds the goal board.
//
//  MOUSE MODE (R3 toggles it, anywhere): either stick moves a drawn pointer,
//  A clicks, the d-pad scrolls, B backs out (src/gamepad/mouseMode.ts).
//
//  L3 claims a finished goal's reward.
//
//  View (the two-boxes button) jumps the focus ring up to the menu bar.
//
//  MENUS (a panel, popup, dialog or the title screen is up, or the HUD is in
//  focus mode): the d-pad / left stick move a focus ring between controls, A
//  presses, B backs out, L1/R1 move between menus, L2/R2 switch tabs inside
//  one and the right stick scrolls.
//
// B closes things by dispatching Escape, so it runs App's one close chain and
// can never disagree with the keyboard about what closes first.

import { useEffect, useRef } from 'react';
import { bridge } from '../game/bridge';
import { useGame } from '../state';
import { t } from '../i18n';
import {
	clickAtCursor,
	cursorShown,
	driveCursor,
	flashCursor,
	moveCursorTo,
	placeCursorForMouseMode,
	scrollAtCursor,
	showCursor,
} from './cursor';
import { mouseModeOn, setMouseMode } from './mouseMode';
import { closeMenu, currentMenu, openMenu, stepMenu, type MenuId } from './menus';
import { journalNav } from '../ui/journalNav';
import { LIVE_JOURNAL_SECTIONS } from '../ui/journalSections';

/**
 * Stepping into the journal from a neighbouring menu with L1/R1 lands on the
 * section nearest the side you came from: its first section going forward, its
 * last coming back. So holding one direction walks every section of the
 * journal in order on the way through.
 */
function enterMenuAt(id: MenuId, sign: number) {
	if (id !== 'journal') return;
	journalNav.openSection(sign > 0 ? LIVE_JOURNAL_SECTIONS[0] : LIVE_JOURNAL_SECTIONS[LIVE_JOURNAL_SECTIONS.length - 1]);
}
import {
	activeSurface,
	adjustControl,
	clearRing,
	closeSurface,
	cycleTabs,
	stepSections,
	ensureRing,
	inHudMode,
	isTextField,
	moveRing,
	dpadScrolls,
	scrollStep,
	refreshAutoRing,
	ringed,
	scrollSurface,
	setHudMode,
	type Dir,
} from './nav';
import { BTN, getInputMode, pollPads, subscribePad } from './pad';
import { closeKeyboard, keyboardActions, openKeyboard } from '../ui/OnScreenKeyboard';
import { openSelectPicker } from '../ui/SelectPicker';

function keyEventInit(key: string): KeyboardEventInit {
	let code = '';
	if (key === ' ') code = 'Space';
	else if (/^[a-z]$/i.test(key)) code = `Key${key.toUpperCase()}`;
	else if (/^[0-9]$/.test(key)) code = `Digit${key}`;
	else code = key; // Escape, Tab, ArrowUp, …
	return { key, code, bubbles: true, cancelable: true };
}

/** Dispatch a key press on window, where every game shortcut listens. */
function pressKey(key: string) {
	window.dispatchEvent(new KeyboardEvent('keydown', keyEventInit(key)));
	window.dispatchEvent(new KeyboardEvent('keyup', keyEventInit(key)));
}

/** Write the stick into the shared vector in place: Phaser reads it every
 *  frame, and this runs every frame, so no fresh object each time. */
function setPad(x: number, y: number) {
	const p = bridge.shared.pad;
	p.x = x;
	p.y = y;
}

function activate(el: HTMLElement) {
	if (isTextField(el)) {
		openKeyboard(el);
		return;
	}
	if (el.tagName === 'SELECT') {
		openSelectPicker(el as HTMLSelectElement); // A opens the list; nothing changes until you pick
		return;
	}
	if (el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'range') return; // ← → adjusts
	el.click();
}

/** Step a toolbelt sub-picker (brush sizes, paint swatches) left or right. */
function stepPicker(selector: string, sign: number): boolean {
	const opts = Array.from(document.querySelectorAll<HTMLElement>(selector));
	if (opts.length < 2) return false;
	const i = Math.max(
		0,
		opts.findIndex((o) => o.classList.contains('on')),
	);
	opts[(i + sign + opts.length) % opts.length].click();
	return true;
}

export function GamepadLayer() {
	const game = useGame();
	const gameRef = useRef(game);
	useEffect(() => {
		gameRef.current = game;
	}, [game]);

	useEffect(() => {
		let raf = 0;
		let last = 0;
		let lastSurface: HTMLElement | null = null;
		let lastEnsure = 0;
		const sweepHeld = new Set<string>();

		const releaseSweep = () => {
			for (const k of sweepHeld) window.dispatchEvent(new KeyboardEvent('keyup', keyEventInit(k)));
			sweepHeld.clear();
		};
		const setSweep = (want: Set<string>) => {
			for (const k of sweepHeld)
				if (!want.has(k)) {
					window.dispatchEvent(new KeyboardEvent('keyup', keyEventInit(k)));
					sweepHeld.delete(k);
				}
			for (const k of want)
				if (!sweepHeld.has(k)) {
					window.dispatchEvent(new KeyboardEvent('keydown', keyEventInit(k)));
					sweepHeld.add(k);
				}
		};

		// Park the (invisible) pointer on the scene's aim tile, so the placement
		// ghost, the dig/water marker and any click all land there.
		const aimCursor = () => {
			const p = bridge.shared.playerScreen;
			const canvas = document.querySelector('.game-screen canvas') as HTMLCanvasElement | null;
			if (!p || !canvas) return;
			const r = canvas.getBoundingClientRect();
			const sx = r.width / (canvas.width || r.width);
			const sy = r.height / (canvas.height || r.height);
			moveCursorTo(r.left + p.aimX * sx, r.top + p.aimY * sy);
		};
		// The right stick steps the aim tile around the caretaker, one tile per
		// push and repeating while held, like moving through a grid.
		const aimHeld = { dir: '', since: 0, last: 0 };
		const stepAim = (rx: number, ry: number, now: number) => {
			const mag = Math.hypot(rx, ry);
			if (mag < 0.5) {
				aimHeld.dir = '';
				return;
			}
			const x = Math.abs(rx) > 0.38 * mag ? Math.sign(rx) : 0;
			const y = Math.abs(ry) > 0.38 * mag ? Math.sign(ry) : 0;
			const dir = `${x},${y}`;
			if (dir !== aimHeld.dir) {
				aimHeld.dir = dir;
				aimHeld.since = now;
				aimHeld.last = now;
			} else if (now - aimHeld.since < 320 || now - aimHeld.last < 150) return;
			else aimHeld.last = now;
			bridge.emit('pad-aim', { x, y });
		};

		const cycleTool = (sign: number) => {
			const g = gameRef.current;
			const st = g.state;
			if (!st) return;
			const tools = ['basket', 'shovel', 'watering-can'];
			if (st.player.area === 'home' && st.player.home?.styleLocked) tools.push('paint');
			// the toolbelt isn't handed over until its tutorial step
			if (!document.querySelector('.toolbelt')) return;
			const i = Math.max(0, tools.indexOf(g.selectedTool));
			g.setSelectedTool(tools[(i + sign + tools.length) % tools.length]);
		};

		const back = (surface: HTMLElement) => {
			const active = document.activeElement as HTMLElement | null;
			if (active && (isTextField(active) || active.tagName === 'SELECT')) active.blur();
			if (inHudMode() && surface.classList.contains('ui-layer')) {
				setHudMode(false);
				return;
			}
			if (document.querySelector('.game-screen') || surface.closest('.game-screen')) {
				pressKey('Escape');
				return;
			}
			if (!closeSurface(surface)) pressKey('Escape');
		};

		const menus = () => {
			const g = gameRef.current;
			return { panel: g.panel, helpOpen: g.helpOpen, setPanel: g.setPanel, setHelpOpen: g.setHelpOpen };
		};

		// L3: claim the first finished goal on the board, the same as pressing its
		// Claim button (or the keyboard's claim key). Says so when nothing is ready.
		const claimReward = () => {
			const g = gameRef.current;
			const ready = (g.state?.dailyTasks?.tasks || []).find(
				(task) => !task.claimed && !task.pinned && task.progress >= task.target,
			);
			if (ready) void g.claimTask(ready.id);
			else g.notify(t('app.padHints.nothingToClaim'), 'info');
		};

		// View: jump up to the HUD. The focus ring lands on the menu bar (and can
		// move on to the goal board and its Claim buttons); A opens, B or View
		// again comes back down to walking.
		const enterHud = () => {
			const toggle = document.querySelector<HTMLElement>('.hud-top-right.nav-collapsed .nav-toggle');
			toggle?.click(); // unfold a tucked-away menu bar first
			setHudMode(true);
			clearRing();
			lastSurface = null;
		};

		const frame = (now: number) => {
			raf = requestAnimationFrame(frame);
			const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
			last = now;
			const f = pollPads(now);
			if (!f.connected) {
				setPad(0, 0);
				if (cursorShown()) showCursor(false);
				// A Steam Deck starts in controller mode, and the browser hides its
				// pad until a button is pressed: show the ring anyway, so the very
				// first screen already says what A will press.
				const s0 = getInputMode() === 'pad' ? activeSurface() : null;
				if (s0) {
					if (s0 !== lastSurface) {
						clearRing();
						lastSurface = s0;
					}
					if (now - lastEnsure > 150) {
						lastEnsure = now;
						if (!ringed()) ensureRing(s0);
						else refreshAutoRing(s0);
					}
				}
				return;
			}
			const padMode = getInputMode() === 'pad';
			const inGame = !!document.querySelector('.game-screen');
			if (!inGame && inHudMode()) setHudMode(false);
			const surface = activeSurface();

			// ------------------------------------------------------- mouse mode
			// R3 (pressing the right stick in) switches between walking (and the
			// focus ring) and a drawn mouse pointer, anywhere: in the world, in a
			// menu, on the title screen.
			if (f.pressed.has(BTN.RS)) {
				if (mouseModeOn()) {
					setMouseMode(false);
					showCursor(false); // the world loop re-parks it, invisible, on the aim tile
					lastSurface = null; // menus put their focus ring back
				} else {
					setMouseMode(true);
					clearRing();
					if (inHudMode()) setHudMode(false);
					releaseSweep();
					placeCursorForMouseMode();
					showCursor(true, true);
				}
			}
			if (mouseModeOn()) {
				setPad(0, 0); // the stick drives the pointer, not the caretaker
				showCursor(true, true);
				// Either stick moves it (whichever is pushed further); the d-pad
				// scrolls what is under it.
				const useLeft = Math.hypot(f.left.x, f.left.y) >= Math.hypot(f.right.x, f.right.y);
				const st = useLeft ? f.left : f.right;
				driveCursor(st.x, st.y, dt);
				if (f.down.has(BTN.DOWN)) scrollAtCursor(700 * dt);
				if (f.down.has(BTN.UP)) scrollAtCursor(-700 * dt);
				if (f.pressed.has(BTN.A)) {
					flashCursor();
					clickAtCursor(false);
				}
				if (f.pressed.has(BTN.B)) {
					if (surface) back(surface);
					else if (bridge.shared.placing) bridge.emit('pad-cancel');
					else pressKey('Escape');
				}
				// The shortcuts work the same as when walking.
				const inMenuM = inGame && !!currentMenu(menus());
				if (f.pressed.has(BTN.LB)) {
					if (inMenuM) stepMenu(menus(), -1);
					else if (!surface) cycleTool(-1);
				}
				if (f.pressed.has(BTN.RB)) {
					if (inMenuM) stepMenu(menus(), 1);
					else if (!surface) cycleTool(1);
				}
				if (inGame && (!surface || inMenuM)) {
					if (f.pressed.has(BTN.X)) openMenu(menus(), 'crafting');
					if (f.pressed.has(BTN.Y)) openMenu(menus(), 'journal');
					if (f.pressed.has(BTN.MENU)) {
						if (inMenuM) closeMenu(menus());
						else openMenu(menus(), 'tools');
					}
				}
				if (inGame && f.pressed.has(BTN.LS)) claimReward();
				if (inGame && !surface && f.pressed.has(BTN.VIEW)) {
					setMouseMode(false);
					showCursor(false);
					enterHud();
				}
				if (!surface) {
					if (f.pressed.has(BTN.RT)) bridge.emit('pad-zoom', 1);
					if (f.pressed.has(BTN.LT)) bridge.emit('pad-zoom', -1);
				}
				return;
			}

			// ------------------------------------------------------------ menus
			if (surface) {
				setPad(0, 0);
				if (cursorShown()) showCursor(false);
				if (surface !== lastSurface) {
					releaseSweep();
					clearRing();
					lastSurface = surface;
					lastEnsure = 0;
				}
				const hadRing = !!ringed();
				if (padMode && now - lastEnsure > 150) {
					lastEnsure = now;
					if (!hadRing) ensureRing(surface);
					else refreshAutoRing(surface);
				}
				const sweep = !!surface.querySelector('[data-pad-sweep]');
				if (sweep) {
					const want = new Set<string>();
					if (f.left.x > 0.35) want.add('ArrowRight');
					if (f.left.x < -0.35) want.add('ArrowLeft');
					if (f.left.y > 0.35) want.add('ArrowDown');
					if (f.left.y < -0.35) want.add('ArrowUp');
					setSweep(want);
				} else if (sweepHeld.size) releaseSweep();

				const nav: Dir | null = sweep ? f.dpadNav : f.nav;
				if (nav) {
					const cur = ringed();
					// In a menu that scrolls, d-pad ↑↓ scrolls it; the left stick picks.
					if (f.dpadNav && (nav === 'up' || nav === 'down') && dpadScrolls(surface)) scrollStep(surface, nav);
					else if (!(cur && surface.contains(cur) && adjustControl(cur, nav))) moveRing(surface, nav);
				}
				// The on-screen keyboard: A types the key under the ring (below), and
				// the face buttons are its shortcuts. B closes it, keeping the text.
				if (surface.hasAttribute('data-pad-keyboard')) {
					if (f.pressed.has(BTN.X)) keyboardActions.backspace();
					if (f.pressed.has(BTN.Y)) keyboardActions.space();
					if (f.pressed.has(BTN.LB)) keyboardActions.shift();
					if (f.pressed.has(BTN.RB)) keyboardActions.symbols();
					if (f.pressed.has(BTN.B) || f.pressed.has(BTN.MENU)) closeKeyboard();
					if (f.pressed.has(BTN.A)) {
						const cur = ringed();
						if (cur && hadRing) cur.click();
						else ensureRing(surface);
					}
					return;
				}
				if (f.pressed.has(BTN.A)) {
					// With no ring showing yet (first press, or just back from the
					// mouse), A only reveals the ring: pressing something you could
					// not see was selected is worse than one extra press.
					const cur = ringed();
					if (cur && hadRing) activate(cur);
					else ensureRing(surface);
				}
				if (f.pressed.has(BTN.B)) back(surface);
				if (f.pressed.has(BTN.VIEW) && inHudMode() && surface.classList.contains('ui-layer')) setHudMode(false);
				// L1/R1 move between the game's menus (journal → achievements → …);
				// L2/R2 switch the tabs inside one. A popup that isn't one of those
				// menus (a chest, an animal card) keeps L1/R1 for its tabs.
				// A menu with sections of its own (the journal) takes L1/R1 through
				// those first, then hands on to the next menu at either end.
				const inMenu = inGame && !!currentMenu(menus());
				const bump = (sign: number) => inMenu && (stepSections(surface, sign) || stepMenu(menus(), sign, enterMenuAt));
				if (f.pressed.has(BTN.LB) && !bump(-1)) cycleTabs(surface, -1);
				if (f.pressed.has(BTN.RB) && !bump(1)) cycleTabs(surface, 1);
				if (f.pressed.has(BTN.LT)) cycleTabs(surface, -1);
				if (f.pressed.has(BTN.RT)) cycleTabs(surface, 1);
				if (Math.abs(f.right.y) > 0) scrollSurface(surface, f.right.y * 1100 * dt);
				if (f.pressed.has(BTN.MENU)) {
					if (inHudMode() && surface.classList.contains('ui-layer')) setHudMode(false);
					else if (inMenu) closeMenu(menus());
					else if (inGame) pressKey('Escape');
				}
				// Face-button shortcuts still jump straight between the game's menus.
				if (inMenu) {
					if (f.pressed.has(BTN.X)) openMenu(menus(), 'crafting');
					if (f.pressed.has(BTN.Y)) openMenu(menus(), 'journal');
				}
				return;
			}

			// ------------------------------------------------------------ world
			if (lastSurface) {
				releaseSweep();
				clearRing();
				const a = document.activeElement as HTMLElement | null;
				if (a && a !== document.body) a.blur(); // don't leave focus on a closed panel
				lastSurface = null;
			}
			setPad(f.left.x, f.left.y);
			const g = gameRef.current;
			const placing = bridge.shared.placing;
			// On a controller the pointer is never drawn: it sits on the aim tile.
			if (padMode && !cursorShown()) showCursor(true, false);
			else if (!padMode && cursorShown()) showCursor(false);
			if (padMode) {
				stepAim(f.right.x, f.right.y, now);
				aimCursor();
			}

			if (f.pressed.has(BTN.A)) bridge.emit('pad-interact');
			// A hold (a dog's menu) needs to know when A comes back up.
			if (f.released.has(BTN.A)) bridge.emit('pad-interact-up');
			if (f.pressed.has(BTN.B)) {
				if (placing) bridge.emit('pad-cancel');
				else pressKey('Escape');
			}
			// X crafting, Y journal, ☰ Tools & Upgrades; L1/R1 reach the rest.
			// View (the two-boxes button) jumps up to the menu bar.
			if (f.pressed.has(BTN.X)) openMenu(menus(), 'crafting');
			if (f.pressed.has(BTN.Y)) openMenu(menus(), 'journal');
			if (f.pressed.has(BTN.MENU)) openMenu(menus(), 'tools');
			if (f.pressed.has(BTN.VIEW)) enterHud();
			// L3 (pressing the left stick in) claims a finished goal's reward.
			if (f.pressed.has(BTN.LS)) claimReward();
			if (f.pressed.has(BTN.LB)) cycleTool(-1);
			if (f.pressed.has(BTN.RB)) cycleTool(1);
			// D-pad ↓/↑: the tutorial card's Next / Back while it's showing; the
			// rest of the time ↑ opens the map and ↓ shows or hides the goal board.
			const tutorialNext = document.querySelector<HTMLElement>('[data-pad-next]');
			if (f.pressed.has(BTN.DOWN)) {
				if (tutorialNext) {
					if (!(tutorialNext as HTMLButtonElement).disabled) tutorialNext.click();
				} else pressKey('Tab'); // the goal board's own toggle (TasksWidget)
			}
			if (f.pressed.has(BTN.UP)) {
				if (tutorialNext) document.querySelector<HTMLElement>('[data-pad-prev]:not(:disabled)')?.click();
				else openMenu(menus(), 'biomes');
			}
			// The triggers zoom: R2 in, L2 out.
			if (f.pressed.has(BTN.RT)) bridge.emit('pad-zoom', 1);
			if (f.pressed.has(BTN.LT)) bridge.emit('pad-zoom', -1);
			for (const [btn, sign] of [
				[BTN.LEFT, -1],
				[BTN.RIGHT, 1],
			] as const) {
				if (!f.pressed.has(btn)) continue;
				if (placing) bridge.emit('pad-rotate', sign);
				else if (g.selectedTool === 'paint') stepPicker('.paint-palette .paint-swatch', sign);
				else stepPicker('.brush-sizes .brush-size', sign);
			}
		};
		raf = requestAnimationFrame(frame);

		// A, when the scene says it means "use this tile" (a tool or an object in
		// hand, or a placed item on the marked tile): click there, like a mouse.
		const offAimClick = bridge.on('pad-aim-click', () => {
			if (!cursorShown()) showCursor(true, false);
			aimCursor();
			clickAtCursor(false);
		});

		// Switching back to keyboard/mouse drops the ring and the virtual pointer.
		const unsub = subscribePad(() => {
			if (getInputMode() === 'kbm') {
				setMouseMode(false);
				clearRing();
				showCursor(false);
				if (inHudMode()) setHudMode(false);
			}
		});
		return () => {
			cancelAnimationFrame(raf);
			offAimClick();
			releaseSweep();
			unsub();
			showCursor(false);
			clearRing();
			bridge.shared.pad = { x: 0, y: 0 };
		};
	}, []);

	return null;
}
