import { useEffect, useMemo, useRef, useState } from 'react';
import { bridge } from '../game/bridge';
import { useGame } from '../state';
import { isTypingTarget } from '../typing';
import { useI18n } from '../i18n/react';
import { useDraggable } from './useDraggable';
import { Icon } from './icons';
import { isTouchDevice } from './MobileControls';
import { DEMO } from '../demo';
import { hasKey } from '../i18n';
import { padVars, usePadState } from '../gamepad/glyphs';
import { PadCap } from './PadCap';
import { TutorialArrow, type ArrowTarget } from './TutorialArrow';
import { TutorialSpotlight } from './TutorialSpotlight';
import { getBindings, keyLabel } from '../keybindings';
import { usePrefs } from '../prefs';

interface StepDef {
	icon: string;
	/** Catalog key prefix — `.title`, `.text` and (optionally) `.touch` hang off it.
	 *  `.pad` is the controller wording, `.done` the line shown when the step is
	 *  finished, and `.inPanel` (`.inPanelPad`, `.inPanelTouch`) the short version
	 *  shown over the menu named by `inPanel` while it is open. */
	key: string;
	/** Whether the step has a touch-specific variant (`<key>.touch`). */
	hasTouch?: boolean;
	/** Which named chapter (1-based) this step belongs to. The card shows
	 *  the chapter's name and its own dots, so a new caretaker never faces an
	 *  intimidating "step 1 of 18". */
	chapter: number;
	/** The menu this step is carried out in. While it is open the card steps
	 *  aside for a one-line version above the menu, and a step can move on to the
	 *  next one without the menu being closed first if that one lives there too. */
	inPanel?: string;
	done: (args: { state: any; flags: Flags }) => boolean;
	/** What the guide arrow points at, best first (see TutorialArrow.tsx). */
	arrow?: (args: { state: any; panel: string | null; flags: Flags }) => ArrowTarget[];
	/** For a card that explains a piece of the interface: dim everything but
	 *  this (TutorialSpotlight.tsx). Never on a card that sends the player off
	 *  to do something in the world. */
	spotlight?: string;
}

// Four named chapters. Labels live in panels.tutorial.chapters.* (the keys are
// older than the current names).
const CHAPTERS = [
	'panels.tutorial.chapters.moveGather',
	'panels.tutorial.chapters.healLand',
	'panels.tutorial.chapters.buildWelcome',
	'panels.tutorial.chapters.settleIn',
];

interface Flags {
	moved: boolean;
	/** Hovered (or focused) one of the meadow card's ? hints. */
	readMeter: boolean;
	gathered: boolean;
	openedBasket: boolean;
	openedCrafting: boolean;
	crafted: boolean;
	openedJournal: boolean;
	openedChest: boolean;
	openedPreserve: boolean;
	openedTools: boolean;
	openedWeather: boolean;
	/** Opened the journal on the step that asks them to read its clues. */
	readClues: boolean;
}

// A card that only explains, and moves on when the player clicks Next. The Next
// button pulses on these, so nobody waits for the game to notice something.
const NEXT_ONLY = () => false;

// Did the player craft a Grass Patch specifically? (the tutorial's first goal)
const hasGrassPatch = (state: any) =>
	(state?.player?.craftedEver?.['grass-patch'] || state?.player?.craftedItems?.['grass-patch'] || 0) > 0;
// …and put one down, and planted anything at all. Both ask about the whole
// preserve, so both read the server's running tallies (`player.standing`) rather
// than the snapshot's placements, which carry only the area on screen. In
// practice the tutorial never leaves the meadow — but "in practice" is what
// these two were relying on before, and the tallies make them right by
// construction. Falling back to the placements keeps a save that has no tallies
// yet exactly where it was.
const grassPlaced = (state: any) =>
	state?.player?.standing
		? (state.player.standing.placed?.['grass-patch'] || 0) > 0
		: state?.placements?.some((p: any) => p.objectId === 'grass-patch');
const hasTerrain = (state: any, type: string) => state?.terrain?.some((t: any) => t.type === type);
const hasWateredBed = (state: any) => hasTerrain(state, 'watered') || hasTerrain(state, 'water');
const hasPlanted = (state: any) =>
	state?.player?.standing
		? Object.keys(state.player.standing.planted || {}).length > 0
		: state?.placements?.some((p: any) => typeof p.plantedAt === 'number');
// Beds of a kind with nothing growing in them: a planted bed can't be watered
// into a pond, so the pond step must not send anyone back to it.
const openBeds = (state: any, type: string) =>
	(state?.terrain || []).some(
		(t: any) =>
			t.type === type && !(state?.placements || []).some((p: any) => p.area === t.area && p.x === t.x && p.y === t.y),
	);
const openWaterTiles = (state: any) => state?.terrain?.filter((t: any) => t.type === 'water').length || 0;
// What a Grass Patch is made of, and which of it the caretaker still has to find.
const GRASS_MATS = ['seeds', 'fiber'];
const missingGrassMats = (state: any) => GRASS_MATS.filter((id) => !((state?.player?.inventory?.[id] || 0) > 0));

// The fewest seeds any meadow planting takes (data/habitat-objects.json).
const PLANT_SEEDS = 2;
const seedCount = (state: any) =>
	(state?.player?.inventory?.seeds || 0) +
	(state?.chests || []).reduce((n: number, c: any) => n + (c.contents?.seeds || 0), 0);

// The guide arrow's usual targets.
const NAV = (id: string): ArrowTarget => ({ dom: `[data-tut="nav-${id}"]` });
// A tool on the belt, only while it is not the one in hand.
const TOOL = (id: string): ArrowTarget => ({ dom: `.tool-slot[data-tut="tool-${id}"]:not(.on)` });

// The tutorial teaches the loop the whole game runs on, one piece at a time:
// look around and gather → see why the meadow is struggling → craft habitat and
// place it → an animal comes back because it now has what it needs → the
// journal says what everyone else is waiting for → shape soil and water for
// more → then hand over, with the goal board and the way onward.
//
// Every step that can be finished by doing something is; the few that only
// explain wait for Next. Each says WHY as well as how, in one or two short
// sentences, worded for the input in hand (keys and clicks, a controller, or a
// touchscreen). Step copy lives in the panels.tutorial.* catalog keys; the
// menus explain themselves the first time they open (CoachTips.tsx).
const BASE_STEPS: StepDef[] = [
	{
		icon: 'walk',
		key: 'panels.tutorial.welcome',
		hasTouch: true,
		chapter: 1,
		done: ({ flags }) => flags.moved,
	},
	{
		icon: 'basket',
		key: 'panels.tutorial.gather',
		hasTouch: true,
		chapter: 1,
		// Enough for the Grass Patch that comes next, not just one pickup: the very
		// next thing asked of the player is to craft one.
		done: ({ state }) => missingGrassMats(state).length === 0 || hasGrassPatch(state) || !!grassPlaced(state),
		arrow: ({ state }) => {
			const missing = missingGrassMats(state);
			return [{ world: `gather:${(missing.length ? missing : GRASS_MATS).join(',')}` }];
		},
	},
	{
		icon: 'leaf',
		key: 'panels.tutorial.navigate',
		hasTouch: true,
		chapter: 1,
		// The card asks them to hover a bar, so hovering one finishes it. It used to
		// wait for Next only, and with the arrow on the card a playtester kept
		// trying the card and decided the tutorial had stopped responding.
		done: ({ flags }) => flags.readMeter,
		arrow: () => [{ dom: '[data-tut="meadow-card"] .meter-hint' }, { dom: '[data-tut="meadow-card"]' }],
		spotlight: '[data-tut="meadow-card"]',
	},
	{
		icon: 'hammer',
		key: 'panels.tutorial.crafting',
		hasTouch: true,
		chapter: 2,
		inPanel: 'crafting',
		done: ({ flags }) => flags.openedCrafting,
		arrow: () => [NAV('crafting')],
	},
	{
		icon: 'sparkle',
		key: 'panels.tutorial.craftGrass',
		hasTouch: true,
		chapter: 2,
		inPanel: 'crafting',
		done: ({ state }) => hasGrassPatch(state),
		arrow: () => [{ dom: '[data-tut="recipe-grass-patch"] [data-tut="craft"]' }, NAV('crafting')],
	},
	{
		icon: 'pin',
		key: 'panels.tutorial.placeGrass',
		hasTouch: true,
		chapter: 2,
		inPanel: 'crafting',
		done: ({ state }) => grassPlaced(state),
		// Once it is in hand, the arrow and a tile outline show an open spot beside
		// the caretaker. The world target resolves only while something is held, so
		// before that the arrow falls through to the Place button or the menu. This
		// used to read bridge.shared.placing at render time, which was still false
		// on the render that closed the menu, so the arrow stayed on the crafting
		// button through placement mode (playtest).
		arrow: () => [{ world: 'place:grass-patch' }, { dom: '[data-tut="place-grass-patch"]' }, NAV('crafting')],
	},
	{
		icon: 'paw',
		key: 'panels.tutorial.grasshopper',
		hasTouch: true,
		chapter: 2,
		done: ({ state }) => state?.discoveries?.some((d: any) => (d.timesObserved || 0) > 0),
		arrow: () => [{ world: 'animal:grasshopper' }],
	},
	{
		icon: 'journal',
		key: 'panels.tutorial.journal',
		hasTouch: true,
		chapter: 3,
		inPanel: 'journal',
		done: ({ flags }) => flags.openedJournal,
		arrow: () => [NAV('journal')],
	},
	{
		icon: 'spade',
		key: 'panels.tutorial.land',
		hasTouch: true,
		chapter: 3,
		done: ({ state }) => hasWateredBed(state),
		// Shovel first; once a tile is dug, the can and then that tile.
		arrow: ({ state }) =>
			hasTerrain(state, 'tilled') ? [TOOL('watering-can'), { world: 'terrain:tilled' }] : [TOOL('shovel')],
	},
	{
		icon: 'leaf',
		key: 'panels.tutorial.plant',
		hasTouch: true,
		chapter: 3,
		done: ({ state }) => hasPlanted(state),
		// Every meadow planting costs at least two seeds, and the Grass Patch just
		// spent what the player gathered, so this sends them back for more first.
		arrow: ({ state }) => [
			TOOL('basket'),
			{ world: seedCount(state) < PLANT_SEEDS ? 'gather:seeds' : 'terrain:watered' },
		],
	},
	{
		icon: 'drop',
		key: 'panels.tutorial.water',
		hasTouch: true,
		chapter: 3,
		done: ({ state }) => openWaterTiles(state) >= 3,
		// Each tile is dug, then watered twice (bed, then open water), and every
		// pour spends water from the basket. The arrow goes to whichever of those
		// is next: a puddle when the basket is dry, a bed that still needs pouring
		// on (never the one just planted, which can't be flooded), else the shovel.
		// Pointing only at the can once left a Deck tester watering the stream.
		arrow: ({ state }) => {
			if (!((state?.player?.inventory?.water || 0) > 0)) return [{ world: 'gather:water' }];
			if (openBeds(state, 'watered') || openBeds(state, 'tilled'))
				return [TOOL('watering-can'), { world: openBeds(state, 'watered') ? 'terrain:watered' : 'terrain:tilled' }];
			return [TOOL('shovel')];
		},
	},
	// The grasshopper comes back on its own; the next animal is where playtesters
	// stalled ("I put up homes for them but they didn't come"). This step has
	// them bring one back on purpose, from its journal clues, while the tutorial
	// is still there. Finished by a second animal returning (a pond from the step
	// before often does it), and Next is there for anyone who'd rather explore.
	{
		icon: 'paw',
		key: 'panels.tutorial.secondAnimal',
		hasTouch: true,
		chapter: 4,
		// Several meadow animals need only one piece of habitat (prairie vole,
		// ladybug, pillbug, snail), and each one's journal clue says what. This
		// step sends the player to read the clues and work it out, which is the
		// skill the rest of the game runs on.
		inPanel: 'journal',
		done: ({ state }) => (state?.discoveries?.length || 0) >= 2,
		// At the journal button until they have opened it during this step, then
		// gone: an arrow left on it the whole time they built was in the way.
		arrow: ({ flags }) => (flags.readClues ? [] : [NAV('journal')]),
	},
	// The hand-off: reveal the goal board (see TUTORIAL_GOALS_STEP below) and say
	// what's on it. Second-to-last on purpose — the tutorial's closing word should
	// be about the meadow, not about a panel.
	{
		icon: 'target',
		key: 'panels.tutorial.goals',
		hasTouch: true,
		chapter: 4,
		done: NEXT_ONLY,
		// Beside it rather than above, where the meadow card sits.
		arrow: () => [{ dom: '.tasks-board', side: 'right' }],
		spotlight: '.tasks-board',
	},
	{
		icon: 'paw',
		key: 'panels.tutorial.moreAnimals',
		hasTouch: true,
		chapter: 4,
		done: NEXT_ONLY,
	},
];

const DONE_STEP = 99;

/**
 * The two steps that reveal a piece of the top-right corner.
 *
 * A new caretaker's screen opens quiet: the menu bar and the goal board both
 * start collapsed, and each one unfolds at the step that explains it — the menus
 * early, the goals at the very end, as the tutorial hands over. Six buttons and a
 * task list on screen in the first ten seconds is the interface introducing
 * itself before the game has, and a player who has not been told what any of it
 * does reads it as clutter to be ignored rather than tools to be used.
 *
 * Derived by key rather than written as numbers, so inserting a step can't
 * quietly point these at the wrong card.
 */
export const TUTORIAL_MENUS_STEP = BASE_STEPS.findIndex((s) => s.key === 'panels.tutorial.crafting');
export const TUTORIAL_TOOLBELT_STEP = BASE_STEPS.findIndex((s) => s.key === 'panels.tutorial.land');
export const TUTORIAL_GOALS_STEP = BASE_STEPS.findIndex((s) => s.key === 'panels.tutorial.goals');

/**
 * Has this save's tutorial reached (or passed) a step?
 *
 * Read from progress rather than remembered as a one-time reveal, so a save that
 * finished the tutorial, skipped it, or predates it entirely has everything open
 * from the moment it loads — `tutorialStep` is absent on those, which is what
 * DONE_STEP means here. A null state is "not loaded yet", not "not started": the
 * caller re-renders when it arrives.
 */
export function tutorialReached(state: any, stepIndex: number): boolean {
	if (!state?.player) return false;
	return (state.player.tutorialStep ?? DONE_STEP) >= stepIndex;
}

/**
 * The same test, latched: true once the tutorial has reached the step, and true
 * from then on.
 *
 * The latch matters because the tutorial can be stepped BACKWARDS to reread a
 * card. Without it, going back one page would make the toolbelt vanish from under
 * the player's hands — a piece of the game disappearing as a punishment for
 * rereading an instruction.
 */
export function useTutorialReveal(state: any, stepIndex: number): boolean {
	const reached = tutorialReached(state, stepIndex);
	const [revealed, setRevealed] = useState(reached);
	useEffect(() => {
		if (reached) setRevealed(true);
	}, [reached]);
	return revealed;
}

// Remember which step the player was on when they last closed the tutorial, so
// reopening it from the Help menu resumes there instead of starting over.
// Finishing the whole tutorial clears this (a replay then starts fresh at 0).
const TUT_POS_KEY = 'wild-willows:tutorial-pos';
function saveTutorialPos(step: number) {
	try {
		localStorage.setItem(TUT_POS_KEY, String(step));
	} catch {
		/* ignore */
	}
}
function clearTutorialPos() {
	try {
		localStorage.removeItem(TUT_POS_KEY);
	} catch {
		/* ignore */
	}
}
/** The step a Help-menu replay should resume from (0 if none saved). */
export function savedTutorialPos(): number {
	try {
		const v = localStorage.getItem(TUT_POS_KEY);
		const n = v == null ? 0 : parseInt(v, 10);
		return Number.isFinite(n) && n >= 0 ? n : 0;
	} catch {
		return 0;
	}
}

// How long the "nice job!" check animation plays before we move on.
const CELEBRATE_MS = 850;

// The opening card stays up long enough to read the intro before the player is
// moved on, even if they start walking right away. (It used to be 30s, which
// read as the game not noticing they had done what it asked.) Next is always
// there to go sooner.
const FIRST_STEP_HOLD = 8000;

// Minimum time a step's card stays up before it's allowed to auto-advance, so
// the player always gets a chance to read it (and isn't yanked forward the
// instant the goal condition happens to be met). The welcome card holds long;
// every step after that is snappy — once you're actually doing things, finishing
// an action moves you on quickly rather than making you wait out a long timer.
const readMs = (text: string, step: number) => {
	if (step === 0) return FIRST_STEP_HOLD;
	const words = text.trim().split(/\s+/).length;
	return Math.min(4200, Math.max(1600, words * 150));
};

/**
 * The keys to name in keyboard wording, from the player's CURRENT bindings
 * (Settings can change every one of them), so a card never says "press E" to
 * someone who moved interact to F.
 */
export function keyVars(t: (key: string, vars?: Record<string, string>) => string): Record<string, string> {
	const b = getBindings();
	const first = (id: string) => keyLabel((b[id] || [])[0] || '');
	// Every key bound to it ("E or Space"), for the one action with two by default.
	const all = (id: string) =>
		(b[id] || [])
			.map(keyLabel)
			.filter(Boolean)
			.map((k) => (/^[A-Z]{2,}$/.test(k) ? k[0] + k.slice(1).toLowerCase() : k)) // SPACE → Space
			.reduce((acc, k) => (acc ? t('panels.tutorial.keyOr', { a: acc, b: k }) : k), '');
	const move = ['moveUp', 'moveLeft', 'moveDown', 'moveRight'].map(first);
	return {
		move: move.every((k) => k.length === 1) ? move.join('') : move.join(' '),
		interact: all('interact'),
		crafting: first('crafting'),
		journal: first('journal'),
		map: first('preserve'),
		claim: first('claim'),
		tool1: first('tool1'),
		tool2: first('tool2'),
		tool3: first('tool3'),
	};
}

/** Is the step-by-step tutorial running on this save right now? False on a
 *  Quick Start save, a finished or skipped tutorial, and a save from before it. */
export function tutorialActive(state: any): boolean {
	if (!state?.player) return false;
	return (state.player.tutorialStep ?? DONE_STEP) < BASE_STEPS.length;
}

/** Is the tutorial in the middle of a step carried out in this menu? The menu's
 *  own first-time tip (CoachTips) holds off then, so the two don't talk over
 *  each other. */
export function tutorialOwnsPanel(state: any, panel: string | null): boolean {
	if (!panel || !state?.player) return false;
	const step = state.player.tutorialStep ?? DONE_STEP;
	return BASE_STEPS[step]?.inPanel === panel;
}

export function Tutorial() {
	const { state, setTutorialStep, panel, helpOpen } = useGame();
	const { t } = useI18n();
	const [flags, setFlags] = useState<Flags>({
		moved: false,
		readMeter: false,
		gathered: false,
		openedBasket: false,
		openedCrafting: false,
		crafted: false,
		openedJournal: false,
		openedChest: false,
		openedPreserve: false,
		openedTools: false,
		openedWeather: false,
		readClues: false,
	});
	const advanceTimer = useRef<number | null>(null);
	const stepShownAt = useRef<number>(Date.now());
	const [celebrating, setCelebrating] = useState(false);
	const touch = isTouchDevice();
	const onPad = usePadState().mode === 'pad';
	usePrefs(); // re-render with new key names when bindings change
	// Copy for the input in hand: controller wording (with that pad's button caps)
	// when one is being used, touch wording on a touchscreen, keys otherwise. It
	// follows the input live, so picking up a controller mid-step rewords the card
	// without touching progress.
	const variant = (base: string, padSuffix: string, touchSuffix: string, keySuffix: string): string | null => {
		if (onPad && hasKey(`${base}${padSuffix}`)) return t(`${base}${padSuffix}`, padVars(t));
		if (touch && hasKey(`${base}${touchSuffix}`)) return t(`${base}${touchSuffix}`);
		return hasKey(`${base}${keySuffix}`) ? t(`${base}${keySuffix}`, keyVars(t)) : null;
	};
	const stepText = (def: StepDef): string => variant(def.key, '.pad', '.touch', '.text') || '';
	// The one-liner shown over the step's own menu, falling back to the card text.
	const panelText = (def: StepDef): string =>
		variant(def.key, '.inPanelPad', '.inPanelTouch', '.inPanel') || stepText(def);
	const doneText = (def: StepDef): string | null => (hasKey(`${def.key}.done`) ? t(`${def.key}.done`) : null);
	// The card can be dragged anywhere by its header; the spot is remembered.
	const { ref: dragRef, handleProps, style: dragStyle } = useDraggable('wild-willows:tutorial-cardpos');
	// Collapse to just the header bar to get it out of the way; state is remembered.
	const [minimized, setMinimized] = useState(() => {
		try {
			return localStorage.getItem('wild-willows:tutorial-min') === '1';
		} catch {
			return false;
		}
	});
	const toggleMinimized = () =>
		setMinimized((m) => {
			const next = !m;
			try {
				localStorage.setItem('wild-willows:tutorial-min', next ? '1' : '0');
			} catch {
				/* ignore */
			}
			return next;
		});

	const STEPS = BASE_STEPS;

	const step = state?.player.tutorialStep ?? DONE_STEP;

	// Coordinate manual Back/Next with auto-advance:
	//  • `frontier` is the furthest step reached on this playthrough. Auto-advance
	//    only fires when you're sitting at the frontier — so stepping Back to
	//    reread an earlier card doesn't immediately bounce you forward again.
	//  • `replaying` is set when the tutorial is opened from the Help menu on a
	//    save that isn't running it (finished, skipped, or Quick Start). A card
	//    whose goal is already met waits for Next; one that isn't still advances
	//    when the player does it (see satisfiedAt below).
	const [frontier, setFrontier] = useState(step);
	const finishedRef = useRef(false);
	const prevStepRef = useRef(step);
	const [replaying, setReplaying] = useState(false);
	// On a replay, was this card's goal already met when it came up? Those cards
	// wait for Next (the player did it long ago). The rest still notice when the
	// player does the thing and move on, the way a first run does, because a
	// Quick Start save opening the tutorial from Help has done few of them.
	const satisfiedAt = useRef<{ step: number; met: boolean } | null>(null);
	const metOnArrival = (): boolean => {
		if (satisfiedAt.current?.step !== step) {
			const d = STEPS[step];
			satisfiedAt.current = { step, met: !!d && d.done({ state, flags }) };
		}
		return satisfiedAt.current.met;
	};

	useEffect(() => {
		const prev = prevStepRef.current;
		prevStepRef.current = step;
		if (step >= STEPS.length) {
			finishedRef.current = true;
			return;
		}
		// reopened from Help after finishing → review mode (manual only)
		if (prev >= STEPS.length && finishedRef.current) {
			setReplaying(true);
			setFrontier(step);
			return;
		}
		if (step > frontier) setFrontier(step);
	}, [step, frontier]);

	// Remember when the current card first appeared, so auto-advance can hold it
	// on screen for a minimum reading time. Also remember the live step so that
	// closing (or just leaving) and reopening from Help resumes right here.
	useEffect(() => {
		stepShownAt.current = Date.now();
		if (step >= 0 && step < STEPS.length) saveTutorialPos(step);
	}, [step, STEPS.length]);

	const goTo = (next: number) => {
		if (advanceTimer.current) {
			window.clearTimeout(advanceTimer.current);
			advanceTimer.current = null;
		}
		setCelebrating(false);
		setTutorialStep(next);
	};

	// flag collectors
	useEffect(() => {
		const subs = [
			bridge.on('player-moved', () => setFlags((f) => (f.moved ? f : { ...f, moved: true }))),
			bridge.on('collected', () => setFlags((f) => ({ ...f, gathered: true }))),
		];
		const onKey = (e: KeyboardEvent) => {
			if (isTypingTarget(e.target)) return; // typing a "w" in a text box isn't walking
			if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(e.key.toLowerCase())) {
				setFlags((f) => (f.moved ? f : { ...f, moved: true }));
			}
		};
		window.addEventListener('keydown', onKey);
		const onHint = (e: Event) => {
			if ((e.target as Element | null)?.closest?.('.meter-hint'))
				setFlags((f) => (f.readMeter ? f : { ...f, readMeter: true }));
		};
		document.addEventListener('pointerover', onHint);
		document.addEventListener('focusin', onHint);
		const joyPoll = window.setInterval(() => {
			const { joy, pad } = bridge.shared;
			if (Math.abs(joy.x) > 0.3 || Math.abs(joy.y) > 0.3 || Math.abs(pad.x) > 0.3 || Math.abs(pad.y) > 0.3) {
				setFlags((f) => (f.moved ? f : { ...f, moved: true }));
			}
		}, 400);
		return () => {
			subs.forEach((u) => u());
			window.removeEventListener('keydown', onKey);
			document.removeEventListener('pointerover', onHint);
			document.removeEventListener('focusin', onHint);
			window.clearInterval(joyPoll);
		};
	}, []);

	useEffect(() => {
		if (panel === 'crafting') setFlags((f) => ({ ...f, openedCrafting: true }));
		if (panel === 'journal') setFlags((f) => (f.openedJournal ? f : { ...f, openedJournal: true }));
		if (panel === 'inventory') setFlags((f) => (f.openedBasket ? f : { ...f, openedBasket: true }));
		if (panel === 'chest') setFlags((f) => (f.openedChest ? f : { ...f, openedChest: true }));
		if (panel === 'biomes') setFlags((f) => (f.openedPreserve ? f : { ...f, openedPreserve: true }));
		if (panel === 'tools') setFlags((f) => (f.openedTools ? f : { ...f, openedTools: true }));
		if (panel === 'weather') setFlags((f) => (f.openedWeather ? f : { ...f, openedWeather: true }));
		if (panel === 'journal' && STEPS[step]?.key === 'panels.tutorial.secondAnimal')
			setFlags((f) => (f.readClues ? f : { ...f, readClues: true }));
	}, [panel, step]);

	useEffect(() => {
		if (state && Object.keys(state.player.craftedItems || {}).length > 0) {
			setFlags((f) => (f.crafted ? f : { ...f, crafted: true }));
		}
	}, [state]);

	// auto-advance when the current step's condition is met — but only while the
	// player is at the live frontier and not reviewing a finished tutorial.
	useEffect(() => {
		if (step >= STEPS.length || step < 0) return;
		if (step !== frontier) return;
		if (replaying && metOnArrival()) return;
		// …and never while a menu is open. Half these steps are finished BY opening a
		// menu, so without this the next card appears underneath the panel that
		// completed the last one, spends its reading time hidden, and the player
		// closes the menu to find the tutorial has moved on without them. Any pending
		// advance is dropped and the clock restarted, so whatever comes next gets its
		// full reading time on a clear screen.
		// The exception is a step carried out IN a menu whose next step is in the
		// same menu (open crafting → craft → place): those go on while it is open,
		// with the one-line hint over the menu following along.
		const def0 = STEPS[step];
		const staysInPanel = !!panel && def0.inPanel === panel && STEPS[step + 1]?.inPanel === panel;
		if (helpOpen || (panel && !staysInPanel)) {
			if (advanceTimer.current) {
				window.clearTimeout(advanceTimer.current);
				advanceTimer.current = null;
			}
			setCelebrating(false);
			stepShownAt.current = Date.now();
			return;
		}
		const def = STEPS[step];
		if (def.done({ state, flags })) {
			if (advanceTimer.current) return;

			const celebrateThenAdvance = () => {
				setCelebrating(true);
				advanceTimer.current = window.setTimeout(() => {
					advanceTimer.current = null;
					setCelebrating(false);
					setTutorialStep(step + 1);
				}, CELEBRATE_MS);
			};

			// Hold the card up until the player has had time to read it. If the
			// goal was met before that, wait out the remainder first; otherwise
			// celebrate and move on right away.
			const text = stepText(def);
			const remaining = readMs(text, step) - (Date.now() - stepShownAt.current);
			if (remaining <= 0) {
				celebrateThenAdvance();
			} else {
				advanceTimer.current = window.setTimeout(() => {
					advanceTimer.current = null;
					celebrateThenAdvance();
				}, remaining);
			}
		}
	}, [state, flags, step, frontier, replaying, touch, setTutorialStep, panel, helpOpen]);

	if (!state || step >= STEPS.length) return null;
	const def = STEPS[step];
	const isLast = step === STEPS.length - 1;
	// Show only the current chapter's dots, so the first screen reads
	// "Chapter 1 of 4" instead of an intimidating "step 1 of 18".
	const curChapter = def.chapter;
	const chapterStepIdxs = STEPS.map((s, i) => ({ s, i }))
		.filter((x) => x.s.chapter === curChapter)
		.map((x) => x.i);

	// A menu is open. If this step is carried out in it, a one-line version of
	// the card sits above the menu, where the player is looking; any other menu
	// (or Help) has the screen to itself and the card waits until it closes.
	const inOwnPanel = !!panel && def.inPanel === panel && !helpOpen;
	const covered = (!!panel && !inOwnPanel) || helpOpen;
	// The arrow is for the live step only: not while reviewing an earlier card or
	// a finished tutorial, not once the step is done, and not behind a menu.
	const arrowTargets =
		!covered && !celebrating && (!replaying || !metOnArrival()) && step === frontier && def.arrow
			? def.arrow({ state, panel, flags })
			: null;
	const done = celebrating ? doneText(def) : null;

	if (covered) return null;
	if (inOwnPanel) {
		return (
			<>
				<div className={`tutorial-banner ${celebrating ? 'celebrate' : ''}`} role="status">
					<div className="tutorial-banner-icon">
						<Icon name={celebrating ? 'check' : def.icon} size={18} />
					</div>
					<div className="tutorial-banner-text">
						<b>{celebrating ? t('panels.tutorial.niceWork') : t(`${def.key}.title`)}</b>{' '}
						{celebrating ? done || '' : panelText(def)}
					</div>
				</div>
				<TutorialArrow targets={arrowTargets} overUi />
			</>
		);
	}

	// Only while the card is up and still reading: not once the step is done, and
	// not minimized, which is the player saying they want the screen back.
	const spotlight = def.spotlight && !celebrating && !minimized ? def.spotlight : null;

	return (
		<>
			<TutorialSpotlight selector={spotlight} />
			<TutorialArrow targets={arrowTargets} />
			<div
				ref={dragRef}
				className={`tutorial-card ${celebrating ? 'celebrate' : ''} ${minimized ? 'minimized' : ''}`}
				style={dragStyle}
			>
				<div className="tutorial-head tutorial-head-drag" {...handleProps}>
					<span className="tutorial-eyebrow">
						<Icon name="sparkle" size={13} /> {t(CHAPTERS[curChapter - 1])}
					</span>
					<span className="tutorial-count">
						{t('panels.tutorial.stepCount', { step: step + 1, total: STEPS.length })}
					</span>
					<button
						className="tutorial-close"
						title={minimized ? t('panels.tutorial.expand') : t('panels.tutorial.minimize')}
						aria-label={minimized ? t('panels.tutorial.expand') : t('panels.tutorial.minimize')}
						aria-expanded={!minimized}
						onClick={toggleMinimized}
					>
						<Icon name="forward" size={14} className={minimized ? 'chev-up' : 'chev-down'} />
					</button>
					<button
						className="tutorial-close"
						title={replaying ? t('panels.tutorial.closeTutorial') : t('panels.tutorial.skipTutorial')}
						aria-label={replaying ? t('panels.tutorial.closeTutorial') : t('panels.tutorial.skipTutorial')}
						onClick={() => {
							saveTutorialPos(step);
							goTo(DONE_STEP);
						}}
					>
						<Icon name="close" size={14} />
					</button>
				</div>
				{!minimized && (
					<>
						<div className="tutorial-main">
							<div className="tutorial-icon">
								<Icon name={celebrating ? 'check' : def.icon} size={22} />
							</div>
							<div className="grow">
								<div className="tutorial-title">
									{celebrating ? t('panels.tutorial.niceWork') : t(`${def.key}.title`)}
								</div>
								<div className="tutorial-text">{celebrating && done ? done : stepText(def)}</div>
								{DEMO && def.key === 'panels.tutorial.welcome' && !celebrating && (
									<div className="tutorial-demo-note">
										<Icon name="sparkle" size={13} /> {t('panels.tutorial.demoNote')}
									</div>
								)}
							</div>
						</div>
						<div className="tutorial-footer">
							<div className="tutorial-dots">
								{chapterStepIdxs.map((i) => (
									<button
										key={i}
										type="button"
										className={`dot ${i < step ? 'done' : i === step ? 'now' : ''}`}
										onClick={() => goTo(i)}
										aria-label={t('panels.tutorial.goToStep', { step: i + 1 })}
										aria-current={i === step ? 'step' : undefined}
									/>
								))}
							</div>
							<div className="tutorial-nav">
								<button
									className="tutorial-skip"
									data-pad-prev=""
									onClick={() => goTo(step - 1)}
									disabled={step === 0}
									title={t('panels.tutorial.prevStep')}
									aria-label={t('panels.tutorial.prevStep')}
								>
									{onPad && <PadCap btn="UP" className="tutorial-pad-cap" />}
									<Icon name="back" size={14} /> {t('panels.tutorial.back')}
								</button>
								{isLast ? (
									<button
										className="tutorial-btn"
										data-pad-next=""
										onClick={() => {
											clearTutorialPos();
											goTo(DONE_STEP);
										}}
									>
										<Icon name="check" size={15} /> {t('panels.tutorial.finish')}
										{onPad && <PadCap btn="DOWN" className="tutorial-pad-cap" />}
									</button>
								) : (
									<button
										className={`tutorial-btn${def.done === NEXT_ONLY && !replaying ? ' tutorial-btn-cue' : ''}`}
										data-pad-next=""
										onClick={() => goTo(step + 1)}
										title={t('panels.tutorial.nextStep')}
										aria-label={t('panels.tutorial.nextStep')}
									>
										{t('panels.tutorial.next')} <Icon name="forward" size={15} />
										{onPad && <PadCap btn="DOWN" className="tutorial-pad-cap" />}
									</button>
								)}
							</div>
						</div>
					</>
				)}
			</div>
		</>
	);
}
