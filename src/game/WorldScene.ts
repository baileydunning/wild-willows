import Phaser from 'phaser';
import { bridge } from './bridge';
import { serverNow } from '../serverClock';
import { ClickWalk, type WalkTarget } from './clickWalk';
import { DogWalker, DOG_HOLD_MS } from './dogWalk';
import { getCompanion, getDogName, setCompanion } from '../dogNames';
import { DOG_POWERS, dogPower, regrowScaleFor, ridesLight, walkScale } from '../dogs';
import {
	canPaintClick,
	stepPress,
	isSleepable,
	isLit,
	blocksDoorway,
	blocksGateTrail,
	gateEdges,
	isOrphanedTween,
	screenSpaceOverlayTransform,
	arrivalKind,
	pinwheelSpin,
} from './interactions';
import {
	animalScale,
	animalTexture,
	ensureAnimalTexture,
	makeAnimalTextures,
	makeBaseTextures,
	makeNodeTextures,
	makeObjectTextures,
	makePlayerTexture,
	connOf,
	ensureWaterTile,
	PATH_SHAPES,
	PICKED,
	OUT,
	ensurePathTile,
	RUN_SHAPES,
	LIT_SHAPES,
	ensureRunTile,
	PINWHEEL_POST,
	PINWHEEL_BLADES,
	PINWHEEL_HUB_DY,
	ensurePinwheelParts,
	snapshotResourceIcons,
	snapshotObjectIcons,
	INV_TEX_SCALE,
	TEX_SCALE,
	makeStationTexture,
} from './sprites';
import type { Conn } from './sprites';
import {
	seasonStyle,
	weatherType,
	liveWeatherType,
	dayPhaseStyle,
	liveDayProgress,
	liveTime,
	phaseAtProgress,
	gatherResourceFor,
} from '../weather';
import { t, content, getLocale, isSimpleText } from '../i18n';
import { getPrefs, renderScale, subscribe as subscribePrefs } from '../prefs';
import { getBindings, keyCodeFor, keyLabel } from '../keybindings';
import { getInputMode, subscribePad } from '../gamepad/pad';
import { padCap } from '../gamepad/glyphs';
import { gearOn, subscribe as subscribeGear } from '../gear';
import { BRISK_STEP_SPEED, cozyOptsFor, hasHomeAbility, hearthAbilitiesOf } from '../homeAbilities';
import { isTypingTarget } from '../typing';
import { scheduleFlush, cancelFlush } from '../perf';
import { harvestReadyAt, harvestWeatherOk } from '../types';
import { restedSpeed } from '../../server/cozy';
import type { BiomeDef, HabitatObjectDef, Placement } from '../types';
import { STATION_SITES, stationBlocksAt, stationDoor, type StationBiome } from '../structures';
import { STATIONS, isLiveStation, stationArea, stationAreaBiome, stationTier, tierDef } from '../stations';
import { LIGHT_SHAPES, STATION_LOOKS, stationDressing } from '../stationDecor';
import {
	type HomeLayout,
	type PlanDef,
	isBackWall,
	isFloorTile,
	isWalkable,
	layoutOf,
	roomAt,
	wallRoomOf,
} from '../homePlan';
import {
	TILE,
	OUT_W,
	OUT_H,
	MTN_ROWS,
	ZOOM_STEP,
	USER_ZOOM_MIN,
	USER_ZOOM_MAX,
	TERRAFORM_REPEAT_MS,
	SWEEP_TIER,
	SWEEP_REACH,
	DIP_TIER,
	CAMP,
	CAMP_TENT_FRONT,
	CAMP_BLOCK,
	AREA_ORDER,
	SPAWN_DEFAULT,
	hashStr,
	mixMs,
	mulberry32,
	dimsOf as areaDimsOf,
	oceanColsOf as oceanColsFor,
	inCamp as isInCamp,
	nearGate as isNearGate,
	findFreeTile as findFreeTileIn,
	canPlaceAt as canPlaceOn,
	hangSpotFor,
	withinReach,
	terraformTool,
	terraformActionFor as terraformActionOn,
	shouldSwallowRepeat,
	terraformDecision,
	spawnFor as spawnPointFor,
	clampSpawn,
	nodeReady,
	roundUpPick,
	nodeStateKey,
	computeNodeLayout,
	animalGait as gaitFor,
	hopAmp as hopAmpFor,
	oceanTarget as pickOceanTarget,
	fishTarget as pickFishTarget,
	nextUserZoom,
	ANIMAL_DRAW_CAP,
	animalsReady,
	approachWaitMs,
	approachMaxFor,
	approachRadius,
	approachPoint,
	approachLeg,
	hasArrived,
	EMBER_WATCH_STILL_MS,
	type HearthAbilities,
	APPROACH_WATER_REACH,
} from './worldRules';
import type { NodeDef, PlaceContext } from './worldRules';
import {
	besideObject,
	classifyObject,
	errandChance,
	errandCooldownMs,
	errandHoldMs,
	fireflyCount,
	pickErrand,
	shoreSpots,
	type Errand,
	type ErrandPartner,
	type LifeSpot,
} from './animalLife';

// TILE was exported from here before the rules moved out; keep that name working.
export { TILE };

// "Normal" zoom shows a fixed VIEW_W×VIEW_H tile window — a function of the
// SCREEN, not the biome's world size — so every biome reads at exactly the same
// zoom regardless of how big it is (the meadow no longer feels zoomed out just
// because it's wider). The world scrolls with the player to reveal the rest.
const VIEW_W = 30;
const VIEW_H = 20;
// Outdoors the camera has NO bounds: it keeps the caretaker centered even at
// the world edge, so the player (and any gathering spot they stand beside) can
// never get stuck under the fixed UI panels (HUD, task board, toolbelt) — a
// playtest "big problem". The world is ringed with matching ground (see
// drawSurround) sized to cover the widest possible camera view, so the space
// past the edge reads as more preserve — you just can't walk there
// (handleMovement clamps at the true edge).
const SURROUND_X = 26; // tiles of surround left/right (≥ half the widest view)
const SURROUND_Y = 18; // tiles of surround above/below (≥ half the tallest view)

const C = (hex: string) => Phaser.Display.Color.HexStringToColor(hex).color;

// Has any weather been shown yet this session? The first weather you see is
// allowed to "start up" (rain/snow building from the top); every biome you
// transfer into afterwards should already be mid-storm, so we pre-warm the
// emitter on entry. Module-scoped so it survives scene.restart().
let weatherShownThisSession = false;
/** How long one weather blends into the next. Long enough that clouds thinning
 *  into clear sky reads as weather doing what weather does, rather than a
 *  lighting cue snapping over — which is what a hard swap looked like. */
const WEATHER_FADE_MS = 3200;
/** How often to sweep up tweens left pointing at destroyed sprites. */
const TWEEN_SWEEP_MS = 5000;
/** Smallest click target an animal gets, in world px (see decorateAnimal). */
/** Shapes drawn standing on a trunk or post well below their middle. */
const TALL_SHAPES = new Set(['tree', 'deadwood', 'perch', 'platform', 'willow', 'oak', 'pine']);
const ANIMAL_MIN_HIT = 36;
/** How much faster the caretaker walks on a crafted path. */
const PATH_SPEED = 1.3;
/** Where an animal's feet are, as a fraction of its drawn height below its
 *  middle (the sprite art leaves a little room under the feet). */
const ANIMAL_FOOT = 0.4;
/** Where fireflies come out after dark (see startFireflies). */
const FIREFLY_BIOMES = new Set(['meadow', 'forest', 'wetland']);

// Player-chosen zoom (+/- keys). Module-scoped so it survives area changes;
// every session starts back at normal (1). See nextUserZoom in worldRules.
let userZoom = 1;

/** hashStr memoized over the small, repeating vocabularies the dynamic signature
 *  walks — terrain types and object ids, a few dozen distinct strings shared
 *  across thousands of rows. Bounded so a stray unique value can't grow it. */
const hashMemo = new Map<string, number>();
function hashCached(s: string): number {
	let h = hashMemo.get(s);
	if (h === undefined) {
		h = hashStr(s);
		if (hashMemo.size > 512) hashMemo.clear();
		hashMemo.set(s, h);
	}
	return h;
}

/**
 * How a toy answers a nudge. Each is one tween of a plain counter that a sprite
 * follows and then returns to rest — see playToy.
 *
 *   shake   a hard side-to-side rattle that damps out (the snow globe)
 *   sway    a slow pendulum, twice, dying away (chimes, a boat on its stand)
 *   flutter a scatter and resettle: a quick lift and a shiver (anything winged)
 *   knock   one firm tap: down, up, done (a door, a plaque, a gnome's hat)
 *   ripple  a soft squash that spreads and flattens (water)
 *   settle  a fade down and back, for something you re-make rather than move
 */
type ToyMotion = 'shake' | 'sway' | 'flutter' | 'knock' | 'ripple' | 'settle';

/** A toy sprite's pose at rest — everything a motion is allowed to disturb, so
 *  every motion can be undone by writing all of it back. */
interface ToyRest {
	x: number;
	y: number;
	rot: number;
	sx: number;
	sy: number;
	alpha: number;
}

interface Interactable {
	x: number;
	y: number;
	/** Usually a getter (`get label() { return t(…) }`) so the prompt follows a
	 *  mid-game language switch instead of keeping the text from scene build. */
	label: string;
	action: () => void;
	/** Optional live-computed prompt (recomputed each frame while you're near),
	 *  used for locked gates so the bottom bar always shows what's still needed. */
	liveLabel?: () => string;
	/** Optional live check for "is there anything to do here right now". Something
	 *  that returns false is skipped when picking what to focus, so a spent
	 *  resource node stops claiming the ring and the prompt while it regrows —
	 *  the sprout already says it is coming back. Clicking one directly still
	 *  runs `action`, which is what explains the wait. */
	available?: () => boolean;
	/** Optional second action for holding the interact key (or A) rather than
	 *  tapping it: a dog is petted with a tap and opens its menu with a hold. With
	 *  this set, a tap's `action` waits for the release. */
	holdAction?: () => void;
	/** A stable identity for something that moves (a dog), so the focus ring can
	 *  follow it without treating every step as a new target. */
	key?: string;
	/** A one-word verb shown beside the key badge over the focused thing
	 *  ("E  Plant"), for interactions a new caretaker can't guess from the sprite
	 *  alone. The bottom bar has the full sentence, but it sits far from the tile. */
	verb?: string;
}

/** One placement mid-construction: the sprite so far, the tracker that ties
 *  anything else created for it into the same teardown, and the interactables it
 *  has announced. Passed between buildPlacement's steps so they can decorate the
 *  same item without reaching back through the scene for it. */
interface PlacementBuild {
	p: any;
	def: HabitatObjectDef;
	x: number;
	y: number;
	/** Tall things (trees, perches) hang their glint higher. */
	tall: boolean;
	img: Phaser.GameObjects.Image;
	its: Interactable[];
	own: <T extends Phaser.GameObjects.GameObject>(o: T) => T;
}

/** One built placement, kept so a repaint can reuse it instead of rebuilding it. */
interface PlacementEntry {
	/** Everything the sprites baked in; a mismatch means rebuild. */
	key: string;
	/** Every object created for this placement, so it can be torn down cleanly. */
	objs: Phaser.GameObjects.GameObject[];
	/** Re-pushed on every repaint — refreshDynamic empties the live list. */
	its: Interactable[];
	/** The only thing that keeps moving after the sprite exists (growth, maturing). */
	applyScale: () => void;
	/** The next clock event this placement is waiting on, if any. */
	growth?: { at: number; matures: boolean };
}

/** One room's four paint colors, already resolved down the chain: the room's
 *  own paint, else the house default, else the style's palette. */
interface RoomPaint {
	floor: string;
	wall: string;
	accent: string;
	rug: string;
}

/** The interior floor plan plus its cosmetics — what roomSpec() hands back for
 *  the home or a trail tent. The geometry (rooms, doorways, the exit) is the
 *  layout the server decides from; everything added here is paint. Named only so
 *  the memoised copy the scene holds onto can be typed; see roomSpec(). */
interface RoomSpec extends HomeLayout {
	/** Per room id — every room of the plan has an entry. */
	paint: Record<string, RoomPaint>;
	/** The main room's colors, for the few places that just want "the house". */
	floor: string;
	wall: string;
	accent: string;
	rug: string;
	decor: number;
	light: number;
}

export class WorldScene extends Phaser.Scene {
	area = 'meadow';
	private player!: Phaser.GameObjects.Image;
	private playerShadow!: Phaser.GameObjects.Image;
	private walkT = 0;
	private walkAudioActive = false;
	/** Last fire nearness sent to the mixer (0..1), so we only send changes. */
	private fireAudioLevel = 0;
	private keys!: any;
	private moveKeys: {
		up: Phaser.Input.Keyboard.Key[];
		down: Phaser.Input.Keyboard.Key[];
		left: Phaser.Input.Keyboard.Key[];
		right: Phaser.Input.Keyboard.Key[];
		interact: Phaser.Input.Keyboard.Key[];
	} = { up: [], down: [], left: [], right: [], interact: [] };
	private interactBadge?: Phaser.GameObjects.Text;
	private interactVerb?: Phaser.GameObjects.Text;
	private groundTiles: Phaser.GameObjects.Image[] = [];
	// Living vegetation out in the unwalkable surround/edge — tinted from dead
	// (brown) to alive as the biome's health rises, so the whole world beyond the
	// fence recovers alongside it.
	private healthDeco: Phaser.GameObjects.Image[] = [];
	// Ground tinting touches every static sprite in the world (~10k in the meadow),
	// so it is memoised against the only inputs that can change the color. Reset
	// in drawGround(), because a fresh sprite set starts untinted.
	private tintSig = '';
	private dynamic!: Phaser.GameObjects.Group;
	// Terraformed tiles get their own layer and are diffed rather than rebuilt.
	// They are the one dynamic thing that accumulates without bound over a
	// session, so tearing them all down on every dig made each dig cost more than
	// the last. Keyed "tx,ty"; `it` is the plant-bed interactable for watered soil.
	private terrain!: Phaser.GameObjects.Group;
	/** Survey-spade marks over buried caches, rebuilt with the terrain. */
	private cacheMarks: Phaser.GameObjects.Image[] = [];
	// `conn` is the neighbour mask the tile's art was built for — see drawTerrain.
	private terrainSprites = new Map<
		string,
		{
			type: string;
			conn: Conn;
			img: Phaser.GameObjects.Image;
			deco?: Phaser.GameObjects.Image;
			zone?: Phaser.GameObjects.GameObject;
			it?: Interactable;
		}
	>();
	private animals!: Phaser.GameObjects.Group; // animals live in their own layer so a
	private animalSig = ''; // routine refresh doesn't reset their wandering
	private interactables: Interactable[] = [];
	private nodes: NodeDef[] = [];
	// Nodes and placements are DIFFED, for the same reason terrain is (above) and
	// with the same shape. They were torn down and rebuilt in full on every
	// world-dirty — every gather, dig, place and weather tick — so the cost of one
	// action scaled with everything the player had ever built. Reviewers described
	// it exactly: "any time there were too many resources on the screen my game
	// would come to a screeching halt, especially as you're building and placing
	// way more items." Each rebuild also re-created an infinite tween per node and
	// per harvest-ready plant, and re-attached every pointer handler.
	//
	// Keyed by id plus everything the sprites bake in, so anything that actually
	// changed is still rebuilt and anything that did not is left alone. Placing
	// item #200 now costs what item #1 cost.
	private nodeLayer!: Phaser.GameObjects.Group;
	private nodeEntries = new Map<string, { key: string; container: Phaser.GameObjects.Container; it: Interactable }>();
	private placementLayer!: Phaser.GameObjects.Group;
	private placementSprites = new Map<string, PlacementEntry>();
	private lastPrompt = '';
	private unsubs: Array<() => void> = [];
	// --- per-frame caches (perf) ---------------------------------------------
	// The frame loop used to rebuild these every tick. They all change only when
	// the world does, so they are memoised against the identity of the array they
	// are derived from: a new state object means a rebuild, otherwise a hit.
	private frameTime = 0;
	private nodeStateMap: Map<string, any> | null = null;
	private nodeStateSrc: unknown = null;
	private fireCache: { x: number; y: number }[] | null = null;
	private fireCacheSrc: unknown = null;
	private fireCacheArea = '';
	private hintKeyCache = ''; // '' = needs recompute
	// A controller's A press, queued by the 'pad-interact' bridge event and spent
	// by the next handleInteraction() — the same frame-edge a JustDown key gives.
	private padInteract = false;
	/** A controller's A is down right now (pad-interact until pad-interact-up). */
	private padInteractHeld = false;
	/** An interact press on something with a hold action, waiting to see whether
	 *  it is a tap or a hold. */
	private holdIt: Interactable | null = null;
	private holdAt = 0;
	/** The dogs in this area, and the one walking with you (src/game/dogWalk.ts). */
	private dogWalker: DogWalker | null = null;
	/** Re-used each frame for the dog nearest the caretaker. */
	private dogIt: Interactable | null = null;
	// Controller aiming. A controller has no pointer to wave around, so world
	// actions land on a TILE beside the caretaker: the one they face, nudged up
	// to AIM_REACH tiles with the right stick. Walking snaps it back in front.
	private padFacing = { x: 0, y: 1 };
	private padAim = { x: 0, y: 1 };
	private static readonly AIM_REACH = 3;
	// id -> habitat-object def (see objectDefs). Keyed by the data array's identity
	// AND the active wording, because the one synthetic def carries a localized name.
	private objectDefMap: Map<string, HabitatObjectDef> | null = null;
	private objectDefSrc: unknown = null;
	private objectDefLocale = '';
	// `area:x,y` -> the placement standing on that tile (see placementAt).
	private placementByTile: Map<string, Placement[]> | null = null;
	private placementByTileSrc: unknown = null;
	// The interior room, which is a pure function of the area + the home config.
	private roomCache: RoomSpec | null = null;
	private roomCacheArea = '';
	private roomCacheHome: unknown = null;
	private roomCacheData: unknown = null;
	/** A station's tier, so an upgrade bought while outside redraws its rooms. */
	private roomCacheTier = 0;
	// The object id currently being placed or moved (see activeObjectId).
	private activeIdCache: string | null = null;
	private activeIdMoving: string | null = null;
	private activeIdPlacing: string | null = null;
	private activeIdSrc: unknown = null;
	/** Ring of reusable floating labels — see floatText(). */
	private floatLabels: Phaser.GameObjects.Text[] = [];
	private floatNext = 0;
	private static readonly FLOAT_POOL = 8;
	// One-shot gather effects (tool swing + flying items) reuse a ring too — see
	// fxSprite(). Sized to cover a burst: a gather spends up to 4 of these and each
	// animation runs ~600ms, so this holds roughly a second of fast gathering
	// before the ring wraps and clips the oldest effect.
	private fxSprites: Phaser.GameObjects.Image[] = [];
	private fxNext = 0;
	private static readonly FX_POOL = 24;
	// Terraform specks are Arcs, not Images, so they need their own ring. A dig
	// throws 6 at once and each lives ~380-580ms.
	private fxSpecks: Phaser.GameObjects.Arc[] = [];
	private speckNext = 0;
	private static readonly SPECK_POOL = 24;
	private lastGateCheckAt = 0;
	private lastFocusX = Infinity;
	private lastFocusY = Infinity;
	private lastFocusLabel: string | null = null;
	private lastFocusSource: 'near' | 'hover' | null = null;
	private hasFocusHistory = false;

	private placementObjectId: string | null = null;
	private movingPlacementId: string | null = null;
	private sleeping = false;
	// Where the caretaker is sitting, if they are: the seat's own center, which is
	// what standing up steps them off. See sitOn().
	/** The seat the caretaker is in, and whether it is one they LIE in (a hammock)
	 *  rather than sit on — which changes the pose, the tilt, and what the animals
	 *  that come over do once they get here. */
	private sitting: { x: number; y: number; recline?: boolean } | null = null;
	// Click to move (playtest: a tester asked to be able to click a spot and walk
	// there rather than only steering with the keys). Set by a click on open
	// ground, on something too far away to use, or on a tile a tool cannot reach
	// yet; walked toward in handleMovement through the same collision as the keys,
	// and dropped the moment any key, stick or joystick asks for movement. The
	// rules for when a walk ends live in clickWalk.ts.
	private walk = new ClickWalk(() => this.hideMoveMarker());
	private moveMarker: Phaser.GameObjects.Graphics | null = null;
	// When the caretaker sat down. Sitting still is the one thing in the game
	// that pays for doing nothing — animals with a reason to be near this seat
	// work their way over (see the stillness block in worldRules.ts, which
	// decides which ones and how long they take). Nothing about it is recorded:
	// the company IS the reward, so there is no counter here to farm.
	private stillSince: number | null = null;
	// Where the caretaker was standing when they stopped walking, once they have
	// been stopped long enough for EMBER_WATCH_STILL_MS to count it — the Warmth
	// 7 ability, which is a seat you do not have to have brought with you. Null
	// whenever they are moving, sitting, sleeping or placing something. The
	// gathering reads `stillAnchor()`, which is this or the seat, so every rule
	// below stayed exactly one rule.
	private standingStill: { x: number; y: number } | null = null;
	/** How long the caretaker has been stood in one place, for the above. */
	private idleSince: number | null = null;
	/** Whether Ember Watch was on when they stopped — asked once per stop rather
	 *  than once per frame. See noteStandingStill(). */
	private idleWatch = false;
	/** Animals currently making their way over, capped at approachMaxFor(). */
	private approaching = new Set<Phaser.GameObjects.Image>();
	/** Places animals go on errands in this area: pond banks, habitat they
	 *  need, plants and shelter (animalLife.ts). Rebuilt with the terrain. */
	private lifeSpots: LifeSpot[] = [];

	private ghost: Phaser.GameObjects.Container | null = null;
	private placeRotation = 0; // degrees (0/90/180/270) applied to the object being placed/moved
	private moveAccum = 0;
	private lastSynced = { x: 0, y: 0 };
	// tile key -> scene clock reading when we last sent a shaping command for it
	// (see terraformRepeatGuard)
	private lastTerraformAt = new Map<string, number>();
	// ONE timer for the whole preserve's growth, not one per plant.
	//
	// drawPlacements() used to call this.time.delayedCall() per still-growing plant
	// and per regrowing plant. Nothing ever removed those timers, and
	// drawPlacements() re-runs on EVERY refreshDynamic() — which is every gather,
	// dig, place and weather tick. So a plant growing across 50 actions accumulated
	// 50 identical timers, all due at the same instant, each one forcing a full
	// rebuild and emitting plant-matured (a RecalcBiome POST + a full GameState
	// refetch). N rebuilds x M growing plants, detonating together.
	//
	// That is the "planted too many plants and it dropped to 1 fps, had to refresh"
	// and "a tree grew and I had to save and quit" report. Tracking only the EARLIEST
	// upcoming growth event and re-deriving it on each rebuild makes the cost one
	// timer, regardless of how many plants are in the ground or how long the
	// session has run.
	private growthTimer: Phaser.Time.TimerEvent | null = null;
	/** Epoch ms of the soonest pending growth event, or 0 when nothing is due. */
	private nextGrowthAt = 0;
	/** True when the soonest event is a plant finishing growing (habitat changed,
	 *  so the biome needs re-evaluating) rather than merely becoming harvestable. */
	private nextGrowthMatures = false;
	/** Set when a fired growth event was a maturation, read by the coalesced flush.
	 *  Survives fn replacement in scheduleFlush, which keeps only the last closure. */
	private grownPending = false;
	// Same check api.ts uses to pick the desktop transport. Read once: the preload
	// sets it long before any scene is constructed.
	private readonly isDesktopBuild = !!(globalThis as any).wildWillowsDesktop?.isDesktop;
	// How long the player has to keep moving before their position is saved.
	//
	// SPLIT BY PLATFORM, deliberately. On desktop this write goes to the in-app
	// solo backend and costs a local file write, so the original 3s window is kept
	// exactly as it was — nothing about desktop play changes.
	//
	// On the web every save is an HTTP request through the Cloudflare Worker to
	// Harper, and at 3s a walking player generated up to 20 of them a minute — more
	// than heartbeats and real actions combined, and the single largest source of
	// requests the game makes. 10s costs at most ten seconds of walking on a hard
	// crash (a clean close still flushes, see flushPosition below) and cuts the
	// rate to 6/min. This is a background convenience save, not gameplay state:
	// every action that matters sends its own position with it.
	private readonly syncEverySec = this.isDesktopBuild ? 3 : 10;
	private activeTool = 'basket';
	private highlight!: Phaser.GameObjects.Container;
	/** The highlight ring's infinite pulse, held so it can be parked while the
	 *  ring is hidden (which is most of the time) — see syncRingPulse(). */
	private ringPulse?: Phaser.Tweens.Tween;
	private tileCursor!: Phaser.GameObjects.Image;
	// The interactable the pointer is currently hovering (for hover feedback), and
	// a signature of the last dynamic-layer build so redundant world-dirty events
	// (boot nudges, unrelated saves) don't tear down and rebuild every sprite/tween.
	private hoveredIt: Interactable | null = null;
	private lastGateInfo: string | null = null;
	private dynamicSig = '';
	private isTouch = false;
	/** Draw scale of the camp building (tent, then a house that grows with
	 *  Space). Its collision footprint is sized from this. */
	private campScale = 0.85;
	/** Small props you bump into rather than walk through: chests and the camp
	 *  signpost (playtest: "you can walk through the sign and chest"). Held by
	 *  sprite, so anything destroyed by a repaint drops out on its own. */
	private solidProps = new Set<Phaser.GameObjects.Image>();
	/** Last tile written to `data-player-tile` (see publishTile). */
	private lastTileAttr = '';
	private alive = false; // true between create() and shutdown (scene.isActive() is false DURING create)
	/** Unique per scene instance, so queued flushes are namespaced to the scene
	 *  that queued them and can't fire against a restarted one. */
	private readonly sceneUid = ++WorldScene.instances;
	private static instances = 0;
	private waterTiles = new Set<string>();
	private waterTileCenters: { x: number; y: number }[] = []; // pixel centers of open-water tiles
	private bridgeTiles = new Set<string>();
	// Weather visuals: a camera-locked full-screen weather-color tint and a
	// world-locked rain/snow particle emitter, swapped when the weather changes.
	private weatherOverlay?: Phaser.GameObjects.Rectangle;
	private weatherEmitter?: Phaser.GameObjects.Particles.ParticleEmitter;
	/** Runs the color/alpha cross-fade between two weathers. */
	private weatherFade?: Phaser.Tweens.Tween;
	/** Overlay color we're currently showing, so a fade can start from it. */
	private weatherOverlayColor = 0xffffff;
	private weatherSig = '';
	// Day/night: a second full-screen tint that eases through dawn → day → dusk →
	// night → dawn over the play-time day. lightState is the value being tweened.
	private lightOverlay?: Phaser.GameObjects.Rectangle;
	private lightTween?: Phaser.Tweens.Tween;
	private lightState = { r: 255, g: 255, b: 255, a: 0 };
	private lightPhase = ''; // current day phase the tint is set to (dawn/day/dusk/night)
	// Warm "sky glow" gradient (dawn/dusk): a top-weighted overlay so a strong
	// sunset colors the top of the view without washing the whole ground brown.
	private skyOverlay?: Phaser.GameObjects.Image;
	private skyTween?: Phaser.Tweens.Tween;
	// Night lights: things that genuinely push back the dark. A screen-sized
	// RenderTexture (off-list) is stamped each frame with one radial gradient
	// per light source — the player's headlamp (if crafted) and every lit
	// campfire — and drives ONE inverted bitmap mask on the night tint (WebGL
	// only), carving a pool of true daylight color around each light.
	// lampGlow is the headlamp's warm additive halo (works on any renderer);
	// campfires already carry their own halo from drawPlacements.
	private lampGlow?: Phaser.GameObjects.Image;
	// Every lantern, string light and lantern row standing in this area carries a
	// small warm halo built with its placement (attachLightGlow). They are held
	// here so the night can turn them up and down together, and so the light mask
	// can stamp them without walking the placement list: the placement owns each
	// one, so a rebuilt or removed light takes its halo with it and this list is
	// pruned of the dead on the next update.
	private lampGlows: Phaser.GameObjects.Image[] = [];
	private lightMaskRT?: Phaser.GameObjects.RenderTexture;
	private lightBrush?: Phaser.GameObjects.Image;
	private lightBitmapMask?: Phaser.Display.Masks.BitmapMask;
	private skyState = { r: 255, g: 200, b: 150, a: 0 };
	// Free-running day clock (mirrors the HUD's DayTimer): advances on wall time so
	// the cycle keeps moving even when idle, and re-syncs when the snapshot's day moves.

	constructor() {
		super('world');
	}

	init(data: any) {
		this.area = data?.area || bridge.shared.state?.player.area || 'meadow';
	}

	private get isHome() {
		return this.area === 'home';
	}

	/** The wild-biome id this trail-tent interior belongs to (null outside tents). */
	private get tentBiome(): string | null {
		const m = /^tent-([a-z][a-z-]*)$/.exec(this.area);
		return m ? m[1] : null;
	}

	/** The biome whose station interior this is (null outside stations). */
	private get stationBiome(): StationBiome | null {
		return stationAreaBiome(this.area);
	}

	/** Inside any interior — the home, a trail tent, or a station. */
	private get isIndoors() {
		return this.isHome || !!this.tentBiome || !!this.stationBiome;
	}

	/** The interior room for wherever we are: the home's configured room, or the
	 *  fixed tent-sized room of a trail tent. */
	private roomSpec(): RoomSpec {
		// Indoors this is asked up to five times a frame — the movement blocking
		// check wants the walls, canPlaceAt wants the floor — and each call built a
		// fresh twelve-field object, homeRoom() re-walking the style and space
		// tables out of the data files to do it.
		//
		// It is a pure function of the area and the home config, and both are
		// swapped wholesale when a new state is adopted (never mutated in place),
		// so memoise against their identity exactly the way firesHere() does: a new
		// state object means a rebuild, anything else — including a live recolor,
		// which comes back as a new state — is a hit.
		const home = bridge.shared.state?.player?.home;
		const data = bridge.shared.data;
		const tierNow = this.stationBiome ? stationTier(bridge.shared.state?.player, this.stationBiome) : 0;
		if (
			this.roomCache &&
			this.roomCacheArea === this.area &&
			this.roomCacheHome === home &&
			this.roomCacheData === data &&
			this.roomCacheTier === tierNow
		) {
			return this.roomCache;
		}
		this.roomCacheArea = this.area;
		this.roomCacheHome = home;
		this.roomCacheData = data;
		this.roomCacheTier = tierNow;
		this.roomCache = this.stationBiome
			? this.stationRoom(this.stationBiome)
			: this.tentBiome
				? this.tentRoom()
				: this.homeRoom();
		return this.roomCache;
	}

	/** A station's interior at its current tier: the tier's floor plan from
	 *  src/stations.ts, in the station's own plank colors. Decor follows the tier,
	 *  so the trim and the rugs arrive with the upgrades; light stays at 1 so
	 *  drawHomeRoom skips the house's windows and hearth (a station's own windows
	 *  and lamps are drawStationDressing's). */
	private stationRoom(biome: StationBiome): RoomSpec {
		const tier = Math.max(1, stationTier(bridge.shared.state?.player, biome));
		const layout = layoutOf(tierDef(biome, tier).plan, OUT_W, OUT_H);
		const paint: RoomPaint = STATIONS[biome].paint;
		return {
			...layout,
			...paint,
			paint: Object.fromEntries(layout.rooms.map((r) => [r.id, paint])),
			decor: tier,
			light: 1,
		};
	}

	/** Trail-tent interior: the starter-tent footprint with canvas-y colors —
	 *  decor/light pinned to 1 so drawHomeRoom skips the house-only flourishes. */
	private tentRoom(): RoomSpec {
		const layout = layoutOf({ inner: { w: 6, h: 5 } }, OUT_W, OUT_H);
		const paint: RoomPaint = {
			floor: '#c8b088', // groundcloth
			wall: '#8a7c5a', // weathered canvas — warm tan, just a whisper of olive
			accent: '#e3c75f',
			rug: '#b5707a',
		};
		return {
			...layout,
			...paint,
			paint: Object.fromEntries(layout.rooms.map((r) => [r.id, paint])),
			decor: 1,
			light: 1,
		};
	}

	/**
	 * The current home's floor plan + cosmetics.
	 *
	 * The geometry comes from the Space level's plan in the shipped data, laid out
	 * by the same function the server decides with — so what the ghost says is
	 * placeable is what the server accepts.
	 *
	 * Paint resolves per room, most specific first: what the player painted THIS
	 * room, else what they painted the house, else the style's own palette. That
	 * chain is why a house painted before it had rooms comes out all one color,
	 * and why a nook painted at Space 3 keeps its color at Space 4.
	 */
	private homeRoom(): RoomSpec {
		const home =
			bridge.shared.state?.player?.home || ({ style: 'cabin', space: 1, comfort: 1, decor: 1, light: 1 } as any);
		const data = bridge.shared.data;
		const styles = data?.homeStyles || {};
		const style = styles[home.style] || styles.cabin || { floor: '#c9a373', wall: '#9c7a52', accent: '#b5707a' };
		const spaceLevels = data?.homeTracks?.space?.levels || [];
		const layout = layoutOf(spaceLevels[(home.space || 1) - 1] as PlanDef, OUT_W, OUT_H, home.light || 1);
		const house = home.colors || {};
		const paint: Record<string, RoomPaint> = {};
		for (const room of layout.rooms) {
			const own = home.roomColors?.[room.id] || {};
			const accent = own.accent || house.accent || style.accent;
			paint[room.id] = {
				floor: own.floor || house.floor || style.floor,
				wall: own.wall || house.wall || style.wall,
				accent,
				rug: own.rug || house.rug || accent,
			};
		}
		return {
			...layout,
			...(paint[layout.rooms[0].id] as RoomPaint),
			paint,
			decor: home.decor || 1,
			light: home.light || 1,
		};
	}

	/** The paint for the room covering a tile — falling back to the main room's,
	 *  which is what a wall tile between two rooms and a corner both wear. */
	private paintAt(r: RoomSpec, tx: number, ty: number): RoomPaint {
		const room = roomAt(r, tx, ty) || wallRoomOf(r, tx, ty);
		return (room && r.paint[room.id]) || r.paint[r.rooms[0].id];
	}

	/**
	 * World dimensions for any area. Outdoor biomes read their size from
	 * data/biomes.json (`grid`); the home interior stays at the base 30×20.
	 * Alpine adds an impassable mountain band on top; coastal reserves ocean
	 * columns on the east.
	 */
	private dimsOf(area: string) {
		return areaDimsOf(area, bridge.shared.data?.biomes);
	}
	private get cols() {
		return this.dimsOf(this.area).cols;
	}
	private get baseRows() {
		return this.dimsOf(this.area).baseRows;
	}
	private get worldW() {
		return this.cols * TILE;
	}
	private get worldH() {
		return this.rows * TILE;
	}
	// Graywind Heights reserves a band of rows at the top for an impassable
	// mountain range. The area grows downward by the same amount so the playable
	// region stays the same size as every other biome.
	private get mtnRows() {
		return this.area === 'alpine' ? MTN_ROWS : 0;
	}
	private get playTop() {
		return this.mtnRows;
	}
	// Pelican Shore reserves a band of columns on the east for the open ocean
	// (impassable). landRight is the first ocean column — playable land is
	// columns 1..landRight-1.
	private get oceanCols() {
		return this.oceanColsOf(this.area);
	}
	private get landRight() {
		return this.cols - this.oceanCols;
	}
	private get rows() {
		return this.baseRows + this.mtnRows;
	}
	private biomeDef(id = this.area): BiomeDef | undefined {
		return bridge.shared.data?.biomes.find((b) => b.id === id);
	}
	/**
	 * id -> habitat-object def, for the O(1) lookups objectDef() hands out.
	 *
	 * objectDef() is one of the busiest functions in the scene: the frame loop asks
	 * it about whatever is on the cursor, drawPlacements() asks it once per
	 * placement on every repaint, and refreshDynamic() asks it once per placement
	 * again just to find the bridges. Every one of those was a linear scan of
	 * habitatObjects with a fresh closure per call — and the 'workbench' branch was
	 * worse still: a new object literal AND a fresh i18n lookup, every time.
	 *
	 * Rebuilt when the data array is swapped (it is loaded once and replaced
	 * wholesale, never mutated) or when the wording changes underneath the
	 * synthetic def — a locale switch and the plain-language toggle both re-word
	 * it, and both are in the key.
	 */
	private objectDefs(): Map<string, HabitatObjectDef> {
		const defs = bridge.shared.data?.habitatObjects;
		const loc = getLocale() + (isSimpleText() ? ':simple' : '');
		if (this.objectDefMap && this.objectDefSrc === defs && this.objectDefLocale === loc) return this.objectDefMap;
		const map = new Map<string, HabitatObjectDef>();
		for (const o of defs || []) map.set(o.id, o);
		// The crafting station is a permanent fixture of the camp, not something the
		// data files describe. Written LAST so it still wins over a same-named entry,
		// which is what the old id === 'workbench' early return did.
		map.set('workbench', {
			id: 'workbench',
			name: t('game.object.craftingStation'),
			shape: 'workbench',
			placement: 'outdoor',
		} as any);
		this.objectDefMap = map;
		this.objectDefSrc = defs;
		this.objectDefLocale = loc;
		return map;
	}

	private objectDef(id: string): HabitatObjectDef | undefined {
		return this.objectDefs().get(id);
	}

	/** Localized display name of a biome (content overlay wins; data name, then a literal, as fallback). */
	private biomeName(id: string, fallback: string): string {
		return content('biome', id, 'name', this.biomeDef(id)?.name || fallback);
	}

	/** What opening a biome takes, as the trail signs read it. */
	private unlockLabel(id: string): string {
		return content('biome', id, 'unlock.label', this.biomeDef(id)?.unlock?.label || '');
	}

	/**
	 * Boot the scene.
	 *
	 * Each install* below owns one subsystem: it builds what that subsystem needs,
	 * and where it reaches outside the scene it pushes its own teardown onto
	 * `unsubs`, so nothing has to be remembered in two places. shutdown() runs that
	 * list and then releases what the scene owns outright.
	 *
	 * The ORDER here is load-bearing and matches what the single create() did:
	 * textures before anything draws, groups before drawGround(), the player before
	 * the camera can follow it.
	 */
	create(data: any) {
		this.alive = true;
		this.resetTransientState();
		this.installTextures();
		this.isTouch = this.sys.game.device.input.touch && !this.sys.game.device.os.desktop;
		this.installCamera();
		this.installLayers();
		this.installPlayer(data);
		this.installKeyboard();
		this.installPad();
		this.installFocusGuards();
		const applyRingMotion = this.installHighlight();
		this.installLiveSettings(applyRingMotion);
		this.installTweenSweep();
		this.installFirstPaint();
		this.installBridgeEvents();
		this.installClocks();
		this.installPointer();
		this.installDogs();
		this.events.once('shutdown', () => this.shutdown());
	}

	/** Clear what a restarted scene must not inherit from the instance it just was.
	 *  scene.restart() reuses this object, so stale (now-destroyed) overlay, emitter
	 *  and pooled-object references have to go before the fresh ones are built. */
	private resetTransientState() {
		// scene.restart() reuses this instance, so stale (now-destroyed) weather
		// overlay/emitter references must be cleared before they're recreated.
		this.weatherOverlay = undefined;
		this.weatherEmitter = undefined;
		this.weatherFade = undefined; // the scene owns the tween; it dies with it
		this.weatherOverlayColor = 0xffffff;
		this.weatherSig = '';
		this.lightOverlay = undefined;
		this.lightTween = undefined;
		this.lightPhase = '';
		this.skyOverlay = undefined;
		this.skyTween = undefined;
		this.lampGlow = undefined;
		this.lampGlows = [];
		this.sitting = null; // a fresh area starts you on your feet
		// A walk belongs to the area it was clicked in: its spot, its action and its
		// ring are all in a world that is gone. The ring first, so ending the walk
		// does not reach for a destroyed one.
		this.moveMarker = null;
		this.walk.cancel();
		this.endStillness();
		this.lightMaskRT = undefined;
		this.lightBrush = undefined;
		this.lightBitmapMask = undefined;
		this.dynamicSig = ''; // force a full dynamic rebuild on (re)create
		// Same, and it is the one that bit: the animal layer is a fresh, EMPTY group
		// after a restart, but a field initializer only runs at construction, so the
		// signature describing the cast this instance drew last time survived into
		// it. Going indoors restarts the scene and returns from refreshDynamic before
		// the animal block, so animalSig was still the outdoor area's — and stepping
		// back out computed that identical signature, read "nothing changed", and
		// skipped the paint. Every animal was gone until the cast itself changed.
		this.animalSig = '';
		// Same restart hazard as the overlays above: the float-text ring is holding
		// Text objects that belonged to the scene this instance just was.
		this.floatLabels = [];
		this.floatNext = 0;
		this.fxSprites = [];
		this.fxNext = 0;
		this.fxSpecks = [];
		this.speckNext = 0;
	}

	/** Rasterize every procedural texture, then snapshot the ones the DOM UI needs
	 *  as data URLs. Nothing else in create() may draw before this runs. */
	private installTextures() {
		makeBaseTextures(this);
		makeObjectTextures(this);
		makeAnimalTextures(this);
		makeNodeTextures(this);
		snapshotResourceIcons(this); // cache resource sprites as data URLs for the DOM UI
		snapshotObjectIcons(this); // …and object sprites, for the crafting/planting menus
	}

	private installCamera() {
		// Indoors the camera stays clamped to the room; outdoors it's unbounded so
		// the caretaker is always centered — never hidden under the fixed UI.
		if (this.isIndoors) this.cameras.main.setBounds(0, 0, this.worldW, this.worldH);
		else this.cameras.main.removeBounds();
		this.cameras.main.setBackgroundColor('#26301f');
		this.applyZoom();
		// The ScaleManager is GAME-global, so it outlives this scene. The scene is
		// restarted on every area transition and on every graphics-quality change,
		// so an un-removed handler here leaked one dead scene per restart — each
		// one still firing applyZoom() against a torn-down camera on every resize.
		const onScaleResize = () => this.applyZoom();
		this.scale.on('resize', onScaleResize);
		this.unsubs.push(() => this.scale.off('resize', onScaleResize));
	}

	private installLayers() {
		// groups must exist before drawGround(): the home room is now drawn into the
		// dynamic group so it can be repainted live when you use the paint tool.
		this.dynamic = this.add.group();
		this.animals = this.add.group();
		// Fresh group per create() — the old sprites went with the previous scene,
		// so the diff map has to start empty or it would track destroyed objects.
		this.terrain = this.add.group();
		this.terrainSprites.clear();
		// Same contract as terrain: fresh groups per create(), so the diff maps never
		// track sprites that went with the previous scene.
		this.nodeLayer = this.add.group();
		this.nodeEntries.clear();
		this.placementLayer = this.add.group();
		this.placementSprites.clear();
	}

	/** Ground, the caretaker, and where they are standing when the scene opens. */
	private installPlayer(data: any) {
		this.drawGround();
		const playerKey = makePlayerTexture(this, bridge.shared.state?.player.appearance);
		this.playerShadow = this.img(0, 0, 'shadow').setDepth(2);
		this.player = this.img(0, 0, playerKey).setDepth(1000);
		let spawn = data?.spawn || this.savedSpawn();
		// stepping into an interior (home or trail tent): stand just inside the door
		if (this.isIndoors) {
			const r = this.roomSpec();
			spawn = { x: r.doorX + 0.5, y: r.doorY + 0.2 };
		}
		this.player.setPosition(spawn.x * TILE, spawn.y * TILE);
		// The save now holds THIS position, not the one it was holding a moment ago.
		//
		// changeArea() posts the outgoing area's coordinates alongside the incoming
		// area name (it has no way to know where the scene will put you), so between
		// a transition and the first half-tile of walking the server's idea of where
		// you are is a leftover from the area you just left. savedSpawn() reads that
		// row, so anything that rebuilt the scene in that window — a reload, most
		// obviously — resumed you at a position from the previous area. Landing the
		// arrival straight away closes the window; lastSynced is set alongside so a
		// boot (where the spawn came FROM the save) doesn't post it straight back.
		this.lastSynced = { x: spawn.x, y: spawn.y };
		if (data?.spawn) bridge.emit('player-moved', { x: spawn.x, y: spawn.y });
		this.cameras.main.startFollow(this.player, true, 0.12, 0.12);
		this.startLeaves();
		this.startFireflies();
	}

	/** Would feet at (px, feetY) stand inside a chest or the camp signpost? Only
	 *  the base of the sprite is solid, so you still walk behind the top of it. */
	private hitsSolidProp(px: number, feetY: number): boolean {
		for (const img of this.solidProps) {
			if (!img.active) {
				this.solidProps.delete(img);
				continue;
			}
			const base = img.y + img.displayHeight * 0.5;
			if (Math.abs(px - img.x) < img.displayWidth * 0.42 && feetY > base - 12 && feetY < base + 3) return true;
		}
		return false;
	}

	private installKeyboard() {
		// Arrows, Space, Esc, Shift are fixed. Movement (WASD by default) and the
		// interact key are player-rebindable (see keybindings.ts); the arrows always
		// move too, so a rebind can never strand the player. Rebuilt on any prefs change.
		this.keys = this.input.keyboard!.addKeys('UP,DOWN,LEFT,RIGHT,SPACE,ESC,SHIFT');
		this.rebindMoveKeys();
		this.unsubs.push(subscribePrefs(() => this.rebindMoveKeys()));
		this.input.keyboard!.on('keydown-ESC', () => {
			if (this.placementObjectId || this.movingPlacementId) bridge.emit('placement-exited');
		});
		// + / − zoom the camera window in and out a little. Scene keyboard input is
		// already disabled while a text field has focus, so typing never zooms.
		this.input.keyboard!.on('keydown', (e: KeyboardEvent) => {
			if (e.key === '+' || e.key === '=') this.nudgeZoom(ZOOM_STEP);
			else if (e.key === '-' || e.key === '_') this.nudgeZoom(1 / ZOOM_STEP);
			// "\" (the key under Delete) turns the object you're placing or moving a
			// quarter-turn; the ghost preview rotates so you can line it up first.
			// "/" is accepted too. Only paths/fences/bridges/furniture rotate — trees,
			// flowers, rocks and radial decor always sit upright.
			else if (
				(e.key === '\\' || e.code === 'Backslash' || e.key === '/' || e.code === 'Slash') &&
				(this.placementObjectId || this.movingPlacementId)
			) {
				e.preventDefault();
				this.rotateHeld(1);
			}
		});
	}

	/** Turn the object being placed or moved a quarter-turn (dir 1 = clockwise).
	 *  Shared by the \\ key and the controller's d-pad. */
	private rotateHeld(dir: 1 | -1) {
		if (!this.placementObjectId && !this.movingPlacementId) return;
		if (!this.activeRotatable()) {
			bridge.emit('toast', {
				text: t('game.toast.noRotate'),
				kind: 'info',
			});
			return;
		}
		this.placeRotation = (this.placeRotation + (dir === 1 ? 90 : 270)) % 360;
		const preview = this.ghost && ((this.ghost as any).preview as Phaser.GameObjects.Image | undefined);
		preview?.setRotation(Phaser.Math.DegToRad(this.placeRotation));
	}

	/**
	 * The dogs (src/dogs.ts, src/game/dogWalk.ts). They roam the whole preserve,
	 * and the one you asked along follows you. A tap pets; a hold asks it to
	 * follow, or to go off exploring, by key, A or a press on the dog itself.
	 */
	private installDogs() {
		this.dogWalker = new DogWalker(this, {
			tap: (biome) => this.petDog(biome),
			hold: (biome) => this.toggleFollow(biome),
			allowed: () => !bridge.shared.uiBlocking && !this.placementObjectId && !this.movingPlacementId,
			blocked: (x, y) => this.walkBlocked(x, y),
			bounds: () => ({
				x0: 24,
				y0: this.playTop * TILE + 28,
				x1: (this.area === 'coastal' ? this.landRight * TILE : this.worldW) - 24,
				y1: this.worldH - 22,
			}),
		});
		this.syncDogs();
		this.unsubs.push(
			bridge.on('dogs-changed', () => this.syncDogs()),
			bridge.on('dog-companion-changed', () => this.syncDogs()),
		);
	}

	/** The opened areas, as the dogs last heard them (see the world-dirty flush). */
	private dogAreasSynced = '';
	private dogAreasKey() {
		return (bridge.shared.state?.player.unlockedBiomes || ['meadow']).join(',');
	}

	/**
	 * Bring the dogs in line with the save, this area and who is walking with you.
	 * Every area change (another biome, a station, the home, a tent) restarts the
	 * scene, and create() calls this through installDogs(); adopting, a dog asked
	 * along or let go, and a biome opening call it in place.
	 */
	private syncDogs() {
		const st = bridge.shared.state;
		if (!this.dogWalker || !st) return;
		this.dogAreasSynced = this.dogAreasKey();
		const pid = st.player.id;
		const along = getCompanion(pid);
		const dogs = Object.entries(st.player.dogs || {}).flatMap(([biome, owned]) =>
			owned
				? [
						{
							biome,
							breed: owned.breed,
							name: getDogName(pid, biome) || t(`panels.dogs.breeds.${owned.breed}.name`),
							companion: along === biome,
						},
					]
				: [],
		);
		// Roaming dogs keep to the open air: inside a station only the one
		// following you comes in.
		const here = this.isIndoors ? `${this.area}:inside` : this.area;
		const opened = new Set(st.player.unlockedBiomes || ['meadow']);
		const areas = [...(bridge.shared.data?.biomes || [])]
			.sort((a, b) => a.order - b.order)
			.map((b) => b.id)
			.filter((id) => opened.has(id));
		this.dogWalker.sync(here, dogs, this.player, areas);
	}

	/**
	 * Whether feet can stand at this point: open water (unless a bridge spans
	 * it), the ocean band on Pelican Shore, the camp building, solid props, the
	 * station, and indoors anything off the floor. The caretaker's walking and
	 * the roaming dogs both ask this.
	 */
	private walkBlocked(px: number, py: number): boolean {
		// indoors: the walls (anything off the floor) block movement — but the
		// door threshold (one tile below the floor, centered) is walkable so you
		// can step right up to the door before leaving.
		if (this.isIndoors) {
			const r = this.roomSpec();
			const tx = Math.floor(px / TILE),
				ty = Math.floor((py + 8) / TILE);
			// walkable = any room's floor, a doorway between two rooms, or the
			// threshold just outside the exit
			return !isWalkable(r, tx, ty);
		}
		if (this.area === 'coastal' && Math.floor(px / TILE) >= this.landRight) return true;
		// the camp building (tent/house) is solid — walk around it, not through it.
		// The footprint is the building's base as drawn, in pixels, sized by its
		// scale. It was a 4x3 tile box that ran a tile past the right wall and a
		// row behind the back wall, so the strip behind the tent couldn't be walked
		// (playtest). Behind it now, you pass behind the roof like any tree.
		if (this.area === 'meadow') {
			const s = this.campScale;
			const cx = CAMP.tent.x * TILE,
				cy = CAMP.tent.y * TILE;
			const feet = py + 8;
			if (Math.abs(px - cx) < 40 * s && feet > cy - 4 && feet < cy + 34 * s) return true;
		}
		if (this.hitsSolidProp(px, py + 8)) return true;
		// the station, at whatever tier is standing (src/structures.ts)
		if (isLiveStation(this.area) && stationBlocksAt(this.area, this.stationTierHere(), px, py + 8)) return true;
		const key = `${Math.floor(px / TILE)},${Math.floor((py + 8) / TILE)}`;
		return this.waterTiles.has(key) && !this.bridgeTiles.has(key);
	}

	/** Hold interact beside a dog: it follows you, or, if it already is, it goes
	 *  off exploring from here. One dog follows at a time. */
	private toggleFollow(biome: string) {
		const st = bridge.shared.state;
		if (!st) return;
		const pid = st.player.id;
		const before = getCompanion(pid);
		const following = before !== biome;
		setCompanion(pid, following ? biome : null);
		this.syncDogs();
		bridge.emit('dog-companion-changed');
		bridge.emit('dog-follow-changed', { biome, following, other: following && before ? before : null });
	}

	/**
	 * Round-Up (src/dogs.ts): walking past a ready gathering spot collects it, as
	 * long as it is right beside your path and the basket has room. One spot at a
	 * time, a few times a second, and only while you are actually walking, so it
	 * picks up what you pass rather than emptying the map around you. Water you
	 * dug is never rounded up: you would fill the basket walking along a stream.
	 */
	/** What the dev panel shows of the dogs here (bridge.shared.dogs), a few times a second. */
	private dogsAt = 0;
	private publishDogs() {
		if (this.frameTime - this.dogsAt < 300) return;
		this.dogsAt = this.frameTime;
		if (!this.dogWalker) {
			bridge.shared.dogs = null;
			return;
		}
		const { roams, dogs } = this.dogWalker.shown();
		bridge.shared.dogs = {
			roams,
			shown: dogs.map((d) => ({
				biome: d.biome,
				companion: d.companion,
				tiles: Math.round(Math.hypot(d.x - this.player.x, d.y - this.player.y) / TILE),
			})),
		};
	}

	private roundUpAt = 0;
	private roundUpFrom = { x: 0, y: 0 };
	private roundUpAsked = new Map<string, number>();
	private roundUpLast = 0;
	private roundUp() {
		if (this.frameTime - this.roundUpAt < 250) return;
		this.roundUpAt = this.frameTime;
		const st = bridge.shared.state;
		const data = bridge.shared.data;
		const moved = Math.hypot(this.player.x - this.roundUpFrom.x, this.player.y - this.roundUpFrom.y) > 3;
		this.roundUpFrom = { x: this.player.x, y: this.player.y };
		if (!st || !data || !moved || this.isIndoors || this.sitting || this.sleeping) return;
		if (this.placementObjectId || this.movingPlacementId || bridge.shared.uiBlocking) return;
		if (!dogPower(st.player, 'roundUp')) return;
		const reach = DOG_POWERS.roundUp.amount;
		const ptx = Math.floor(this.player.x / TILE);
		const pty = Math.floor((this.player.y + 12) / TILE);
		// Room in the basket, counted the cautious way: by each material's own
		// weight, so a pass never asks for more than the server will give.
		const weight = (id: string) =>
			ridesLight(st.player, id) ? 1 : data.resources.find((r) => r.id === id)?.weight || 1;
		const carried = Object.entries(st.player.inventory || {}).reduce((n, [id, q]) => n + (q || 0) * weight(id), 0);
		const room = st.inventoryCapacity - carried;
		const now = Date.now();
		if (now - this.roundUpLast < (DOG_POWERS.roundUp.everyMs ?? 0)) return;
		const node = roundUpPick(
			this.nodes,
			{ tx: ptx, ty: pty },
			{
				reach,
				ready: (n) => this.nodeAvailable(n),
				askedAt: this.roundUpAsked,
				now,
				room,
				weight,
			},
		);
		if (!node) return;
		this.roundUpAsked.set(node.id, now);
		this.roundUpLast = now;
		bridge.emit('collect-node', { biomeId: this.area, nodeId: node.id, resourceId: node.resourceId, alsoNodeIds: [] });
	}

	/**
	 * Keen Nose (src/dogs.ts): a small mark over every ready gathering spot
	 * within a few tiles. Refreshed a couple of
	 * times a second; the marks are cheap text glyphs kept in a map by id.
	 */
	private noseAt = 0;
	private noseMarks = new Map<string, Phaser.GameObjects.Text>();
	private keenNose() {
		if (this.frameTime - this.noseAt < 400) return;
		this.noseAt = this.frameTime;
		const st = bridge.shared.state;
		const want = new Map<string, { x: number; y: number }>();
		if (st && !this.isIndoors && dogPower(st.player, 'keenNose')) {
			const r = (DOG_POWERS.keenNose.reach ?? 8) * TILE;
			const near = (x: number, y: number) => Math.hypot(x - this.player.x, y - this.player.y) <= r;
			for (const node of this.nodes) {
				if (node.id.startsWith('dip-')) continue;
				const x = node.tx * TILE + 16;
				const y = node.ty * TILE + 16;
				if (near(x, y) && this.nodeAvailable(node)) want.set(`n:${node.id}`, { x, y: y - 24 });
			}
		}
		for (const [id, mark] of this.noseMarks)
			if (!want.has(id) || !mark.active) {
				mark.destroy();
				this.noseMarks.delete(id);
			}
		for (const [id, at] of want) {
			if (this.noseMarks.has(id)) continue;
			const mark = this.add
				.text(at.x, at.y, '✦', { fontFamily: 'sans-serif', fontSize: '13px', color: '#f2d06b' })
				.setOrigin(0.5)
				.setAlpha(0.9)
				.setDepth(at.y + 60);
			mark.setStroke('#3a2e14', 3);
			this.noseMarks.set(id, mark);
		}
	}

	private petDog(biome: string) {
		this.dogWalker?.pet(biome);
		bridge.emit('audio-sfx', { id: 'pickup' });
		bridge.emit('dog-petted', { biome });
	}

	/** Controller events from src/gamepad/GamepadLayer.tsx. */
	private installPad() {
		this.unsubs.push(
			bridge.on('pad-interact', () => {
				this.padInteract = true;
				this.padInteractHeld = true;
			}),
			bridge.on('pad-interact-up', () => {
				this.padInteractHeld = false;
			}),
			bridge.on('pad-cancel', () => {
				if (this.placementObjectId || this.movingPlacementId) bridge.emit('placement-exited');
			}),
			bridge.on('pad-rotate', (dir: number) => this.rotateHeld(dir < 0 ? -1 : 1)),
			bridge.on('pad-aim', (d: { x: number; y: number }) => {
				const r = WorldScene.AIM_REACH;
				this.padAim.x = Phaser.Math.Clamp(this.padAim.x + d.x, -r, r);
				this.padAim.y = Phaser.Math.Clamp(this.padAim.y + d.y, -r, r);
			}),
			bridge.on('pad-aim-reset', () => {
				this.padAim.x = this.padFacing.x;
				this.padAim.y = this.padFacing.y;
			}),
			bridge.on('pad-zoom', (dir: number) => {
				if (bridge.shared.uiBlocking) return;
				this.nudgeZoom(dir > 0 ? ZOOM_STEP : 1 / ZOOM_STEP);
			}),
			// Prompts and the in-world key badge switch between key caps and pad caps.
			subscribePad(() => {
				this.hintKeyCache = '';
				this.lastPrompt = '\u0000'; // force the bar to rebuild with the new caps
				if (this.interactBadge && !this.isTouch) this.interactBadge.setText(this.interactHintKey());
			}),
		);
		this.unsubs.push(() => {
			bridge.shared.placing = false;
			bridge.shared.playerScreen = null;
		});
	}

	private installFocusGuards() {
		// When the player is typing in a text field (passcode, save name, chest
		// amounts, feedback, …) the game must NOT eat those keystrokes for
		// movement. Disable the scene's keyboard (and Phaser's global key capture)
		// whenever a text input is focused, and restore it the moment focus leaves.
		/* The keyboard plugin outlives its own manager for a moment during teardown:
		 * the object is still there (so a `!kb` check passes) but kb.manager is
		 * already null, and enable/disableGlobalCapture writes preventDefault
		 * straight onto it. Dismantling the DOM moves focus, which fires focusout
		 * synchronously — before the shutdown handler below removes these listeners
		 * — so the window is real and easy to hit. Toggling a settings control is
		 * enough to land in it. Check the manager, not just the plugin. */
		const liveKeyboard = () => {
			if (!this.alive) return null;
			const kb = this.input?.keyboard as any;
			return kb && kb.manager ? (kb as Phaser.Input.Keyboard.KeyboardPlugin) : null;
		};
		const onFocusIn = (e: FocusEvent) => {
			if (!isTypingTarget(e.target)) return;
			const kb = liveKeyboard();
			if (!kb) return;
			kb.enabled = false;
			kb.disableGlobalCapture();
			kb.resetKeys(); // drop any held WASD so the player stops dead
		};
		const onFocusOut = (e: FocusEvent) => {
			if (!isTypingTarget(e.target)) return;
			const kb = liveKeyboard();
			if (!kb) return;
			kb.enabled = true;
			kb.enableGlobalCapture();
		};
		document.addEventListener('focusin', onFocusIn);
		document.addEventListener('focusout', onFocusOut);
		// A focused field that is REMOVED (closing the crafting panel with its search
		// box or a filter dropdown still focused) never fires focusout in Firefox, so
		// the keyboard stayed off and the caretaker stood frozen while the number keys,
		// which React handles, still switched tools (playtest, Firefox). Before any
		// key reaches Phaser, turn the keyboard back on if nothing typeable has focus.
		// Capture phase on window runs ahead of Phaser's own window listener.
		const onKeyCapture = () => {
			const kb = liveKeyboard();
			if (!kb || kb.enabled || isTypingTarget(document.activeElement)) return;
			kb.enabled = true;
			kb.enableGlobalCapture();
		};
		window.addEventListener('keydown', onKeyCapture, true);
		// If the window loses focus while a movement key is held (alt-tab, a click
		// outside the game, an OS overlay…) the keyup never reaches us and Phaser
		// keeps the key "down" forever. A stuck RIGHT then cancels every LEFT
		// press (vx sums to 0), which reads as "movement stopped working in one
		// direction" (playtest). Drop all held keys whenever focus goes away.
		const onWindowBlur = () => this.input.keyboard?.resetKeys();
		const onHidden = () => {
			if (document.visibilityState !== 'hidden') return;
			this.input.keyboard?.resetKeys();
			// Land the current position before the tab goes away. visibilitychange is
			// the last event that reliably fires on a tab close, so this is the flush
			// that lets syncEverySec be long on the web (see the field's comment).
			//
			// WEB ONLY. Electron fires this too (minimise, hide), but desktop kept the
			// 3s window, so there is at most three seconds of walking to rescue and
			// nothing to compensate for. Skipping it leaves desktop's behavior on hide
			// exactly what it was before this window was ever split.
			if (!this.isDesktopBuild && this.alive) this.flushPosition();
		};
		// The browser's right-click menu does the same without blurring the window:
		// the keyup lands on the menu, so a key held through a right-click stayed
		// down and the caretaker walked on alone until a refresh (playtest, twice).
		// Only when the menu really opens; a handler that suppressed it lets the
		// keyup through as normal.
		const onContextMenu = (e: MouseEvent) => {
			if (!e.defaultPrevented) this.input.keyboard?.resetKeys();
		};
		window.addEventListener('blur', onWindowBlur);
		window.addEventListener('contextmenu', onContextMenu);
		document.addEventListener('visibilitychange', onHidden);
		// A text box may already hold focus when this scene (re)starts — e.g.
		// changing areas or reloading while a panel's field is active.
		if (isTypingTarget(document.activeElement)) {
			// Route through the same guard — this runs during create(), which on an
			// area change happens while the previous scene is still unwinding.
			const kb = liveKeyboard();
			if (kb) {
				kb.enabled = false;
				kb.disableGlobalCapture();
			}
		}
		this.unsubs.push(() => {
			document.removeEventListener('focusin', onFocusIn);
			document.removeEventListener('focusout', onFocusOut);
			window.removeEventListener('keydown', onKeyCapture, true);
			window.removeEventListener('blur', onWindowBlur);
			window.removeEventListener('contextmenu', onContextMenu);
			document.removeEventListener('visibilitychange', onHidden);
		});
	}

	/** The nearest-interactable ring and key hint. Returns the callback that
	 *  re-reads reduce-motion, which installLiveSettings needs to call on a change. */
	private installHighlight(): () => void {
		// nearest-interactable highlight (pulsing ring + key hint)
		const ring = this.img(0, 0, 'ring').setTint(0xffe9a8);
		const badgeBg = this.add.circle(0, -30, 9.5, 0x2b3321, 0.92).setStrokeStyle(1.5, 0xffe9a8, 1);
		const badgeText = this.add
			.text(0, -30, this.isTouch ? '·' : this.interactHintKey(), {
				fontFamily: 'Quicksand, sans-serif',
				fontSize: '11px',
				color: '#f0e8d4',
				fontStyle: 'bold',
			})
			// render the key at the texture supersample density so it stays crisp when zoomed in
			.setResolution(TEX_SCALE)
			.setOrigin(0.5);
		// The optional verb pill to the right of the key ("E  Plant").
		const verbText = this.add
			.text(12, -30, '', {
				fontFamily: 'Quicksand, sans-serif',
				fontSize: '11px',
				color: '#f0e8d4',
				fontStyle: 'bold',
				backgroundColor: '#2b3321',
				padding: { x: 5, y: 2 },
			})
			.setResolution(TEX_SCALE)
			.setOrigin(0, 0.5)
			.setVisible(false);
		this.highlight = this.add.container(0, 0, [ring, badgeBg, badgeText, verbText]).setDepth(6000).setVisible(false);
		this.interactBadge = badgeText;
		this.interactVerb = verbText;
		this.ringPulse = this.tweens.add({
			targets: ring,
			scale: { from: 0.92 * INV_TEX_SCALE, to: 1.08 * INV_TEX_SCALE },
			alpha: { from: 0.95, to: 0.6 },
			duration: 700,
			yoyo: true,
			repeat: -1,
		});
		// Honor reduce-motion: hold the ring steady instead of pulsing. Whether the
		// tween actually runs is syncRingPulse's call now — it folds this pref
		// together with "is the ring even on screen".
		const applyRingMotion = () => {
			if (getPrefs().reduceMotion) ring.setScale(INV_TEX_SCALE).setAlpha(0.95);
			this.syncRingPulse();
		};
		applyRingMotion();
		return applyRingMotion;
	}

	private installLiveSettings(applyRingMotion: () => void) {
		// Re-apply motion-sensitive visuals when accessibility prefs change: toggling
		// reduce-motion adds/removes rain/snow particles (force a rebuild by clearing
		// the weather signature), pauses/resumes the highlight-ring pulse live, and
		// rebuilds the animal layer so breathing/gait tweens (which check the pref
		// at creation) are torn down or restored immediately.
		//
		// Gated on the two prefs this actually draws from. `subscribePrefs` fires for
		// EVERY preference, and the volume sliders emit a change per pixel of drag —
		// which used to tear down and rebuild every animal and weather particle ~60
		// times a second for a setting the world doesn't render. Comparing the values
		// we care about turns those drags into no-ops.
		let lastMotion = getPrefs().reduceMotion;
		let lastHint = getPrefs().interactHint;
		let lastQuality = getPrefs().graphicsQuality;
		const unsubPrefs = subscribePrefs((p) => {
			if (!this.alive) return;
			// Graphics Quality is not a repaint — it changes the canvas's PIXEL
			// DIMENSIONS, and much of what create() builds is sized in game pixels and
			// never rebuilt afterwards. The clearest casualty is lightMaskRT, the
			// screen-sized RenderTexture behind the night-light mask: it keeps its old
			// dimensions, so after a switch the firelight holes stop lining up with the
			// fires. The camera framing has the same shape of problem, and anything
			// screen-sized added later would inherit it silently.
			//
			// So don't chase each one — rebuild the scene, exactly as walking into a
			// biome does. Booting already in a mode has always rendered correctly, and
			// this makes switching INTO a mode land in that same state by construction,
			// rather than approximating it with a list of patches that has to be kept in
			// sync with every future screen-sized resource.
			if (p.graphicsQuality !== lastQuality) {
				lastQuality = p.graphicsQuality;
				lastMotion = p.reduceMotion;
				lastHint = p.interactHint;
				// Deferred a frame so PhaserGame has already resized the canvas — create()
				// must observe the NEW scale.width/height, and listener order between the
				// two subscribers isn't something to depend on.
				scheduleFlush(this.flushKey('quality'), () => {
					if (!this.alive) return;
					this.exitPlacement();
					// Restart in place: hand back the tile the caretaker is standing on, so
					// changing a display setting doesn't teleport them to the area's spawn
					// point (savedSpawn() would use the last SYNCED position, not the live one).
					this.scene.restart({
						area: this.area,
						spawn: { x: this.player.x / TILE, y: this.player.y / TILE },
					});
				});
				return;
			}
			if (p.reduceMotion === lastMotion && p.interactHint === lastHint) return;
			lastMotion = p.reduceMotion;
			lastHint = p.interactHint;
			// Coalesced to one rebuild per frame, and backed off automatically if it
			// turns out to be expensive on this save (see src/perf.ts).
			scheduleFlush(this.flushKey('prefs'), () => {
				if (!this.alive) return;
				this.weatherSig = '';
				this.applyWeather();
				applyRingMotion();
				this.rebuildAnimals();
			});
		});
		// Flipping a gear toggle takes effect immediately: the headlamp halo and
		// boots speed are read live each frame, and the binoculars' glint markers
		// are baked into the animal layer, so rebuild it here.
		// Only the binoculars change what the animal layer draws. Rebuilding on every
		// toggle redrew the whole cast at fresh spawn points, so switching the
		// headlamp on or off snapped every animal back across the field (playtest).
		let lastBinoculars = gearOn('binoculars');
		const unsubGear = subscribeGear(() => {
			if (!this.alive) return;
			const binoculars = gearOn('binoculars');
			if (binoculars === lastBinoculars) return;
			lastBinoculars = binoculars;
			scheduleFlush(this.flushKey('gear'), () => {
				if (!this.alive) return;
				this.rebuildAnimals();
			});
		});
		this.unsubs.push(unsubPrefs);
		this.unsubs.push(unsubGear);
	}

	private installTweenSweep() {
		// Safety net for orphaned tweens (see clearLayer for the full story).
		//
		// clearLayer handles the two layers that churn, but a tween is orphaned by
		// ANY destroy that doesn't kill it first — a peer avatar leaving, a future
		// sprite someone adds — and one missed site silently re-creates a leak that
		// only a re-login clears. That's the part players actually felt: it never
		// got better on its own.
		//
		// So sweep periodically and drop tweens whose targets are all dead. Cheap
		// (a walk over the active list every few seconds) and it makes the whole
		// class of bug self-correcting rather than something to rediscover.
		this.time.addEvent({ delay: TWEEN_SWEEP_MS, loop: true, callback: () => this.sweepOrphanedTweens() });
	}

	private installFirstPaint() {
		this.tileCursor = this.img(0, 0, 'ghost-ok').setDepth(5900).setVisible(false).setAlpha(0.8);

		this.refreshDynamic();
		// Fresh-login safety net: on login the scene can finish booting before the
		// saved game state has been handed to the bridge. When that happens the
		// world (placements, chests, terrain, animals) draws empty and previously
		// only filled in after the first place/dig forced a refresh. Keep repainting
		// until the save actually arrives so the preserve is there immediately.
		let tries = 0;
		const ensurePainted = () => {
			if (!this.alive) return;
			this.refreshDynamic();
			// Wait on the definitions too, not just the save: the animal layer needs
			// both, and they arrive independently.
			if (!animalsReady(bridge.shared.data, bridge.shared.state) && tries++ < 40)
				this.time.delayedCall(75, ensurePainted);
		};
		ensurePainted();
	}

	private installBridgeEvents() {
		// unlockedBiomes + home config are now part of the dynamic signature, so a
		// biome unlock (opens a gate) or a home upgrade (changes the camp building)
		// changes the sig and refreshDynamic rebuilds the static features in place —
		// no scene restart, no flash.
		this.unsubs.push(
			bridge.on('world-dirty', () => {
				if (!this.alive || !(this.dynamic as any)?.scene) return; // ignore events landing mid-restart
				// Coalesced to one repaint per frame. This fires on every gather, place
				// and dig, plus the five boot nudges from App.tsx and each weather tick,
				// so a burst used to run the whole refresh (which sorts and joins every
				// terrain tile and placement to build its signature) many times over
				// inside a single frame. One flush per frame is indistinguishable to the
				// player and drops that to once.
				scheduleFlush(this.flushKey('world'), () => {
					if (!this.alive || !(this.dynamic as any)?.scene) return; // re-check: a frame passed
					this.refreshDynamic();
					this.updateNodeVisuals();
					this.applyWeather();
					// Opening a biome restarts nothing, so the dogs hear about the new
					// area here: they add it to the places they roam.
					if (this.dogAreasKey() !== this.dogAreasSynced) this.syncDogs();
				});
			}),
		);
		this.unsubs.push(bridge.on('enter-placement', (p: any) => this.enterPlacement(p.objectId)));
		this.unsubs.push(bridge.on('cancel-placement', () => this.exitPlacement()));
		this.unsubs.push(bridge.on('enter-move', (p: any) => this.enterMove(p.placementId)));
		this.unsubs.push(
			bridge.on('appearance-changed', (appearance: any) => {
				if (this.alive)
					this.player.setTexture(
						makePlayerTexture(this, appearance, this.sitting ? (this.sitting.recline ? 'lie' : 'sit') : 'stand'),
					);
			}),
		);
		// The build animation plays on the camp building; its reveal fires world-dirty,
		// and since home config is now in the dynamic signature, refreshDynamic redraws
		// the upgraded building right under the lifting tarp — a smooth transition, no
		// restart. (Indoors always rebuilds, so the decorated room updates too.)
		this.unsubs.push(bridge.on('home-upgraded', () => this.playBuild()));
		this.unsubs.push(bridge.on('station-upgraded', () => this.playBuild()));
		this.unsubs.push(
			bridge.on('tool-selected', (toolId: string) => {
				// What the walk was going to do was decided for the tool you just put away.
				if (toolId !== this.activeTool) this.walk.cancelAction();
				this.activeTool = toolId;
			}),
		);
		this.unsubs.push(bridge.on('collected', (p: any) => this.playPickup(p)));
		this.unsubs.push(bridge.on('terraformed', (p: any) => this.playTerraformFx(p)));
		this.unsubs.push(
			bridge.on('area-changed', (area: string) => {
				// A transition to the area we're ALREADY standing in is not a transition,
				// and restarting for one teleports the caretaker: spawnFor(a, a) falls
				// through to its "came from a neighbour" branch and lands them at the
				// trail gate on the far edge. That's the "walk out of my house and get
				// yanked to the trail sign" bug — stepping outside is an async round trip,
				// so a second click on the door (or the interact key landing while the
				// first request is still in flight) fired a SECOND area change, this time
				// from the meadow to the meadow.
				//
				// changeArea() drops the duplicate request too; this is the backstop that
				// makes a redundant event harmless no matter where it came from.
				if (area === this.area) return;
				this.exitPlacement();
				// The restart waits for the next step; the walk must not arrive before it.
				this.walk.cancel();
				this.scene.restart({ area, spawn: this.spawnFor(area, this.area) });
			}),
		);
	}

	/** The three repeating world clocks: node regrowth, weather rollover, and the
	 *  day/night ease. Each is painted once on entry, then kept fresh. */
	private installClocks() {
		this.time.addEvent({
			delay: 4000,
			loop: true,
			callback: () => this.updateNodeVisuals(),
		});
		// Paint weather now (entering = pre-fill so a storm you walk into is already
		// going), then keep it fresh as the weather rolls over every ~10 min.
		this.applyWeather(true);
		this.time.addEvent({
			delay: 5000,
			loop: true,
			callback: () => this.applyWeather(),
		});
		// Day/night lighting: snap to the current phase on entry, then hold steady
		// through each phase and ease over 15s to the next one at the boundary.
		this.applyDayNight(true);
		this.time.addEvent({
			delay: 2000,
			loop: true,
			callback: () => this.applyDayNight(),
		});
	}

	private installPointer() {
		this.input.on('pointerdown', (pointer: Phaser.Input.Pointer, over: any[]) => {
			// Every click comes through here after the handler of whatever it landed on,
			// so this is the one place a new click ends the walk before it, whether it
			// did something on the spot or nothing at all.
			this.walk.clicked(pointer.event);
			// A panel/card/help overlay is open — swallow the click so it doesn't
			// move the player or place items on the world behind the modal.
			if (bridge.shared.uiBlocking) return;
			const tx = Math.floor(pointer.worldX / TILE);
			const ty = Math.floor(pointer.worldY / TILE);
			// paint tool (indoors): recolor whatever you click — an item, the rug,
			// the walls, or the floor underneath. While placing or moving an object,
			// a click means "drop it here", so placement/move (below) take priority.
			if (
				canPaintClick({
					tool: this.activeTool,
					isHome: this.isHome,
					placing: !!this.placementObjectId,
					moving: !!this.movingPlacementId,
				})
			) {
				// placementsAt puts whatever is ON TOP first, so painting a tile with a
				// vase standing on a table recolours the vase — the thing you can see.
				const hit = this.placementsAt(tx, ty)[0];
				if (hit) {
					bridge.emit('paint-click', { placementId: hit.id });
					return;
				}
				// Paint is PER ROOM. A house past Space 2 is a great room with a nook
				// (and later a study) off it, and the point of a floor plan is that
				// they need not match — so a click carries the room it landed in, and
				// only that room changes color.
				const r = this.roomSpec();
				const inRing = tx >= r.x0 - 1 && tx <= r.x1 + 1 && ty >= r.y0 - 1 && ty <= r.y1 + 1;
				const room = roomAt(r, tx, ty);
				if (!room) {
					// a wall (or a doorway, which belongs to the room it opens off)
					if (inRing) bridge.emit('paint-click', { target: 'wall', room: wallRoomOf(r, tx, ty)?.id });
					return;
				}
				// rug hit-test reads the same rectangle drawHomeRoom lays the rug out on
				const rug = this.rugRect(r, room);
				const onRug =
					!!rug && Math.abs(pointer.worldX - rug.cx) <= rug.w / 2 && Math.abs(pointer.worldY - rug.cy) <= rug.h / 2;
				bridge.emit('paint-click', { target: onRug ? 'rug' : 'floor', room: room.id });
				return;
			}
			if (this.movingPlacementId) {
				if (this.canPlaceAt(tx, ty, false, this.movingPlacementId)) {
					const spot = this.placeTarget(tx, ty, this.movingPlacementId);
					bridge.emit('move-to', {
						placementId: this.movingPlacementId,
						x: spot.x,
						y: spot.y,
						rotation: this.placeRotation,
					});
					this.exitPlacement();
				}
				return;
			}
			if (this.placementObjectId) {
				if (this.canPlaceAt(tx, ty)) {
					const spot = this.placeTarget(tx, ty);
					bridge.emit('place-at', {
						objectId: this.placementObjectId,
						x: spot.x,
						y: spot.y,
						rotation: this.placeRotation,
					});
				}
				return;
			}
			if (over && over.length > 0) return; // the thing under the pointer handled it
			if (this.terraformClick(pointer, tx, ty)) return;
			if (this.clickToMoveOn(pointer)) this.walkTo(pointer, pointer.worldX, pointer.worldY);
		});
	}

	/**
	 * A click on a tile with the shovel or watering can in hand: work it now if it
	 * is in reach, otherwise walk over and work it on arrival. Bare ground, garden
	 * beds and gathering spots all come through here, and both the now and the
	 * later go through the repeat guard. `before` runs just ahead of the command.
	 * Returns false when the tool had no use for the click.
	 */
	private terraformClick(
		pointer: Phaser.Input.Pointer,
		tx: number,
		ty: number,
		before?: (tx: number, ty: number) => void,
	): boolean {
		if (!this.terraformAction()) return false;
		const work = () => {
			if (!this.terraformAction() || !this.tileReachable(tx, ty) || this.terraformRepeatGuard(tx, ty)) return;
			before?.(tx, ty);
			bridge.emit('terraform-at', this.terraformPayload(tx, ty));
		};
		if (this.tileReachable(tx, ty)) {
			work();
			return true; // a swallowed repeat is still this click's answer
		}
		if (!this.clickToMoveOn(pointer) || !this.canPlaceAt(tx, ty, true)) return false;
		this.walkTo(pointer, tx * TILE + TILE / 2, ty * TILE + TILE / 2, {
			arrived: () => this.tileReachable(tx, ty),
			onArrive: work,
		});
		return true;
	}

	/**
	 * Everything create() installed, taken back down in one place.
	 *
	 * Each install* pushed its own teardown onto `unsubs`; what is left here is the
	 * scene's own resources, which nothing subscribes to.
	 */
	private shutdown() {
		this.alive = false;
		this.moveMarker = null; // goes with the display list
		this.walk.cancel();
		this.dogWalker?.destroy();
		this.dogWalker = null;
		bridge.shared.dogs = null;
		// The scene's own objects go with it; forget the references so a restart
		// does not hold dead marks.
		this.noseMarks.clear();
		this.roundUpAsked.clear();
		this.holdIt = null;
		this.setWalkAudio(false);
		this.setFireAudio(0); // a torn-down scene must not leave a fire burning in the mixer
		this.unsubs.forEach((u) => u());
		this.unsubs = [];
		// Drop queued rebuilds so a torn-down scene can't be repainted next frame.
		for (const k of ['world', 'prefs', 'gear', 'quality', 'grown']) cancelFlush(this.flushKey(k));
		this.clearGrowthTimer();
		// Let the float-text ring go with the scene that owns it, rather than
		// leaving a restarted create() holding a list of dead Text objects.
		for (const label of this.floatLabels) label.destroy();
		this.floatLabels = [];
		for (const img of this.fxSprites) img.destroy();
		this.fxSprites = [];
		for (const speck of this.fxSpecks) speck.destroy();
		this.fxSpecks = [];
		this.floatNext = 0;
		// These three were built with add:false, so they are NOT on the display list
		// and scene teardown does not collect them. create() only nulled the
		// references, which leaked a screen-sized framebuffer per scene restart —
		// and the scene restarts on every area transition.
		this.lightBitmapMask?.destroy();
		this.lightBrush?.destroy();
		this.lightMaskRT?.destroy();
		this.lightBitmapMask = undefined;
		this.lightBrush = undefined;
		this.lightMaskRT = undefined;
	}

	/**
	 * Windowed camera zoom that is the SAME in every biome. The base framing is a
	 * fixed VIEW_W×VIEW_H tile window derived only from the screen, so a big biome
	 * (the wide meadow) reads at exactly the same zoom as a small one — it never
	 * feels zoomed out just because the world is larger. The camera follows the
	 * caretaker (startFollow in create) and scrolls to reveal the rest by walking.
	 * + / − nudge one step in / out from this "perfect" zoom, but `fit` is kept as
	 * a floor so zooming out never reveals empty void past the world's edges (so a
	 * biome only smaller than the window in one dimension simply can't zoom out).
	 */
	private applyZoom(smooth = false) {
		const w = this.scale.width;
		const h = this.scale.height;
		// Game pixels are device pixels (see PhaserGame.tsx), so the clamp — tuned in
		// CSS pixels — scales by the display ratio to keep framing identical on HiDPI.
		// Read from renderScale(), the same source PhaserGame sizes the canvas from —
		// NOT from this.scale.displayScale, which is derived from the canvas's measured
		// CSS bounds and lags a refresh behind. That lag was invisible while the ratio
		// was fixed at startup, but Graphics Quality can change it mid-session, and the
		// resize this fires arrives while displayScale still describes the old mode —
		// clamping against it snapped the camera to the wrong framing.
		const dpr = renderScale();
		const base = Phaser.Math.Clamp(Math.max(w / (VIEW_W * TILE), h / (VIEW_H * TILE)), 0.85 * dpr, 2.6 * dpr);
		// Indoors the `fit` floor stops the camera showing past the room's world
		// rect; outdoors the surround ring covers the widest view, so only the
		// user-zoom range applies.
		const fit = this.isIndoors ? Math.max(w / this.worldW, h / this.worldH) : 0;
		const zoom = Phaser.Math.Clamp(base * userZoom, Math.max(fit, base * USER_ZOOM_MIN), base * USER_ZOOM_MAX);
		if (smooth) this.cameras.main.zoomTo(zoom, 150, 'Sine.easeInOut');
		else this.cameras.main.setZoom(zoom);
	}

	/** + / − keys: step the camera window in or out a notch. */
	private nudgeZoom(factor: number) {
		userZoom = nextUserZoom(userZoom, factor);
		this.applyZoom(true);
	}

	private terraformAction(): 'dig' | 'water' | null {
		return terraformTool(this.activeTool);
	}

	private terrainAt(tx: number, ty: number) {
		const s = bridge.shared.state;
		return s?.terrain?.find((t) => t.area === this.area && t.x === tx && t.y === ty);
	}

	private terraformActionFor(tx: number, ty: number): 'dig' | 'water' | 'clear' {
		return terraformActionOn(this.activeTool, this.terrainAt(tx, ty)?.type);
	}

	/** This area's gate geometry, for blocksGateTrail(). */
	private gateGeom() {
		return {
			gateY: this.dimsOf(this.area).gateY,
			landRight: this.landRight,
			...gateEdges(bridge.shared.data?.biomes, this.area),
		};
	}

	private oceanColsOf(area: string): number {
		return oceanColsFor(area, bridge.shared.data?.biomes);
	}

	/** Swallow a repeat shaping command on a tile we've only just sent one for.
	 *  The reasoning lives with the rule — see shouldSwallowRepeat in worldRules. */
	private terraformRepeatGuard(tx: number, ty: number): boolean {
		const key = `${tx},${ty}`;
		const now = this.time.now;
		if (shouldSwallowRepeat(this.lastTerraformAt.get(key), now)) return true;
		this.lastTerraformAt.set(key, now);
		// The map is per-scene and only ever holds tiles shaped in the last moment;
		// sweep it rather than let a long session's worth of dug beds accumulate.
		if (this.lastTerraformAt.size > 64) {
			for (const [k, at] of this.lastTerraformAt) if (now - at >= TERRAFORM_REPEAT_MS) this.lastTerraformAt.delete(k);
		}
		return false;
	}

	/** Terraform event payload — destructive actions on a watered bed ask first. */
	private terraformPayload(tx: number, ty: number) {
		const existing = this.terrainAt(tx, ty);
		const d = terraformDecision({
			activeTool: this.activeTool,
			existingType: existing?.type,
			tx,
			ty,
			// same tile key the movement collision uses
			playerTx: Math.floor(this.player.x / TILE),
			playerTy: Math.floor((this.player.y + 8) / TILE),
			// only a watered bed can be flooded, so only then is the gate worth testing
			onGateTrail: existing?.type === 'watered' ? blocksGateTrail(tx, ty, this.gateGeom()) : false,
			neverPlanted: existing?.type === 'watered' ? this.neverPlanted() : false,
		});
		return {
			area: this.area,
			x: tx,
			y: ty,
			action: d.action,
			expect: d.expect,
			confirm: d.confirmKey
				? t(d.confirmKey, {
						interact: this.interactHintKey(),
						tool1: keyLabel((getBindings().tool1 || [])[0] || '1'),
					})
				: undefined,
			block: d.blockKey ? t(d.blockKey) : undefined,
		};
	}

	/** Has this caretaker never planted anything? Reads the server's running tally
	 *  when there is one (it covers the whole preserve), else this snapshot. */
	private neverPlanted(): boolean {
		const s: any = bridge.shared.state;
		if (!s?.player) return false;
		if (s.player.standing) return Object.keys(s.player.standing.planted || {}).length === 0;
		return !s.placements?.some((p: any) => typeof p.plantedAt === 'number');
	}

	private tileReachable(tx: number, ty: number): boolean {
		const px = this.player.x / TILE - 0.5;
		const py = this.player.y / TILE - 0.5;
		return withinReach(tx, ty, px, py) && this.canPlaceAt(tx, ty, true);
	}

	private spawnFor(area: string, from: string): { x: number; y: number } {
		const tent = bridge.shared.state?.placements.find((pl) => pl.area === area && pl.objectId === 'trail-tent');
		// The rules themselves live outside the scene so they can be tested without
		// Phaser — including the one that stops a duplicate transition throwing the
		// caretaker across the map (see arrivalKind).
		return spawnPointFor(
			arrivalKind(area, from, AREA_ORDER, !!tent),
			areaDimsOf(area, bridge.shared.data?.biomes),
			{ x: this.player.x / TILE, y: this.player.y / TILE },
			tent,
			area,
			Math.max(1, stationTier(bridge.shared.state?.player, area)),
		);
	}

	private savedSpawn() {
		const p = bridge.shared.state?.player;
		if (p && p.area === this.area && Number.isFinite(p.x)) return clampSpawn(p, this.dimsOf(this.area));
		return { ...SPAWN_DEFAULT };
	}

	// ------------------------------------------------------------- ground

	private drawGround() {
		this.groundTiles = [];
		this.healthDeco = [];
		this.tintSig = ''; // brand-new sprites: force the next tintGround() through
		if (this.isIndoors) {
			this.drawHomeRoom();
			return;
		}
		const rng = mulberry32(hashStr(this.area));
		// Ground tiles fill only the playable region; in the alpine the top rows
		// are the mountain range, drawn separately below.
		for (let ty = this.playTop; ty < this.rows; ty++) {
			for (let tx = 0; tx < this.landRight; tx++) {
				// Drawn a pixel oversize so neighbours overlap a hair: at a fractional
				// camera zoom and scroll, edge-to-edge tiles let the dark backdrop
				// show through as thin lines while the camera moves.
				const img = this.img(tx * TILE + 16, ty * TILE + 16, 'tile')
					.setDepth(0)
					.setDisplaySize(TILE + 1, TILE + 1);
				(img as any).shade = 0.92 + rng() * 0.08;
				this.groundTiles.push(img);
			}
		}
		this.drawSurround(rng);
		this.drawEdgeGrass(rng);
		if (this.mtnRows > 0) this.drawMountainBand();
		if (this.area === 'coastal') this.drawCoastBand();
		this.tintGround();
	}

	/**
	 * The walkable edge is marked all the way around: a soft line of taller
	 * grass in the green biomes, a line of boulders in the rocky ones (alpine,
	 * desert, coastal). Where a gate leads to the next biome the line parts,
	 * and a clearly worn dirt trail runs from the world side of the gate into
	 * the biome — the way onward is obvious (the trail sits beside the gate,
	 * never underneath it).
	 */
	private drawEdgeGrass(rng: () => number) {
		const rocky = this.area === 'alpine' || this.area === 'desert' || this.area === 'coastal';
		// desert rocks bake to sandstone; alpine/coastal stay cool grey
		const rockTint = this.area === 'desert' ? C('#d8b98a') : undefined;
		// A loose, scattered line — mixed sizes, mixed sprites, generous jitter —
		// so the boundary reads as wild growth, not a solid wall of repeats.
		// each biome's edge line is drawn in its own vegetation so the boundary
		// looks like it belongs: green grass (forest mixes in trees), desert
		// straw + sandstone, alpine sage + scree, dune grass + beach rock
		const grassPrefix =
			this.area === 'desert'
				? 'drygrass'
				: this.area === 'alpine'
					? 'palegrass'
					: this.area === 'coastal'
						? 'dunegrass'
						: 'tallgrass';
		const clump = (px: number, py: number) => {
			const r = rng();
			const key = rocky
				? r < 0.45
					? 'boulder'
					: r < 0.75
						? grassPrefix
						: `${grassPrefix}3`
				: this.area === 'forest' && r < 0.25
					? 'wildtree'
					: r < 0.3
						? 'tuft'
						: grassPrefix;
			const s = (key === 'tuft' ? 1.1 : key === 'wildtree' ? 0.9 : key === 'boulder' ? 0.65 : 0.55) + rng() * 0.4;
			const jx = (rng() - 0.5) * 18;
			const jy = (rng() - 0.5) * 12;
			// depth clamps ≥1 so the top edge sorts ABOVE the ground tiles (a
			// negative-y clump would otherwise vanish beneath them)
			const img = this.img(px + jx, py + jy, key)
				.setDepth(Math.max(py + jy, 1))
				.setScale(s * INV_TEX_SCALE)
				.setAlpha(0.96);
			if (key === 'boulder') {
				if (rockTint !== undefined) img.setTint(rockTint);
			} else {
				if (key !== 'wildtree') img.setAngle(rng() * 20 - 10);
				this.healthDeco.push(img); // grass/trees along the edge recover with health
			}
		};
		const gy = this.dimsOf(this.area).gateY;
		// which edges actually lead somewhere (the last area's east is open ocean)
		const { westGate, eastGate } = gateEdges(bridge.shared.data?.biomes, this.area);
		const GAP = 2.2; // half-width (tiles) of the opening left around a gate

		// A clearly worn dirt trail heading OUT through the opening, from the
		// world edge off toward the next biome — the way onward is obvious. It
		// stays entirely outside the world, clear of the gate (which sits 1.2
		// tiles inside the edge).
		const trail = (edgeTx: number, outward: 1 | -1) => {
			const py = gy * TILE; // gate row
			const g = this.add.graphics().setDepth(0.5); // above ground, below objects
			for (let i = 0.2; i <= 3.8; i += 0.34) {
				const px = (edgeTx + i * outward) * TILE;
				const wob = Math.sin(i * 1.7) * 4;
				g.fillStyle(C('#b59a6d'), 0.95).fillEllipse(px, py + wob, TILE * 1.15, TILE * 0.78);
			}
			for (let i = 0.4; i <= 3.6; i += 0.5) {
				const px = (edgeTx + i * outward) * TILE;
				const wob = Math.sin(i * 1.7) * 4;
				g.fillStyle(C('#9c7f55'), 0.65).fillEllipse(px, py + wob, TILE * 0.6, TILE * 0.3);
			}
		};

		const step = 0.75;
		const topY = this.playTop * TILE - 6;
		const botY = this.rows * TILE + 8;
		// top & bottom lines — stopping short of the coastal surf (no edge line
		// on the ocean; the tideline IS the boundary there), and skipping the
		// alpine top entirely (the mountain range IS that boundary)
		for (let tx = -1; tx < this.cols + 1; tx += step) {
			const px = tx * TILE + 16;
			if (this.area === 'coastal' && tx > this.landRight - 1.5) continue;
			if (this.mtnRows === 0 && rng() < 0.8) clump(px, topY);
			if (rng() < 0.8) clump(px, botY);
		}
		// west & east lines, parted only around real gates (coastal has no east
		// line at all — open water needs no marker)
		for (let ty = this.playTop - 1; ty < this.rows + 1; ty += step) {
			const py = ty * TILE + 16;
			const nearGate = Math.abs(ty - gy) < GAP;
			if (!(westGate && nearGate) && rng() < 0.8) clump(-8, py);
			if (this.area !== 'coastal' && !(eastGate && nearGate) && rng() < 0.8) clump(this.landRight * TILE + 8, py);
		}
		if (westGate) trail(0, -1);
		if (eastGate) trail(this.landRight, 1);
	}

	/**
	 * The camera is unbounded outdoors (it always centers the caretaker), so
	 * ring the world with enough matching ground to cover the widest possible
	 * view. The unexplorable land is OVERGROWN: nearly every surround tile
	 * carries one of three tall-grass sprites (mixed, flipped, jittered — never
	 * a repeat pattern), so past the boundary reads as wild uncut meadow you
	 * clearly can't walk into. Rocky biomes tint the growth dry/pale. The
	 * alpine sky/mountains and the coastal ocean extend into their own
	 * surround instead (drawMountainBand / drawCoastBand).
	 */
	private drawSurround(rng: () => number) {
		// keep the outward gate trails (drawEdgeGrass) clear of growth
		const gy = this.dimsOf(this.area).gateY;
		const { westGate, eastGate } = gateEdges(bridge.shared.data?.biomes, this.area);
		const onTrail = (tx: number, ty: number) =>
			Math.abs(ty + 0.5 - gy) < 1.6 &&
			((westGate && tx < 0 && tx >= -4.5) || (eastGate && tx >= this.landRight && tx < this.landRight + 4.5));
		for (let ty = -SURROUND_Y; ty < this.rows + SURROUND_Y; ty++) {
			for (let tx = -SURROUND_X; tx < this.cols + SURROUND_X; tx++) {
				// the playable region is already drawn
				if (tx >= 0 && tx < this.landRight && ty >= this.playTop && ty < this.rows) continue;
				// the mountain band (and the sky above it) paints its own surround
				if (this.mtnRows > 0 && ty < this.playTop) continue;
				// the coastal ocean (and its surround) is painted by drawCoastBand
				if (this.area === 'coastal' && tx >= this.landRight) continue;
				const img = this.img(tx * TILE + 16, ty * TILE + 16, 'tile')
					.setDepth(0)
					.setDisplaySize(TILE + 1, TILE + 1); // overlap, as in drawGround
				(img as any).shade = 0.92 + rng() * 0.08; // same as the playable field
				this.groundTiles.push(img);
				if (!onTrail(tx, ty)) this.surroundDeco(tx, ty, rng);
			}
		}
	}

	/**
	 * One tile's worth of wild growth in the unwalkable surround — per biome,
	 * so every boundary makes sense at a glance: uncut grass around the
	 * meadow, unbroken woods past the forest, dense reeds around the wetland,
	 * dry scrub and rock beyond the desert, scree and snow in the alpine, dune
	 * grass along the coast.
	 */
	private surroundDeco(tx: number, ty: number, rng: () => number) {
		const jx = () => tx * TILE + 16 + (rng() - 0.5) * 14;
		const jy = () => ty * TILE + 16 + (rng() - 0.5) * 12;
		const sprite = (key: string, scale: number, tint?: number, alpha = 0.97, living = false) => {
			const py = jy();
			const img = this.img(jx(), py, key)
				.setDepth(Math.max(py, 1))
				.setScale(scale * INV_TEX_SCALE)
				.setAngle(rng() * 10 - 5)
				.setAlpha(alpha)
				.setFlipX(rng() < 0.5);
			if (tint !== undefined) img.setTint(tint);
			else if (living) this.healthDeco.push(img); // recovers with biome health
			return img;
		};
		const grass = (prefix = 'tallgrass', scale = 0.8 + rng() * 0.35) => {
			const r = rng();
			sprite(r < 0.35 ? prefix : r < 0.65 ? `${prefix}2` : `${prefix}3`, scale, undefined, 0.97, true);
		};
		const roll = rng();
		switch (this.area) {
			case 'forest': // deep unbroken woods with a grassy understory
				if (roll < 0.42) sprite('wildtree', 1 + rng() * 0.5, undefined, 0.97, true).setAngle(0);
				else if (roll < 0.85) grass();
				break;
			case 'wetland': // dense marsh reeds
				if (roll < 0.9) grass('tallgrass', 0.9 + rng() * 0.4);
				break;
			case 'desert': // dry straw scrub thinning into rock and open sand
				if (roll < 0.45) grass('drygrass', 0.7 + rng() * 0.35);
				else if (roll < 0.55) sprite('boulder', 0.6 + rng() * 0.4, 0xd8b98a).setAngle(0);
				else if (roll < 0.62) sprite('pebble', 1, undefined, 0.8);
				break;
			case 'alpine': // hardy pale turf, scree, the odd snow patch
				if (roll < 0.38) grass('palegrass', 0.65 + rng() * 0.35);
				else if (roll < 0.52) sprite('boulder', 0.55 + rng() * 0.5).setAngle(0);
				else if (roll < 0.58)
					this.add.ellipse(jx(), jy(), 18 + rng() * 18, 10 + rng() * 10, 0xffffff, 0.55).setDepth(1);
				break;
			case 'coastal': // wind-blown dune grass and the odd rock
				if (roll < 0.62) grass('dunegrass', 0.7 + rng() * 0.35);
				else if (roll < 0.68) sprite('boulder', 0.55 + rng() * 0.4).setAngle(0);
				break;
			default: // meadow (and anything new): uncut wild meadow
				if (roll < 0.88) grass();
				else if (roll < 0.92) sprite('pebble', 1, undefined, 0.8);
		}
	}

	/**
	 * An interior: a floor plan of rooms and the walls around them, with a door —
	 * the home (sized and shaped by its Space level) or a trail tent (fixed,
	 * canvas-walled; see tentRoom).
	 *
	 * Drawn TILE BY TILE rather than as a few big rectangles, because from Space 3
	 * the interior is no longer one rectangle: it is a great room with a nook (and
	 * later a study) off it, each with its own paint. So each room lays down its
	 * own floor, and the wall ring is walked tile by tile — every wall wearing the
	 * color of the room it faces — with horizontally adjacent tiles of the same
	 * color merged into one rectangle so the object count stays near what the
	 * single-room version cost.
	 */
	private drawHomeRoom() {
		const r = this.roomSpec();
		// dark surround outside the room
		this.addDyn(this.add.rectangle(0, 0, this.worldW, this.worldH, C('#1c2216')).setOrigin(0, 0).setDepth(0));

		// ---- the wall ring, a tile at a time, in runs of one color
		// A wall tile is anything in the plan's ring that is not floor and touches
		// floor — including the corners, which nothing hangs on but which are
		// certainly wall to look at.
		const isWall = (x: number, y: number) => {
			if (isFloorTile(r, x, y)) return false;
			for (let dy = -1; dy <= 1; dy++)
				for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && isFloorTile(r, x + dx, y + dy)) return true;
			return false;
		};
		for (let y = r.y0 - 1; y <= r.y1 + 1; y++) {
			let runX = 0,
				runLen = 0,
				runColor = '';
			const flush = () => {
				if (runLen)
					this.addDyn(
						this.add
							.rectangle(runX * TILE, y * TILE, runLen * TILE, TILE, C(runColor))
							.setOrigin(0, 0)
							.setDepth(0.1),
					);
				runLen = 0;
			};
			for (let x = r.x0 - 1; x <= r.x1 + 1; x++) {
				// A doorway is a hole in the wall, not wall: it takes the floor of the
				// room it opens off, so you can see straight through.
				const opening = r.openings.has(`${x},${y}`);
				const color = opening ? '' : isWall(x, y) ? this.paintAt(r, x, y).wall : '';
				if (color && runLen && color === runColor && x === runX + runLen) runLen++;
				else {
					flush();
					if (color) {
						runX = x;
						runLen = 1;
						runColor = color;
					}
				}
				if (opening) {
					const p = this.paintAt(r, x, y);
					this.addDyn(
						this.add
							.rectangle(x * TILE, y * TILE, TILE, TILE, C(p.floor))
							.setOrigin(0, 0)
							.setDepth(0.1),
					);
					// a threshold line, so a doorway reads as a way through rather than
					// as a hole someone forgot to fill in
					this.addDyn(
						this.add
							.rectangle(x * TILE, y * TILE, TILE, TILE, 0x000000, 0.14)
							.setOrigin(0, 0)
							.setDepth(0.105),
					);
				}
			}
			flush();
		}

		// ---- floors, one room at a time, each in its own color
		for (const room of r.rooms) {
			const paint = r.paint[room.id];
			const fx = room.x0 * TILE,
				fy = room.y0 * TILE;
			const fw = (room.x1 - room.x0 + 1) * TILE,
				fh = (room.y1 - room.y0 + 1) * TILE;
			this.addDyn(this.add.rectangle(fx, fy, fw, fh, C(paint.floor)).setOrigin(0, 0).setDepth(0.2));
			// faint plank grid
			for (let gx = room.x0; gx <= room.x1 + 1; gx++)
				this.addDyn(
					this.add
						.rectangle(gx * TILE, fy, 1, fh, 0x000000, 0.06)
						.setOrigin(0, 0)
						.setDepth(0.21),
				);
			for (let gy = room.y0; gy <= room.y1 + 1; gy++)
				this.addDyn(
					this.add
						.rectangle(fx, gy * TILE, fw, 1, 0x000000, 0.06)
						.setOrigin(0, 0)
						.setDepth(0.21),
				);
		}

		if (this.stationBiome) this.drawStationFloor(r, this.stationBiome);

		// ---- the ceiling edge: every wall tile with floor directly below it gets
		// the shadow it always had, and (Furnishings) the accent trim line under it.
		for (let y = r.y0 - 1; y <= r.y1 + 1; y++)
			for (let x = r.x0 - 1; x <= r.x1 + 1; x++) {
				if (!isBackWall(r, x, y) || r.openings.has(`${x},${y}`)) continue;
				this.addDyn(
					this.add
						.rectangle(x * TILE, y * TILE, TILE, TILE, 0x000000, 0.18)
						.setOrigin(0, 0)
						.setDepth(0.12),
				);
				if (r.decor >= 1)
					this.addDyn(
						this.add
							.rectangle(x * TILE, y * TILE + TILE - 2, TILE, 3, C(this.paintAt(r, x, y).accent), 0.5)
							.setOrigin(0, 0)
							.setDepth(0.13),
					);
			}

		// ---- Furnishings: a center rug per room, finer with the track. Rooms too
		// small to hold one without touching every wall go without — a rug wall to
		// wall is a floor, not a rug.
		if (r.decor >= 2) for (const room of r.rooms) this.drawRoomRug(r, room);

		// ---- Warmth: windows on the walls that look outside + a soft hearth glow.
		//
		// Which tiles those are is worked out by windowTilesOf (src/homePlan.ts),
		// the same function the placement rules read, so a window is drawn exactly
		// where the ghost turns red. Nothing here consults what the player has hung:
		// a window is part of the house and stays put, and wall decor goes around it.
		for (const key of r.windows) {
			const [wx, wy] = key.split(',').map(Number);
			const cx = wx * TILE + 16,
				cy = wy * TILE + TILE / 2;
			this.addDyn(this.add.rectangle(cx, cy, TILE * 0.7, TILE * 0.6, C('#cfe6f2'), 0.85).setDepth(0.14));
			this.addDyn(
				this.add
					.rectangle(cx, cy, TILE * 0.7, TILE * 0.6)
					.setStrokeStyle(2, C('#000000'), 0.25)
					.setDepth(0.141),
			);
		}
		if (r.light >= 3) {
			const main = r.rooms[0];
			const glow = this.addDyn(
				this.img((main.x0 + 1) * TILE, main.y1 * TILE, 'glow')
					.setTint(0xffcf80)
					.setDepth(0.23)
					.setScale(1.6 * INV_TEX_SCALE)
					.setAlpha(0.5),
			);
			glow.setBlendMode(Phaser.BlendModes.ADD);
			this.tweens.add({
				targets: glow,
				alpha: { from: 0.5, to: 0.32 },
				duration: 1400,
				yoyo: true,
				repeat: -1,
				ease: 'Sine.easeInOut',
			});
		}

		// door on the bottom wall of the main room, with a welcome mat just inside it
		const dpx = r.doorX * TILE + 16;
		this.addDyn(
			this.add.rectangle(dpx, (r.doorY + 1) * TILE + 16, TILE * 0.82, TILE * 1.1, C('#33251a')).setDepth(0.3),
		);
		this.addDyn(
			this.add.rectangle(dpx, (r.doorY + 1) * TILE + 14, TILE * 0.6, TILE * 0.92, C('#5a3f28')).setDepth(0.31),
		);
		this.addDyn(
			this.add
				.rectangle(dpx, r.doorY * TILE + 16, TILE * 0.95, TILE * 0.55, C(this.paintAt(r, r.doorX, r.doorY).accent))
				.setDepth(0.25)
				.setAlpha(0.7),
		);
	}

	/** The smallest room that still reads as having a rug rather than a second
	 *  floor: a rug wants a tile of bare boards showing on every side. */
	private static readonly RUG_MIN = { w: 5, h: 4 };

	/** Where a room's center rug sits, in pixels — null if the room is too small
	 *  for one. The hit-test in the paint tool reads this too, so clicking a rug
	 *  and seeing a rug are decided by one function. */
	private rugRect(r: RoomSpec, room: HomeLayout['rooms'][number]) {
		if (r.decor < 2) return null;
		const w = room.x1 - room.x0 + 1,
			h = room.y1 - room.y0 + 1;
		if (w < WorldScene.RUG_MIN.w || h < WorldScene.RUG_MIN.h) return null;
		const fw = w * TILE,
			fh = h * TILE;
		return {
			cx: room.x0 * TILE + fw / 2,
			cy: room.y0 * TILE + fh / 2,
			w: Math.min(fw - TILE * 2, TILE * (3 + r.decor)),
			h: Math.min(fh - TILE * 2, TILE * (2 + r.decor * 0.5)),
		};
	}

	private drawRoomRug(r: RoomSpec, room: HomeLayout['rooms'][number]) {
		const rug = this.rugRect(r, room);
		if (!rug) return;
		const paint = r.paint[room.id];
		this.addDyn(this.add.rectangle(rug.cx, rug.cy, rug.w, rug.h, C(paint.rug), 0.8).setDepth(0.22));
		this.addDyn(this.add.rectangle(rug.cx, rug.cy, rug.w - 10, rug.h - 10, C(paint.floor), 0.35).setDepth(0.221));
		if (r.decor >= 3)
			this.addDyn(this.add.rectangle(rug.cx, rug.cy, rug.w - 22, rug.h - 22, C(paint.rug), 0.6).setDepth(0.222));
	}

	/** Refresh an interior (home or trail tent): placed decor + the exit door. */
	private refreshHome() {
		this.waterTiles = new Set();
		this.waterTileCenters = [];
		this.bridgeTiles = new Set();
		this.drawHomeRoom(); // repaint floor/walls/rug so live recolors show immediately
		this.drawPlacements();
		const r = this.roomSpec();
		if (this.stationBiome) {
			this.drawStationDressing(this.stationBiome, r);
			this.drawStationFixtures(this.stationBiome, r);
		}
		// the door back out, bottom-center: home → meadow, tent or station → its biome
		const outside = this.tentBiome || this.stationBiome || 'meadow';
		this.registerInteractable({
			x: r.doorX * TILE + 16,
			y: r.doorY * TILE + 16,
			get label() {
				return t('game.label.stepOutside');
			},
			action: () => bridge.emit('request-area', { area: outside }),
		});
	}

	/** Static, impassable open ocean down the east edge of Pelican Shore. */
	private drawCoastBand() {
		const edgeX = this.landRight * TILE; // where land meets the surf
		// the sea continues through the surround (north, south, east)
		const y0 = -SURROUND_Y * TILE;
		const h = this.worldH + SURROUND_Y * TILE * 2;
		// deep sea fills the reserved columns out past the world edge
		this.add
			.rectangle(edgeX, y0, this.worldW + SURROUND_X * TILE - edgeX, h, C('#2f6f9e'))
			.setOrigin(0, 0)
			.setDepth(0.1);
		// banded water: a lighter shallow strip near shore, deeper blue beyond
		this.add
			.rectangle(edgeX, y0, TILE * 1.6, h, C('#5aa6cf'))
			.setOrigin(0, 0)
			.setDepth(0.12);
		this.add
			.rectangle(edgeX + TILE * 1.6, y0, TILE * 1.3, h, C('#3f8cbb'))
			.setOrigin(0, 0)
			.setDepth(0.12);
		// a damp-sand tideline where the beach gives way to water
		this.add
			.rectangle(edgeX - 6, y0, 12, h, C('#bda572'))
			.setOrigin(0, 0)
			.setDepth(0.13)
			.setAlpha(0.7);
		// rolling foam lines that breathe in and out along the shore
		for (let i = 0; i < 7; i++) {
			const y = (i + 0.5) * (h / 7);
			const foam = this.add.ellipse(edgeX + 4, y, TILE * 1.5, 10, 0xffffff, 0.5).setDepth(0.14);
			this.tweens.add({
				targets: foam,
				x: edgeX + 4 + TILE * 0.6,
				alpha: { from: 0.5, to: 0.15 },
				duration: 1800 + i * 160,
				yoyo: true,
				repeat: -1,
				ease: 'Sine.easeInOut',
			});
			// sun-glints further out
			const glint = this.add.ellipse(edgeX + TILE * (2 + (i % 2)), y - 14, 9, 4, 0xffffff, 0.4).setDepth(0.14);
			this.tweens.add({
				targets: glint,
				alpha: { from: 0.4, to: 0.05 },
				duration: 1300 + i * 130,
				yoyo: true,
				repeat: -1,
				ease: 'Sine.easeInOut',
			});
		}
		// a couple of half-buried rocks at the waterline for texture
		const rng = mulberry32(hashStr('coast-rocks'));
		for (let i = 0; i < 5; i++) {
			const ry = (1 + rng() * (this.baseRows - 2)) * TILE;
			this.add.ellipse(edgeX - 4 + rng() * 6, ry, 16 + rng() * 10, 10, C('#7d7a72')).setDepth(0.15);
		}
	}

	/** Static, impassable snow-capped range across the top of Graywind Heights. */
	private drawMountainBand() {
		const bandH = this.playTop * TILE;
		const W = this.worldW;
		const PAD = SURROUND_X * TILE; // the range continues across the surround
		const PAD_Y = SURROUND_Y * TILE;
		const g = this.add.graphics().setDepth(0.1);
		// cool, high-altitude sky behind the range (covers the surround above too)
		g.fillStyle(C('#c6cfdc'), 1).fillRect(-PAD, -PAD_Y, W + PAD * 2, bandH + PAD_Y);
		const rng = mulberry32(hashStr('graywind-range'));

		// One jagged silhouette layer: a straight base with a peaked top edge. Peaks
		// are drawn crisp as polygons (no texture scaling), sized to the band, so the
		// range stays sharp however tall the band is. Returns the peak apexes.
		const range = (color: number, base: number, lo: number, hi: number, step: number): { x: number; y: number }[] => {
			const pts: Phaser.Geom.Point[] = [new Phaser.Geom.Point(-PAD - 4, bandH + 2)];
			const peaks: { x: number; y: number }[] = [];
			let x = -PAD - step * 0.5;
			while (x < W + PAD + step) {
				const ph = lo + rng() * (hi - lo); // this peak's height above the base
				const px = x + rng() * step * 0.5;
				peaks.push({ x: px, y: base - ph });
				pts.push(new Phaser.Geom.Point(px, base - ph)); // peak
				// saddle sits partway down the peak so ridges connect, not spikes
				pts.push(new Phaser.Geom.Point(px + step * 0.5, base - ph * (0.42 + rng() * 0.18)));
				x += step;
			}
			pts.push(new Phaser.Geom.Point(W + PAD + 4, bandH + 2));
			g.fillStyle(color, 1);
			g.fillPoints(pts, true);
			return peaks;
		};

		// three receding ranges: hazy far → cool mid → dark, tall near
		range(C('#aebaca'), bandH * 0.86, bandH * 0.34, bandH * 0.58, 150);
		range(C('#8d97ab'), bandH * 1.02, bandH * 0.52, bandH * 0.8, 200);
		const near = range(C('#6b7384'), bandH * 1.04, bandH * 0.72, bandH * 1.02, 250);

		// snow caps on the tall near peaks
		g.fillStyle(C('#eef4fb'), 0.95);
		const cap = Math.max(10, bandH * 0.11);
		for (const p of near) {
			if (p.y > bandH * 0.55) continue; // only the ones that rise high
			g.fillTriangle(p.x, p.y + 1, p.x - cap * 0.55, p.y + cap, p.x + cap * 0.55, p.y + cap);
		}
		// soft snowline mist where rock meets the slope
		g.fillStyle(0xffffff, 0.16).fillRect(-PAD, bandH - 7, W + PAD * 2, 7);
	}

	private tintGround() {
		if (this.isIndoors) return; // interiors have their own floor, not a biome ground tint
		const biome = this.biomeDef();
		const state = bridge.shared.state?.biomeStates.find((b) => b.biomeId === this.area);
		const health = state?.health ?? 5;
		// The tint is a pure function of (area, health, season). refreshDynamic runs
		// on every world change — including terraforming, which moves none of those —
		// so bail before touching ~10k sprites when the result would be identical.
		const sig = `${this.area}|${health}|${bridge.shared.state?.weather?.season ?? ''}`;
		if (sig === this.tintSig) return;
		this.tintSig = sig;
		const from = Phaser.Display.Color.HexStringToColor(biome?.palette.damaged || '#b9a37c');
		const to = Phaser.Display.Color.HexStringToColor(biome?.palette.healthy || '#8fbf6f');
		const t = Phaser.Math.Clamp(health / 100, 0, 1);
		const mix = Phaser.Display.Color.Interpolate.ColorWithColor(from, to, 100, Math.round(t * 100));
		// Lerp the health color toward the season's tint so spring greens, autumn
		// ambers and winter pales read at a glance. Amount is per-season (winter
		// shifts most). seasonStyle falls back safely if the snapshot is absent.
		let baseR = mix.r,
			baseG = mix.g,
			baseB = mix.b;
		const season = bridge.shared.state?.weather?.season;
		if (season) {
			const ss = seasonStyle(season);
			const tintC = Phaser.Display.Color.HexStringToColor(ss.tint);
			const amt = Phaser.Math.Clamp(ss.tintAmount, 0, 1);
			baseR += (tintC.red - baseR) * amt;
			baseG += (tintC.green - baseG) * amt;
			baseB += (tintC.blue - baseB) * amt;
		}
		for (const img of this.groundTiles) {
			const s = (img as any).shade ?? 1;
			const color = Phaser.Display.Color.GetColor(baseR * s, baseG * s, baseB * s);
			img.setTint(color);
		}
		// Surround/edge vegetation withers to a dry brown when the biome is sick and
		// greens back up as it heals — a multiplicative tint from "dead" toward white
		// (white = the sprite's own color) by health.
		const dead = Phaser.Display.Color.HexStringToColor('#9c8a5a');
		const dmix = Phaser.Display.Color.Interpolate.ColorWithColor(
			dead,
			{ r: 255, g: 255, b: 255, a: 255 } as any,
			100,
			Math.round(t * 100),
		);
		const decoTint = Phaser.Display.Color.GetColor(dmix.r, dmix.g, dmix.b);
		for (const img of this.healthDeco) img.setTint(decoTint);
	}

	// ------------------------------------------------- weather visuals

	/**
	 * Apply the current weather to the scene: a weather-color tint plus rain/snow
	 * particles (outdoors only). The weather is a deterministic per-block roll that
	 * turns over every ~10 minutes; this diffs against weatherSig and only rebuilds
	 * the overlay/particles when the type actually changes. No day/night lighting —
	 * the only thing that changes is the weather itself.
	 */
	private get worldId(): string | null {
		const s = bridge.shared.state;
		return (s as any)?.worldId || s?.player?.id || null;
	}

	/** The current weather type for this area (rolls over every ~10 min). */
	private currentWeatherType(): string {
		if (this.isIndoors) return 'clear';
		return liveWeatherType(this.worldId, this.area, bridge.shared.state?.weather);
	}

	/** `entering` = the player just walked into this biome (scene create/restart),
	 *  so pre-fill the rain/snow so it's already established — unless this is the
	 *  very first weather of the session, which is allowed to animate in. Weather
	 *  that changes while you're standing here always animates in. */
	private applyWeather(entering = false) {
		if (!this.alive) return;
		const typeId = this.currentWeatherType();
		const sig = `${typeId}|${this.isIndoors ? 'in' : 'out'}`;
		if (sig === this.weatherSig) return;
		this.weatherSig = sig;

		const wt = weatherType(typeId);
		this.ensureWeatherOverlay();
		const showOverlay = !this.isIndoors && !!wt.overlay;
		// Walking into a biome shows its weather already established, so that's an
		// instant set. Weather TURNING OVER while you stand there is the case that
		// used to snap — fade it.
		const fadeMs = entering ? 0 : WEATHER_FADE_MS;
		// Graphics Quality: Low also lightens the full-screen color wash itself —
		// it's a cheap alpha-blended rect, not a perf cost, but a thinner particle
		// field reads oddly under the same heavy tint the full effect was built for,
		// so scale it down to match.
		const overlayAlpha = showOverlay ? wt.overlay!.alpha * (getPrefs().graphicsQuality === 'low' ? 0.6 : 1) : 0;
		this.fadeWeatherOverlay(showOverlay ? C(wt.overlay!.color) : this.weatherOverlayColor, overlayAlpha, fadeMs);
		// Reduced-motion players get the weather color/overlay but not the animated
		// rain/snow particles (the colorblind banner still names the weather).
		const prewarm = entering && weatherShownThisSession;
		const particle = this.isIndoors || getPrefs().reduceMotion ? null : wt.particle;
		this.setWeatherParticles(particle, prewarm, fadeMs > 0);
		weatherShownThisSession = true;
		// Weather-gated gather nodes appear/vanish with the weather, so redraw the
		// dynamic layer whenever the type turns over.
		this.refreshDynamic();
	}

	/**
	 * Blend the weather overlay from what it's showing now to a new color/alpha.
	 *
	 * Both ends matter. Cloudy→clear is mostly an ALPHA change (the wash lifts),
	 * while rain→cloudy is mostly a COLOUR change at similar alpha — setting either
	 * directly is the jump. Phaser can't tween a Rectangle's fillColor, so this
	 * drives a 0→1 progress value and interpolates the color itself, which also
	 * keeps color and alpha exactly in step.
	 *
	 * `ms <= 0` sets immediately (walking into a biome, where the weather should
	 * already be established rather than fading up in front of you).
	 */
	private fadeWeatherOverlay(toColor: number, toAlpha: number, ms: number) {
		const ov = this.weatherOverlay!;
		this.weatherFade?.remove(); // a second turnover mid-fade continues from here
		this.weatherFade = undefined;

		const fromColor = this.weatherOverlayColor;
		const fromAlpha = ov.visible ? ov.alpha : 0;
		const settle = (color: number, alpha: number) => {
			this.weatherOverlayColor = color;
			ov.setFillStyle(color).setAlpha(alpha);
			// Fully transparent still costs a full-screen draw, so drop it out.
			ov.setVisible(alpha > 0.002);
		};

		if (ms <= 0 || (fromColor === toColor && Math.abs(fromAlpha - toAlpha) < 0.002)) {
			settle(toColor, toAlpha);
			return;
		}

		const from = Phaser.Display.Color.IntegerToColor(fromColor);
		const to = Phaser.Display.Color.IntegerToColor(toColor);
		const progress = { t: 0 };
		this.weatherFade = this.tweens.add({
			targets: progress,
			t: 1,
			duration: ms,
			ease: 'Sine.easeInOut', // no hard start/stop — weather eases in and out
			onUpdate: () => {
				if (!this.alive || !ov.scene) return;
				const c = Phaser.Display.Color.Interpolate.ColorWithColor(from, to, 100, progress.t * 100);
				settle(Phaser.Display.Color.GetColor(c.r, c.g, c.b), fromAlpha + (toAlpha - fromAlpha) * progress.t);
			},
			onComplete: () => {
				this.weatherFade = undefined;
				if (this.alive && ov.scene) settle(toColor, toAlpha);
			},
		});
	}

	private ensureWeatherOverlay() {
		if (this.weatherOverlay) return;
		this.weatherOverlay = this.add
			.rectangle(-3000, -3000, 9000, 9000, 0xffffff, 0)
			.setOrigin(0, 0)
			.setScrollFactor(0)
			.setDepth(5005)
			.setVisible(false);
	}

	/** Free-running 0..1 day progress. Mirrors the HUD's DayTimer: anchor to the
	 *  snapshot's play-time, then advance on wall time (so the cycle keeps moving
	 *  while idle), re-syncing only when the snapshot's day actually moves. */
	/**
	 * Where the world is in its day, from the SHARED clock in weather.ts.
	 *
	 * This used to keep its own anchor, duplicating that logic — and duplicating
	 * its bug: both re-anchored on any change to the snapshot's play time, so a
	 * snapshot arriving behind the free-running estimate rewound the sky. One
	 * clock means the lighting and the HUD's dial cannot disagree, which is what
	 * the comment on applyDayNight always claimed.
	 */
	private currentDayProgress(): number | null {
		return liveDayProgress(bridge.shared.state?.weather);
	}

	private ensureLightOverlay() {
		if (this.lightOverlay) return;
		// Sits just above the weather tint, camera-locked, below any UI/sleep dim.
		this.lightOverlay = this.add
			.rectangle(-3000, -3000, 9000, 9000, 0xffffff, 0)
			.setOrigin(0, 0)
			.setScrollFactor(0)
			.setDepth(5006)
			.setVisible(false);
	}

	private ensureSkyOverlay() {
		if (this.skyOverlay) return;
		// One-time vertical gradient texture: opaque (white) at the top, fading to
		// clear by ~80% down. Tinted per phase; stretched to the camera view each
		// frame so the warm band always hugs the top of the screen.
		if (!this.textures.exists('sky-glow')) {
			const H = 256;
			const ct = this.textures.createCanvas('sky-glow', 8, H);
			if (ct) {
				const g = ct.getContext().createLinearGradient(0, 0, 0, H);
				g.addColorStop(0, 'rgba(255,255,255,1)');
				g.addColorStop(0.45, 'rgba(255,255,255,0.4)');
				g.addColorStop(0.8, 'rgba(255,255,255,0)');
				g.addColorStop(1, 'rgba(255,255,255,0)');
				const cx = ct.getContext();
				cx.fillStyle = g;
				cx.fillRect(0, 0, 8, H);
				ct.refresh();
			}
		}
		this.skyOverlay = this.add.image(0, 0, 'sky-glow').setOrigin(0, 0).setDepth(5007).setVisible(false);
	}

	/** Keep the sky-glow gradient covering the visible camera area (top of the
	 *  gradient = top of the screen) as the camera follows the player. */
	private positionSkyOverlay() {
		if (!this.skyOverlay?.visible) return;
		const v = this.cameras.main.worldView;
		this.skyOverlay.setPosition(v.x, v.y).setDisplaySize(v.width, v.height);
	}

	/** Day/night lighting. Each phase (dawn/day/dusk/night — equal quarters of the
	 *  day) holds a steady tint; when the play-time clock crosses into the next
	 *  phase, the tint eases over ~15s to that phase's color and then holds again.
	 *  The phase comes from the same clock the HUD shows, so they stay in sync.
	 *  Outdoors only — the home keeps its own lighting. */
	private applyDayNight(snap = false) {
		if (!this.alive) return;
		this.ensureLightOverlay();
		this.ensureSkyOverlay();
		// Accessibility: no day/night cycle for reduce-motion OR colorblind mode —
		// hold a clear, steady daytime look. Reduce-motion avoids the animated fades
		// (and the abrupt luminance swing a snap would cause); colorblind mode keeps
		// the palette true instead of shifting every color under a tint.
		const prefs = getPrefs();
		if (prefs.reduceMotion || prefs.colorblindMode !== 'off') {
			this.lightTween?.stop();
			this.skyTween?.stop();
			this.lightPhase = 'off'; // so it re-applies the real phase if turned back on
			this.lightState = { r: 255, g: 255, b: 255, a: 0 };
			this.skyState = { r: 255, g: 255, b: 255, a: 0 };
			this.lightOverlay!.setVisible(false);
			this.skyOverlay!.setVisible(false);
			return;
		}
		if (this.isIndoors) {
			this.lightOverlay!.setVisible(false);
			this.skyOverlay!.setVisible(false);
			return;
		}
		const progress = this.currentDayProgress();
		if (progress == null) return;
		const phase = phaseAtProgress(progress);
		if (phase === this.lightPhase && !snap) return; // mid-phase — hold steady
		this.lightPhase = phase;
		const st = dayPhaseStyle(phase);
		const flat = Phaser.Display.Color.IntegerToColor(C(st.color));
		const skyC = Phaser.Display.Color.IntegerToColor(C(st.sky?.color || '#ffffff'));
		const skyA = st.sky?.alpha || 0;
		const paint = () => {
			this.lightOverlay!.setFillStyle(
				Phaser.Display.Color.GetColor(
					Math.round(this.lightState.r),
					Math.round(this.lightState.g),
					Math.round(this.lightState.b),
				),
			)
				.setAlpha(this.lightState.a)
				.setVisible(this.lightState.a > 0.001);
			const s = this.skyState;
			this.skyOverlay!.setTint(Phaser.Display.Color.GetColor(Math.round(s.r), Math.round(s.g), Math.round(s.b)))
				.setAlpha(s.a)
				.setVisible(s.a > 0.001);
			this.positionSkyOverlay();
		};
		this.lightTween?.stop();
		this.skyTween?.stop();
		if (snap) {
			this.lightState = {
				r: flat.red,
				g: flat.green,
				b: flat.blue,
				a: st.alpha,
			};
			this.skyState = { r: skyC.red, g: skyC.green, b: skyC.blue, a: skyA };
			paint();
			return;
		}
		// ~15s ease from the old phase's lighting to the new one (flat + sky glow).
		this.lightTween = this.tweens.add({
			targets: this.lightState,
			r: flat.red,
			g: flat.green,
			b: flat.blue,
			a: st.alpha,
			duration: 15000,
			ease: 'Sine.easeInOut',
			onUpdate: paint,
			onComplete: paint,
		});
		this.skyTween = this.tweens.add({
			targets: this.skyState,
			r: skyC.red,
			g: skyC.green,
			b: skyC.blue,
			a: skyA,
			duration: 15000,
			ease: 'Sine.easeInOut',
			onUpdate: paint,
			onComplete: paint,
		});
	}

	/** Has this player ever crafted a piece of gear? Gear is a `once: true` recipe
	 *  kept forever — craftedEver survives even if the save's inventory shifts. */
	private ownsGear(itemId: string): boolean {
		const p = bridge.shared.state?.player;
		if (!p) return false;
		return (p.craftedEver?.[itemId] || 0) + (p.craftedItems?.[itemId] || 0) > 0;
	}

	/** Headlamp active = owned AND switched on in Tools & Upgrades. When on, it
	 *  lights the ground around you after dusk. */
	private hasHeadlamp(): boolean {
		return this.ownsGear('headlamp') && gearOn('headlamp');
	}

	/** Field binoculars active = owned AND switched on. When on, animals not yet
	 *  recorded in the journal get a soft glint. */
	private hasBinoculars(): boolean {
		return this.ownsGear('binoculars') && gearOn('binoculars');
	}

	/** Hiking boots active = owned AND switched on. When on, you walk a little
	 *  faster across the preserve. */
	private hasBoots(): boolean {
		return this.ownsGear('hiking-boots') && gearOn('boots');
	}

	/** Walking multiplier from the WELL RESTED buff, or 1. Read every frame, so
	 *  it is deliberately arithmetic on two numbers already in hand — the stamp
	 *  on the save and the live play clock — and never a lookup or an allocation. */
	private restedBoost(): number {
		const st = bridge.shared.state;
		if (!st?.player?.restedUntil) return 1;
		// The Furnishings multiplier has to ride along, or the client would walk at
		// a different speed than the server thinks it granted.
		const decor = (st.player.home?.decor || 1) - 1;
		const tracks = bridge.shared.data?.homeTracks;
		const boost = tracks?.decor?.levels?.[decor]?.cozyBoost || 0;
		// …and so do the two late Furnishings abilities, for the same reason: the
		// Storied rung has a speed of its own, and only cozyOptsFor knows about it.
		return restedSpeed(st.player, liveTime(st.weather), boost, cozyOptsFor(st.player.home, tracks));
	}

	/**
	 * Walking multiplier from Second Wind (Comfort 7), or 1.
	 *
	 * Read every frame, like restedBoost() — so the answer is cached against the
	 * only thing that can change it, the Comfort level on the save. A house that
	 * has not been built has no abilities at all, which is what level 0 means here.
	 */
	private briskCache = { level: -1, on: false };
	private briskStep(): number {
		const home = bridge.shared.state?.player?.home;
		const level = home?.styleLocked ? home.comfort || 1 : 0;
		if (this.briskCache.level !== level) {
			const on = level > 0 && hasHomeAbility(home, bridge.shared.data?.homeTracks, 'briskStep');
			this.briskCache = { level, on };
		}
		return this.briskCache.on ? BRISK_STEP_SPEED : 1;
	}

	/** Lazily build the night-light visuals: a shared radial-gradient texture,
	 *  the lamp's warm additive halo, and (WebGL only) the screen-space
	 *  RenderTexture whose stamped alpha carves holes in the night tint. */
	private ensureHeadlamp() {
		if (this.lampGlow) return;
		if (!this.textures.exists('headlamp-light')) {
			const D = 256;
			const ct = this.textures.createCanvas('headlamp-light', D, D);
			if (ct) {
				const cx = ct.getContext();
				const g = cx.createRadialGradient(D / 2, D / 2, 0, D / 2, D / 2, D / 2);
				g.addColorStop(0, 'rgba(255,255,255,1)');
				g.addColorStop(0.5, 'rgba(255,255,255,0.55)');
				g.addColorStop(1, 'rgba(255,255,255,0)');
				cx.fillStyle = g;
				cx.fillRect(0, 0, D, D);
				ct.refresh();
			}
		}
		// halo: a tight personal pool, layered BENEATH the caretaker (depth is
		// re-pinned to just under the player each frame) so light falls on the
		// ground and the character stands in front of it.
		this.lampGlow = this.add
			.image(0, 0, 'headlamp-light')
			.setBlendMode(Phaser.BlendModes.ADD)
			.setTint(0xffd98a)
			.setDisplaySize(TILE * 4, TILE * 4)
			.setVisible(false);
		// mask: a screen-sized RenderTexture, stamped once per light source each
		// frame and used as a single inverted bitmap mask — the tint is removed
		// wherever ANY light shines (BitmapMask needs WebGL — on canvas the
		// additive halos alone still read as light)
		if (this.game.renderer.type === Phaser.WEBGL) {
			this.lightMaskRT = this.make.renderTexture(
				{ x: 0, y: 0, width: this.scale.width, height: this.scale.height },
				false,
			);
			this.lightMaskRT.setOrigin(0, 0).setScrollFactor(0);
			this.lightBrush = this.make.image({ key: 'headlamp-light', add: false });
			this.lightBitmapMask = this.lightMaskRT.createBitmapMask() as Phaser.Display.Masks.BitmapMask;
			this.lightBitmapMask.invertAlpha = true;
		}
	}

	// mask hole sizes (display px): the lamp is a tight personal pool; a campfire
	// throws a wider ring of light
	private static readonly LAMP_MASK = TILE * 5;
	private static readonly FIRE_MASK = TILE * 9;
	// A hung lantern reaches about a tile and a half, and never clears the dark
	// the way a fire does — see attachLightGlow.
	private static readonly LANTERN_MASK = TILE * 3;

	/** Every lantern burning in this area, as its halo (world px). Pruned here of
	 *  halos whose placement has since been rebuilt or taken down. */
	private lanternsHere(): Phaser.GameObjects.Image[] {
		if (this.lampGlows.some((g) => !g.scene)) this.lampGlows = this.lampGlows.filter((g) => g.scene);
		return this.lampGlows;
	}

	/** Every burning fire in this area (world px): the meadow base-camp fire plus
	 *  any placed campfires. These push back the night tint just like the lamp. */
	private firesHere(): { x: number; y: number }[] {
		// Called from the frame loop. The fire list only changes when placements do,
		// so it is memoised against the identity of the placements array — walking
		// every placement (a number that grows as the preserve is built out) and
		// allocating a fresh array of points 60 times a second was pure waste.
		const placements = bridge.shared.state?.placements;
		if (this.fireCache && this.fireCacheSrc === placements && this.fireCacheArea === this.area) {
			return this.fireCache;
		}
		const fires: { x: number; y: number }[] = [];
		if (this.area === 'meadow') fires.push({ x: CAMP.fire.x * TILE, y: CAMP.fire.y * TILE });
		// The stone hearth counts as a fire here as well, because this list feeds the
		// crackle as well as the night lights and a hearth sounds like a fire from
		// two tiles away. It cannot change the lighting: updateNightLights() bails
		// before it asks for this list whenever we are indoors.
		for (const p of placements || []) {
			if (p.area !== this.area) continue;
			// Put out is put out: a cold hearth throws no light and makes no sound.
			if (!isLit(p)) continue;
			if (p.objectId === 'campfire' || p.objectId === 'home-fireplace')
				fires.push({ x: p.x * TILE + 16, y: p.y * TILE + 16 });
		}
		this.fireCache = fires;
		this.fireCacheSrc = placements;
		this.fireCacheArea = this.area;
		return fires;
	}

	/** Per-frame night-light update. Only active when it's actually dark (night
	 *  tint meaningfully opaque — dusk/dawn washes don't need it, and reduce-
	 *  motion/colorblind modes hold daylight so it never runs there). The lamp
	 *  follows the player; fires burn where they stand; every light's strength
	 *  tracks the tint as night eases in and out. */
	private updateNightLights() {
		const dark = !this.isIndoors && !!this.lightOverlay?.visible && this.lightState.a > 0.15;
		// Asked for on both paths, so the list is pruned of halos whose placement
		// has gone even on days that never get dark enough to light anything.
		const lanterns = this.lanternsHere();
		// Bail before touching the fire list. The old order built the list (and an
		// empty throwaway array on the daylight path) and only then discovered it
		// had nothing to light — for roughly two thirds of every in-game day.
		if (!dark) {
			if (this.lampGlow?.visible) this.lampGlow.setVisible(false);
			for (const g of lanterns) if (g.alpha) g.setAlpha(0);
			if (this.lightOverlay?.mask) this.lightOverlay.clearMask();
			return;
		}
		const hasLamp = this.hasHeadlamp();
		const fires = this.firesHere();
		if (!hasLamp && fires.length === 0 && lanterns.length === 0) {
			if (this.lampGlow?.visible) this.lampGlow.setVisible(false);
			if (this.lightOverlay?.mask) this.lightOverlay.clearMask();
			return;
		}
		this.ensureHeadlamp();
		// 0..1 as the night tint fades in (0.66 = full night, see weather.json)
		const depth = Phaser.Math.Clamp(this.lightState.a / 0.66, 0, 1);
		const x = this.player.x,
			y = this.player.y;
		// halo pinned just beneath the caretaker so they stand in front of the light
		const glow = this.lampGlow!;
		glow.setPosition(x, y).setAlpha(hasLamp ? 0.3 * depth : 0);
		// Guarded for the same reason as the player's depth: the setter queues a
		// display-list re-sort whether or not the value changed.
		const glowDepth = y - 4;
		if (glow.depth !== glowDepth) glow.setDepth(glowDepth);
		if (glow.visible !== hasLamp) glow.setVisible(hasLamp);
		// The lanterns' own halos come up with the dark and go down with it.
		const lanternAlpha = 0.3 * depth;
		for (let i = 0; i < lanterns.length; i++) lanterns[i].setAlpha(lanternAlpha);
		if (!this.lightMaskRT || !this.lightBrush || !this.lightBitmapMask) return; // canvas renderer: halos only
		// The night tint is screen-space (scrollFactor 0), so the mask is too: a
		// screen-sized RenderTexture, restamped each frame at each light's
		// on-screen position (world → screen via the camera view + zoom).
		const rt = this.lightMaskRT;
		if (rt.width !== this.scale.width || rt.height !== this.scale.height) {
			rt.resize(this.scale.width, this.scale.height);
		}
		const cam = this.cameras.main;
		// Cancel the camera transform on the mask itself.
		//
		// A BitmapMask is rendered THROUGH the main camera (WebGLRenderer
		// .drawBitmapMask → mask.renderWebGL(…, camera)) even though this
		// RenderTexture was never added to the display list, and the shader then
		// samples it in screen space. So the camera's zoom and origin apply to the
		// mask: Phaser's matrix works out to
		//     screen = p * zoom + origin * (1 - zoom)
		// Left at scale 1 and position 0, the mask rendered `zoom`× too large and
		// offset, which made every stamped light land at zoom² of its intended
		// screen position. The halo therefore slid off its fire as the camera
		// scrolled — the further you walked, the further it lagged — and the error
		// vanishes only at zoom 1, which is why it survived this long.
		//
		// Scaling by 1/zoom and offsetting by origin·(1 − 1/zoom) makes the mask sit
		// exactly over the screen at 1:1, so texture coords ARE screen coords and
		// the stamping below is finally what it always read as.
		const fit = screenSpaceOverlayTransform(cam);
		rt.setScale(fit.scale);
		rt.setPosition(fit.x, fit.y);
		// worldView reflects LAST frame's scroll: the smooth camera-follow (lerp)
		// for THIS frame isn't applied until the camera's preRender, so a fixed
		// light (a fire) would trail behind as you walk. Predict this frame's
		// scroll using Phaser's own follow math (no-deadzone case) so lights land
		// where the world actually renders this frame, not a frame late.
		let viewX = cam.worldView.x;
		let viewY = cam.worldView.y;
		if (!cam.deadzone) {
			viewX += (this.player.x - cam.followOffset.x - cam.width * cam.originX - cam.scrollX) * cam.lerp.x;
			viewY += (this.player.y - cam.followOffset.y - cam.height * cam.originY - cam.scrollY) * cam.lerp.y;
		}
		// RenderTexture.draw() is beginDraw + batchDraw + endDraw internally, i.e. a
		// framebuffer bind and a pipeline flush PER LIGHT. Campfires are placeable,
		// so that cost was unbounded — a lit path of 20 fires meant 20 binds every
		// frame after dark. One begin/end around the whole set costs one bind total.
		const stamp = (wx: number, wy: number, size: number, alpha: number) => {
			const sz = size * cam.zoom;
			const sx = (wx - viewX) * cam.zoom;
			const sy = (wy - viewY) * cam.zoom;
			// Skip lights that cannot touch the screen at all.
			if (sx + sz < 0 || sy + sz < 0 || sx - sz > rt.width || sy - sz > rt.height) return;
			this.lightBrush!.setDisplaySize(sz, sz).setAlpha(alpha);
			rt.batchDraw(this.lightBrush!, sx, sy);
		};
		rt.clear();
		rt.beginDraw();
		// the lamp never fully clears the night (max ~0.8 mask alpha) — a modest
		// personal glow, dimmer and tighter than a campfire's
		if (hasLamp) stamp(x, y, WorldScene.LAMP_MASK, Math.min(0.8, depth * 0.9));
		// steady light — no flicker; the lit edge holds still so night reads calmly
		for (let i = 0; i < fires.length; i++) {
			const f = fires[i];
			stamp(f.x, f.y, WorldScene.FIRE_MASK, Math.min(1, depth * 1.35));
		}
		// lanterns: a dull pool each, so a strung path is a line of soft light
		for (let i = 0; i < lanterns.length; i++) {
			stamp(lanterns[i].x, lanterns[i].y, WorldScene.LANTERN_MASK, Math.min(0.55, depth * 0.6));
		}
		rt.endDraw();
		if (!this.lightOverlay!.mask) this.lightOverlay!.setMask(this.lightBitmapMask);
	}

	/** Lazily build the 1-color rain streak and snow dot textures.
	 * Supersampled like every other texture (see textures.ts) — the emitter
	 * configs compensate with INV_TEX_SCALE particle scales. */
	private ensureWeatherTextures() {
		const S = TEX_SCALE;
		if (!this.textures.exists('wx-rain')) {
			const g = this.make.graphics({ x: 0, y: 0 });
			g.scaleCanvas(S, S).fillStyle(0xbcd2e8, 1).fillRect(0, 0, 2, 12);
			g.generateTexture('wx-rain', 2 * S, 12 * S);
			g.destroy();
		}
		if (!this.textures.exists('wx-snow')) {
			const g = this.make.graphics({ x: 0, y: 0 });
			g.scaleCanvas(S, S).fillStyle(0xffffff, 1).fillCircle(3, 3, 3);
			g.generateTexture('wx-snow', 6 * S, 6 * S);
			g.destroy();
		}
	}

	/**
	 * Swap in (or clear) the falling-weather emitter. Particles are world-locked
	 * and emitted across the full map width so the fall looks uniform wherever the
	 * camera is; they sit above the color tints so they stay crisp.
	 */
	private setWeatherParticles(kind: 'rain' | 'snow' | null, prewarm = false, easeOut = false) {
		if (this.weatherEmitter) {
			const old = this.weatherEmitter;
			this.weatherEmitter = undefined;
			if (easeOut) {
				// Rain doesn't stop mid-air. Stop EMITTING but leave what's already
				// falling to land, then clean up once the last particle has expired.
				// Destroying outright was half the visible jump — a full screen of
				// rain vanishing between one frame and the next.
				old.stop();
				const lifespan = old.getData('wxLifespan') || 2000;
				this.time.delayedCall(lifespan + 200, () => {
					if (old.scene) old.destroy();
				});
			} else {
				old.destroy();
			}
		}
		if (!kind) return;
		this.ensureWeatherTextures();
		// Emit only in a band around the camera instead of across the whole map —
		// the emitter follows the camera in update(). Off-screen particles were
		// still simulated every frame, and on big maps (Graywind under 13s-lifespan
		// snow) that meant hundreds of invisible particles; playtest reported
		// slowdowns there on integrated graphics. Already-fallen particles are
		// world-locked, so panning the camera doesn't drag the weather along.
		const worldSpan = this.worldW + 2 * (SURROUND_X * TILE + 40);
		const span = Math.min(worldSpan, this.scale.width * 2.4);
		const lifespan = kind === 'rain' ? 1700 : 13000;
		// Graphics Quality: Low keeps the same weather TYPE (rain still reads as
		// rain) but halves the particle budget and thins the spawn rate — the
		// scene stays legible with a fraction of the sprites alive at once, which
		// is where weather's per-frame cost actually comes from.
		const lite = getPrefs().graphicsQuality === 'low';
		if (kind === 'rain') {
			this.weatherEmitter = this.add
				.particles(0, 0, 'wx-rain', {
					x: { min: -span / 2, max: span / 2 },
					y: 0,
					lifespan,
					speedY: { min: 520, max: 700 },
					speedX: { min: -60, max: -20 },
					scaleX: INV_TEX_SCALE,
					scaleY: { min: 0.8 * INV_TEX_SCALE, max: 1.5 * INV_TEX_SCALE },
					alpha: { min: 0.25, max: 0.5 },
					quantity: lite ? 1 : 2,
					frequency: lite ? 60 : 26,
					maxAliveParticles: lite ? 90 : 220,
				})
				.setDepth(5020);
		} else {
			this.weatherEmitter = this.add
				.particles(0, 0, 'wx-snow', {
					x: { min: -span / 2, max: span / 2 },
					y: 0,
					lifespan,
					speedY: { min: 55, max: 85 },
					speedX: { min: -25, max: 25 },
					scale: { min: 0.45 * INV_TEX_SCALE, max: 1 * INV_TEX_SCALE },
					alpha: { min: 0.5, max: 0.9 },
					quantity: 1,
					frequency: lite ? 110 : 55,
					maxAliveParticles: lite ? 100 : 240,
				})
				.setDepth(5020);
		}
		// Remembered so a later stop() knows how long to wait for the sky to clear.
		this.weatherEmitter.setData('wxLifespan', lifespan);
		this.positionWeatherEmitter();
		// Pre-fill so the screen is already full of falling weather on biome entry
		// (Phaser advances the emitter as if `lifespan` ms had already elapsed).
		// Coarser step (500ms) keeps snow's 13s prewarm from simulating in one
		// frame — the screen still fills, but the spike on biome entry is gone.
		if (prewarm) this.weatherEmitter.fastForward(lifespan, 500);
	}

	/** Keep the emit band parked just above the camera's view. */
	private positionWeatherEmitter() {
		if (!this.weatherEmitter) return;
		const v = this.cameras.main.worldView;
		this.weatherEmitter.setPosition(v.centerX, v.y - 30);
	}

	// ------------------------------------------------- dynamic world objects

	/** Signature of everything the dynamic layer draws — terrain, placements, node
	 *  layout inputs, biome health (tint/doodads) and the current weather (which
	 *  spawns weather-gated nodes). If it's unchanged, the previously built layer
	 *  is already correct, so we skip the full teardown+rebuild (and the dozens of
	 *  ambient tweens that came with it). world-dirty fires on every gather, place,
	 *  and boot nudge, so most fires are no-ops that used to rebuild everything. */
	private computeDynamicSig(): string {
		const st = bridge.shared.state;
		if (!st) return '';
		const health = st.biomeStates.find((b) => b.biomeId === this.area)?.health ?? 5;
		// Terrain and placements are folded to a 32-bit hash instead of a sorted,
		// joined string. This function is the GATE that lets refreshDynamic skip a
		// rebuild, so it runs on every flush — including all the ones it goes on to
		// reject — and terrain is, by this file's own note, "the one dynamic thing
		// that accumulates without bound over a session". Building one ~40KB string
		// per check (map, sort, join, then a full string compare) cost more than the
		// skip saved on a busy save. The fold is order-INDEPENDENT — each row is
		// hashed on its own and the results are combined with `+` and `^`, both
		// commutative — which is what the `.sort()` was there to provide, at O(n)
		// instead of O(n log n) and with no allocation per row.
		let tSum = 0;
		let tXor = 0;
		let tCount = 0;
		for (const tt of st.terrain || []) {
			if (tt.area !== this.area) continue;
			tCount++;
			let h = hashCached(tt.type);
			h = Math.imul(h ^ (tt.x | 0), 16777619) >>> 0;
			h = Math.imul(h ^ (tt.y | 0), 16777619) >>> 0;
			tSum = (tSum + h) | 0;
			tXor ^= h;
		}
		let pSum = 0;
		let pXor = 0;
		let pCount = 0;
		for (const pl of st.placements || []) {
			if (pl.area !== this.area) continue;
			pCount++;
			let h = hashStr(pl.id) ^ hashCached(pl.objectId);
			// *4 keeps the quarter-tile resolution placements are actually stored at.
			h = Math.imul(h ^ (pl.x * 4 + pl.y * 1024), 16777619) >>> 0;
			h = Math.imul(h ^ (pl.rotation || 0), 16777619) >>> 0;
			h = mixMs(h, pl.plantedAt || 0);
			h = mixMs(h, (pl as any).lastHarvestAt || 0);
			pSum = (pSum + h) | 0;
			pXor ^= h;
		}
		// TWO independent accumulators, and this is the part that is easy to get
		// wrong: `+` and `^` are each commutative on their own, but interleaving them
		// into ONE running value is not — the fold then depends on the array's order,
		// and the state array is rebuilt on every refresh, so a pure reorder would
		// read as a change and rebuild the whole layer for nothing. That is exactly
		// what the `.sort()` this replaces was preventing. Kept separate, each
		// accumulator is order-independent, so the pair is too.
		//
		// Counts ride along so the cheapest change to miss — one row added and
		// another removed — has to collide on all three at once.
		const terrain = `${tCount}.${(tSum >>> 0).toString(36)}.${(tXor >>> 0).toString(36)}`;
		const placements = `${pCount}.${(pSum >>> 0).toString(36)}.${(pXor >>> 0).toString(36)}`;
		const wx = liveWeatherType(this.worldId, this.area, st.weather);
		// Unlock state and home config also drive static features (gates open when a
		// biome unlocks; the camp building changes as the home is built/upgraded), so
		// they belong in the signature — otherwise refreshDynamic skips the rebuild
		// and those stay stale until an area change.
		const unlocked = (st.player?.unlockedBiomes || []).slice().sort().join(',');
		const h: any = st.player?.home || {};
		const home = `${h.style || ''}:${h.styleLocked ? 1 : 0}:${h.space || 0}:${h.comfort || 0}:${h.decor || 0}:${h.light || 0}`;
		// The station's tier decides which building stands here.
		const station = isLiveStation(this.area) ? this.stationTierHere() : 0;
		return `${this.area}#h${health}#wx${wx}#t${terrain}#p${placements}#u${unlocked}#hm${home}#s${station}`;
	}

	/** Flush keys are per-scene-instance so a restarted scene never inherits the
	 *  pending work (or the learned cost) of the one it replaced. */
	private flushKey(name: string): string {
		return `scene:${this.sceneUid}:${name}`;
	}

	/**
	 * Empty a layer, taking its TWEENS with it.
	 *
	 * This is the fix for the session-long slowdown that only a re-login cleared.
	 * Phaser tweens are fire-and-forget: the manager drops one when it COMPLETES,
	 * and destroying the object it drives does not remove it. Every looping tween
	 * in these layers is `repeat: -1` — the swaying grass, bobbing water, pulsing
	 * gather nodes, breathing animals — so it never completes and was never
	 * dropped. `group.clear(true, true)` destroyed the sprites and left their
	 * tweens behind, still ticking every frame against dead objects.
	 *
	 * The dynamic layer is rebuilt on essentially every world change, so the
	 * orphans accumulated for as long as you played: a few dozen after a minute,
	 * thousands after an hour, each one costing frame time forever. Logging out
	 * "fixed" it only because scene shutdown destroys the whole TweenManager.
	 */
	private clearLayer(group?: Phaser.GameObjects.Group) {
		if (!group || !(group as any).scene) return;
		for (const child of group.getChildren()) {
			this.tweens.killTweensOf(child);
			// Per-object timers (the shadow follower) hang off the sprite too.
			const timer = (child as any).getData?.('wxTimer') as Phaser.Time.TimerEvent | undefined;
			timer?.remove();
		}
		group.clear(true, true);
	}

	/**
	 * Remove tweens whose targets have all been destroyed.
	 *
	 * A Phaser tween holds a hard reference to its targets and keeps updating them
	 * forever when it can't complete (`repeat: -1`). A destroyed sprite doesn't
	 * remove it, so each orphan costs frame time and leaks memory for the rest of
	 * the session. clearLayer prevents the two known sources; this catches the rest
	 * so the game recovers on its own instead of needing a re-login.
	 *
	 * Only Phaser GameObjects are judged — plain-object targets (the weather fade
	 * drives a `{ t: 0 }` counter) have no lifecycle to be dead.
	 */
	private sweepOrphanedTweens() {
		if (!this.alive) return;
		let removed = 0;
		const isGameObject = (t: unknown) => t instanceof Phaser.GameObjects.GameObject;
		for (const tween of this.tweens.getTweens()) {
			if (isOrphanedTween((tween as any).targets, isGameObject)) {
				tween.remove();
				removed++;
			}
		}
		if (removed) console.warn(`world: swept ${removed} orphaned tween(s)`);
	}

	/** Tear down and repaint the animal layer. Shared by the prefs and gear
	 *  subscriptions, both of which need the tweens rebuilt from scratch. */
	private rebuildAnimals() {
		if (!this.alive || !(this.animals as any)?.scene) return;
		this.animalSig = '';
		this.clearLayer(this.animals);
		this.drawAnimals();
	}

	private refreshDynamic(force = false) {
		// Bail if the dynamic layer isn't live. A bridge event (world-dirty) can land
		// mid scene.restart() teardown when this.alive hasn't flipped to false yet;
		// a destroyed Group has its `.scene` nulled, and clearing it throws
		// "Cannot read properties of undefined (reading 'size')".
		if (!this.alive || !this.dynamic || !(this.dynamic as any).scene) return;
		// Skip the rebuild when nothing the dynamic layer depends on has changed.
		// Indoors always rebuilds — it's a single cheap room, and the paint tool
		// repaints walls/rugs/placements live (color changes aren't in the sig).
		if (!force && !this.isIndoors) {
			const sig = this.computeDynamicSig();
			if (sig === this.dynamicSig) return;
			this.dynamicSig = sig;
		}
		this.clearLayer(this.dynamic);
		this.interactables = [];
		// Growth events are re-derived from the placements we are about to draw, so
		// drop the previous timer rather than letting rebuilds pile them up.
		this.clearGrowthTimer();
		this.hoveredIt = null; // its hit zone was just destroyed; a fresh pointerover will re-set it
		if (this.isIndoors) {
			// Nodes never exist indoors and drawNodes() is not on this path, so they
			// have to be dropped explicitly or the preserve's would show through the
			// room. Placements need no such help: refreshHome() calls drawPlacements(),
			// and anything belonging to the area you just left is absent from its
			// `want` set, so the diff destroys it there.
			this.clearNodeLayer();
			this.lifeSpots = []; // no errands indoors
			this.refreshHome();
			// A tent interior can hold plants too, so its growth events still need a
			// timer — the outdoor path arms one at the end of refreshDynamic.
			this.armGrowthTimer();
			return;
		}
		// collision lookups: open water blocks walking unless bridged
		const st = bridge.shared.state;
		this.waterTiles = new Set(
			(st?.terrain || []).filter((tt) => tt.area === this.area && tt.type === 'water').map((tt) => `${tt.x},${tt.y}`),
		);
		// pixel centers of every open-water tile — fish live here, walkers avoid it
		this.waterTileCenters = [...this.waterTiles].map((k) => {
			const [tx, ty] = k.split(',').map(Number);
			return { x: tx * TILE + 16, y: ty * TILE + 16 };
		});
		this.bridgeTiles = new Set(
			(st?.placements || [])
				.filter((pl) => pl.area === this.area && this.objectDef(pl.objectId)?.bridge)
				.map((pl) => `${pl.x},${pl.y}`),
		);
		this.buildLifeSpots();
		this.tintGround();
		this.drawTerrain();
		this.drawDoodads();
		this.drawStaticFeatures();
		this.drawNodes();
		this.drawPlacements();

		// Animals are redrawn only when the cast actually changes (a new arrival, a
		// comfort shift, or a different area) — not on every gather/place — so they
		// keep wandering instead of snapping back to their spawn on each action.
		const here = (st?.discoveries || []).filter((disc) => disc.biomeId === this.area);
		// With binoculars, the sig also tracks which animals are still unrecorded, so
		// the glint markers appear the moment they're crafted and clear on observing.
		const binos = this.hasBinoculars();
		const sig =
			this.area +
			'|' +
			(binos ? 'b|' : '') +
			here
				.map((d) => `${d.animalId}:${d.comfort ?? ''}${binos && !d.timesObserved ? ':new' : ''}`)
				.sort()
				.join(',');
		if (sig !== this.animalSig) {
			this.clearLayer(this.animals);
			// Only remember a cast we actually painted. The save and the animal
			// definitions reach the bridge independently, so a repaint can land with
			// discoveries in hand but no definitions to draw them from; drawAnimals
			// bails there. Recording the sig anyway latched the layer empty — every
			// later refresh saw "nothing changed" and skipped, so the animals stayed
			// missing until something else moved the sig (an arrival, an area change,
			// a gear toggle). That was the intermittent no-animals bug.
			if (this.drawAnimals()) this.animalSig = sig;
		}
		// drawPlacements() has now reported every upcoming growth event; arm the one
		// timer that covers the soonest of them.
		this.armGrowthTimer();
	}

	/** Drop every diffed node sprite (going indoors, where there are none). */
	private clearNodeLayer() {
		for (const entry of this.nodeEntries.values()) {
			this.tweens.killTweensOf(entry.container);
			entry.container.destroy();
		}
		this.nodeEntries.clear();
	}

	/** Cancel the pending growth timer and forget what it was waiting for. */
	private clearGrowthTimer() {
		this.growthTimer?.remove(false);
		this.growthTimer = null;
		this.nextGrowthAt = 0;
		this.nextGrowthMatures = false;
	}

	/**
	 * Report an upcoming growth event. Keeps only the soonest — the repaint it
	 * triggers re-runs drawPlacements(), which reports the next one, so the chain
	 * walks the whole field one event at a time with a single live timer.
	 */
	private noteGrowth(at: number, matures: boolean) {
		if (this.nextGrowthAt !== 0 && at >= this.nextGrowthAt) return;
		this.nextGrowthAt = at;
		this.nextGrowthMatures = matures;
	}

	private armGrowthTimer() {
		if (!this.alive || this.nextGrowthAt === 0) return;
		const matures = this.nextGrowthMatures;
		// Anything already due (matured while the tab was hidden) fires on the next
		// tick rather than in the past.
		const delay = Math.max(0, this.nextGrowthAt - serverNow());
		this.growthTimer = this.time.delayedCall(delay, () => {
			this.growthTimer = null;
			if (!this.alive) return;
			if (matures) this.grownPending = true;
			// Coalesced like world-dirty: if a gather lands in the same frame, the two
			// collapse into one rebuild instead of two. Forced, because a sprout
			// becoming a grown plant changes no state the dynamic signature reads.
			scheduleFlush(this.flushKey('grown'), () => {
				if (!this.alive || !(this.dynamic as any)?.scene) return;
				const wasMaturation = this.grownPending;
				this.grownPending = false;
				this.refreshDynamic(true);
				// Only a maturation changes the habitat, so only it is worth the
				// RecalcBiome round trip a listener will make.
				if (wasMaturation) bridge.emit('plant-matured', this.area);
			});
		});
	}

	/**
	 * Terraformed ground: tilled beds and watered, recovering soil.
	 *
	 * Diffed, not rebuilt. Terrain is the only dynamic set that grows for the whole
	 * session, and a dig is by definition a terrain change — so rebuilding it meant
	 * each dig destroyed and recreated every tile dug so far (each destroy costing
	 * two scans of the scene display list, plus an infinite tween and a hit zone per
	 * tile). Tile #200 cost ~200× tile #1. Here only tiles that appeared, vanished,
	 * or changed type are touched, so a dig costs the same at tile 200 as at tile 1.
	 */
	private drawTerrain() {
		const s = bridge.shared.state;
		const want = new Map<string, { x: number; y: number; type: string }>();
		for (const tile of s?.terrain || []) {
			if (tile.area !== this.area) continue;
			want.set(`${tile.x},${tile.y}`, tile);
		}
		// Open water is drawn edge-aware, so a tile's art depends on its NEIGHBOURS
		// as well as its own type: flooding one tile beside a pond has to repaint
		// that pond's bank, or the two stay separate puddles. The mask is part of
		// what the diff compares for exactly that reason — and it costs nothing,
		// because a dig can only change the shape of the four tiles around it.
		const isWater = (x: number, y: number) => want.get(`${x},${y}`)?.type === 'water';
		const connOfTile = (t: { x: number; y: number; type: string }): Conn =>
			t.type === 'water'
				? connOf(isWater(t.x, t.y - 1), isWater(t.x + 1, t.y), isWater(t.x, t.y + 1), isWater(t.x - 1, t.y))
				: 0;
		// Gone, retyped (tilled → watered → water), or newly joined to a neighbour.
		for (const [key, cur] of [...this.terrainSprites]) {
			const next = want.get(key);
			if (next && next.type === cur.type && connOfTile(next) === cur.conn) continue;
			this.tweens.killTweensOf(cur.img);
			cur.img.destroy();
			cur.zone?.destroy();
			if (cur.deco) {
				this.tweens.killTweensOf(cur.deco);
				cur.deco.destroy();
			}
			this.terrainSprites.delete(key);
		}
		// New, retyped, or re-shaped: build it.
		for (const [key, tile] of want) {
			if (this.terrainSprites.has(key)) continue;
			this.terrainSprites.set(key, this.buildTerrainTile(tile, connOfTile(tile)));
		}
		// refreshDynamic resets this.interactables before calling us, so every
		// surviving bed has to re-announce itself even when its sprite didn't change.
		for (const entry of this.terrainSprites.values()) if (entry.it) this.interactables.push(entry.it);
		this.drawCacheMarks(want);
	}

	/**
	 * A survey spade's marks: the squares in this area with something buried under
	 * them. The server only sends `buriedCaches` to a player carrying one, so an
	 * empty list here is the normal case and costs a single loop.
	 *
	 * Ground that has already been shaped hides its mark — you dug it, so whatever
	 * was there has been turned up or built over.
	 */
	private drawCacheMarks(shaped: Map<string, { x: number; y: number; type: string }>) {
		for (const img of this.cacheMarks) img.destroy();
		this.cacheMarks = [];
		const s = bridge.shared.state;
		for (const c of s?.buriedCaches || []) {
			if (shaped.has(`${c.x},${c.y}`)) continue;
			const img = this.img(c.x, c.y, 'cache-mark').setDepth(1.4).setAlpha(0.85);
			this.terrain.add(img);
			this.cacheMarks.push(img);
		}
	}

	/** Build the sprite (and, for watered soil, the plant-bed hit zone) for one
	 *  tile. `conn` is which of its neighbours are the same surface. */
	private buildTerrainTile(tile: { x: number; y: number; type: string }, conn: Conn) {
		const x = tile.x * TILE + 16;
		const y = tile.y * TILE + 16;
		if (tile.type === 'water') {
			const img = this.img(x, y, ensureWaterTile(this, conn))
				.setDepth(1.6)
				.setDisplaySize(TILE + 1, TILE + 1);
			this.terrain.add(img);
			// The old surface breathed by fading each tile between alpha 1 and 0.86 on
			// its own staggered timer. That left every tile of a pond a slightly
			// different blue at any moment — drawing in the very grid the edge-aware
			// art exists to hide — so the body is flat and opaque now. The wetness
			// moved to a ripple sprite per tile instead: same shapes the old single
			// water tile drew, but the tile's hash picks which of the four, flips it
			// and nudges it, so the highlight is everywhere and repeats nowhere.
			// Offsets stay inside ±4 so a ripple can't reach across a bank onto grass.
			const h = hashStr(`${tile.x},${tile.y}`) >>> 0;
			const deco = this.img(x + ((h >>> 4) % 9) - 4, y + ((h >>> 8) % 9) - 4, `water-ripple${h % 4}`)
				.setDepth(1.62)
				.setFlipX(((h >>> 3) & 1) === 1);
			this.terrain.add(deco);
			// Half the tiles drift, the rest hold still: enough movement to read as a
			// live surface, and still fewer infinite tweens than one per water tile.
			if (!getPrefs().reduceMotion && h & 1)
				this.tweens.add({
					targets: deco,
					alpha: { from: 0.55, to: 1 },
					x: deco.x + 2.5,
					duration: 2400 + (h % 1100),
					yoyo: true,
					repeat: -1,
					ease: 'Sine.easeInOut',
				});
			// A Dipping Pail (CAN_DIP_TIER) fills straight from open water the
			// caretaker shaped, so a restored pond becomes a refill point instead of a
			// walk back to the spring. Terraform clicks still pass through, or there
			// would be no way to clear the pond again.
			if ((bridge.shared.state?.player.tools?.['watering-can'] || 1) >= DIP_TIER) {
				const dipIt: Interactable = {
					x,
					y,
					get label() {
						return t('game.label.dipWater');
					},
					action: () =>
						bridge.emit('collect-node', {
							biomeId: this.area,
							nodeId: `dip-${tile.x}-${tile.y}`,
							resourceId: 'water',
						}),
				};
				const dipZone = this.add.zone(x, y, 64, 64).setOrigin(0.5).setInteractive({ useHandCursor: true });
				this.terrain.add(dipZone);
				this.registerInteractable(dipIt, dipZone, { terraformPassthrough: true });
				return { type: tile.type, conn, img, deco, zone: dipZone, it: dipIt };
			}
			return { type: tile.type, conn, img, deco };
		}
		const img = this.img(x, y, tile.type === 'watered' ? 'watered' : 'tilled').setDepth(1.5);
		this.terrain.add(img);
		if (tile.type !== 'watered') return { type: tile.type, conn, img };
		// watered beds are ready for planting; terraform clicks still reach the
		// soil here so the can/shovel can flood or clear it (with confirmation)
		const it: Interactable = {
			x,
			y,
			get label() {
				return t('game.label.plantBed');
			},
			verb: t('game.verb.plant'),
			action: () => bridge.emit('bed-clicked', { area: this.area, x: tile.x, y: tile.y }),
		};
		// The zone lives in the terrain group, not the dynamic one, so it survives a
		// dynamic rebuild alongside its sprite. registerInteractable pushes `it` onto
		// this.interactables; drawTerrain re-pushes it on subsequent rebuilds.
		const zone = this.add.zone(x, y, 64, 64).setOrigin(0.5).setInteractive({ useHandCursor: true });
		this.terrain.add(zone);
		this.registerInteractable(it, zone, { terraformPassthrough: true });
		return { type: tile.type, conn, img, zone, it };
	}

	/** Wire an interactable so it can also be tapped/clicked directly (mobile-first). */
	private registerInteractable(
		it: Interactable,
		hitObject?: Phaser.GameObjects.GameObject,
		opts: {
			terraformPassthrough?: boolean;
			keyOnly?: boolean;
			collect?: Interactable[];
			beforeTerraform?: (tx: number, ty: number) => void;
		} = {},
	) {
		// `collect` routes the interactable into a diffed entry instead of the live
		// list, so a surviving sprite can re-announce itself on later rebuilds
		// without re-attaching its pointer handlers.
		(opts.collect || this.interactables).push(it);
		const target =
			hitObject ||
			this.addDyn(this.add.zone(it.x, it.y, 64, 64).setOrigin(0.5).setInteractive({ useHandCursor: true }));
		// Hover feedback: light up the interactable under the pointer even before you
		// reach it, so it's clear what a click will act on (visuals are unchanged).
		target.on('pointerover', () => {
			if (!bridge.shared.uiBlocking) this.hoveredIt = it;
		});
		target.on('pointerout', () => {
			if (this.hoveredIt === it) this.hoveredIt = null;
		});
		// keyOnly: the interactable still shows its hover highlight and prompt, and
		// the interact key still runs it, but a CLICK is left alone for whatever else
		// owns it. Beds use this so tapping one opens the move/pick-up menu instead of
		// putting you to sleep — an action that skips the clock to dawn is far too
		// destructive to fire from a stray click on a thing you walked past.
		if (opts.keyOnly) return;
		target.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
			if (bridge.shared.uiBlocking) return; // a modal is open — clicks don't reach the world
			if (this.placementObjectId || this.movingPlacementId) return;
			if (this.activeTool === 'paint' && this.isHome) return; // painting takes over clicks indoors
			// Ground tiles (watered beds) and gather nodes let terraform clicks pass
			// through to the soil beneath — a bed can be flooded or cleared, and a node
			// steps aside (see the node registration in drawNodes). Chests and stations
			// always run their own action instead: they can't move out of the way, and
			// holding the shovel or can should never turn "open chest" into a baffling
			// terraform error.
			if (this.terraformAction() && opts.terraformPassthrough) {
				const tx = Math.floor(pointer.worldX / TILE);
				const ty = Math.floor(pointer.worldY / TILE);
				this.terraformClick(pointer, tx, ty, opts.beforeTerraform);
				return;
			}
			if (pointer.event && (pointer.event as MouseEvent).shiftKey) return; // shift = pick up
			// Nothing to do here right now (a gathering spot still regrowing): the
			// click is just a click on the ground, so walk to it. You should be able
			// to click anywhere to move there.
			if (it.available && !it.available()) {
				if (this.clickToMoveOn(pointer)) this.walkTo(pointer, pointer.worldX, pointer.worldY);
				return;
			}
			const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, it.x, it.y);
			if (dist <= 155) it.action();
			else if (this.clickToMoveOn(pointer))
				// Too far to use: walk over, then use it. Arriving at 120 rather than
				// the 155 reach leaves room for the last step to land short.
				this.walkTo(pointer, it.x, it.y, {
					arrived: () => Phaser.Math.Distance.Between(this.player.x, this.player.y, it.x, it.y) <= 120,
					onArrive: () => it.action(),
					stuckToast: t('game.toast.walkCloser'),
				});
			else bridge.emit('toast', { text: t('game.toast.walkCloser'), kind: 'info' });
		});
	}

	/** Soft ground details that change with biome health: cracks heal into tufts and flowers. */
	private drawDoodads() {
		const state = bridge.shared.state?.biomeStates.find((b) => b.biomeId === this.area);
		const health = state?.health ?? 5;
		const rng = mulberry32(hashStr(`${this.area}-doodads`));
		const spot = (): { x: number; y: number } | null => {
			const x = (1 + rng() * (this.landRight - 2)) * TILE;
			const y = (this.playTop + 1.4 + rng() * (this.rows - this.playTop - 2.4)) * TILE;
			if (
				this.area === 'meadow' &&
				x > (CAMP_BLOCK.x0 - 0.4) * TILE &&
				x < (CAMP_BLOCK.x1 + 0.4) * TILE &&
				y > (CAMP_BLOCK.y0 - 0.4) * TILE &&
				y < (CAMP_BLOCK.y1 + 0.4) * TILE
			)
				return null;
			return { x, y };
		};
		const scatter = (key: string, count: number, alpha = 1) => {
			for (let i = 0; i < count; i++) {
				const p = spot();
				if (!p) continue;
				this.addDyn(
					this.img(p.x, p.y, key)
						.setDepth(1)
						.setAlpha(alpha)
						.setAngle(rng() * 20 - 10),
				);
			}
		};
		// density scales with the biome's playable area so big maps aren't barren
		const dScale = Math.max(1, (this.landRight * (this.rows - this.playTop)) / (30 * 20));

		// Graywind Heights reads as high, rocky tundra — scree, boulders and snow
		// patches dominate; even fully restored it stays sparse and grey-green, not
		// a lush green meadow.
		if (this.area === 'alpine') {
			scatter('crack', Math.round(((100 - health) / 100) * 18 * dScale), 0.7);
			scatter('pebble', Math.round(30 * dScale), 0.85); // heavy scree
			// scattered boulders (bigger grey rocks)
			for (let i = 0; i < Math.round(16 * dScale); i++) {
				const p = spot();
				if (!p) continue;
				const w = 16 + rng() * 16;
				this.addDyn(this.add.ellipse(p.x, p.y, w, w * 0.72, C('#8f8e88')).setDepth(1));
				this.addDyn(
					this.add
						.ellipse(p.x - w * 0.15, p.y - w * 0.18, w * 0.5, w * 0.32, C('#a7a69f'))
						.setDepth(1.01)
						.setAlpha(0.8),
				);
			}
			// snow patches — more as the slope recovers and holds snowmelt
			for (let i = 0; i < Math.round((6 + (health / 100) * 16) * dScale); i++) {
				const p = spot();
				if (!p) continue;
				this.addDyn(this.add.ellipse(p.x, p.y, 20 + rng() * 22, 12 + rng() * 12, 0xffffff, 0.7).setDepth(0.9));
			}
			// only sparse alpine turf + a few hardy blooms, never a full green carpet
			scatter('tuft', Math.round(((health / 100) * 14 + 3) * dScale), 0.85);
			scatter('tinyflower', Math.max(0, Math.round(((health - 40) / 100) * 10 * dScale)));
			return;
		}

		scatter('crack', Math.round(((100 - health) / 100) * 26 * dScale), 0.8);
		scatter('pebble', Math.round(12 * dScale), 0.8);
		scatter('tuft', Math.round(((health / 100) * 44 + 4) * dScale));
		// The first flowers show from about a tenth of the way back, not a quarter:
		// a playtester at 23% health saw no change in the ground yet.
		scatter('tinyflower', Math.max(0, Math.round(((health - 10) / 100) * 26 * dScale)));
	}

	private addDyn<T extends Phaser.GameObjects.GameObject>(obj: T): T {
		this.dynamic.add(obj);
		return obj;
	}

	/**
	 * `add.image` wrapper — procedural textures are TEX_SCALE× supersampled
	 * (see textures.ts), so every sprite renders at INV_TEX_SCALE to appear at
	 * its logical size. Any later setScale must multiply by INV_TEX_SCALE too.
	 */
	private img(x: number, y: number, key: string): Phaser.GameObjects.Image {
		return this.add.image(x, y, key).setScale(INV_TEX_SCALE);
	}

	/** The little four-point star used wherever the world says "something here
	 *  for you" — harvest-ready plants and the binoculars' unrecorded-animal
	 *  marker share it, so the cue reads the same across the preserve. */
	private ensureMoteTexture() {
		if (this.textures.exists('harvest-mote')) return;
		const g = this.make.graphics({ x: 0, y: 0 }, false);
		g.scaleCanvas(TEX_SCALE, TEX_SCALE);
		g.fillStyle(0xffffff, 1).fillPoints(
			[
				{ x: 5, y: 0 },
				{ x: 6.2, y: 3.8 },
				{ x: 10, y: 5 },
				{ x: 6.2, y: 6.2 },
				{ x: 5, y: 10 },
				{ x: 3.8, y: 6.2 },
				{ x: 0, y: 5 },
				{ x: 3.8, y: 3.8 },
			],
			true,
		);
		g.generateTexture('harvest-mote', 10 * TEX_SCALE, 10 * TEX_SCALE);
		g.destroy();
	}

	/**
	 * A gentle golden shimmer over a trail gate that's been unlocked but not yet
	 * walked through — so a freshly opened way onward is unmistakable. Stops once
	 * the destination biome has been visited (and respects reduce-motion).
	 */
	private gateSparkle(x: number, y: number, targetBiome: string) {
		const visited = bridge.shared.state?.player.visitedBiomes || [];
		if (visited.includes(targetBiome)) return; // already been through — no shimmer
		if (getPrefs().reduceMotion) return;
		if (!this.textures.exists('gate-sparkle')) {
			const g = this.make.graphics({ x: 0, y: 0 }, false);
			g.scaleCanvas(TEX_SCALE, TEX_SCALE);
			g.fillStyle(0xffffff, 1);
			// a small 4-point star
			g.fillPoints(
				[
					{ x: 6, y: 0 },
					{ x: 7.4, y: 4.6 },
					{ x: 12, y: 6 },
					{ x: 7.4, y: 7.4 },
					{ x: 6, y: 12 },
					{ x: 4.6, y: 7.4 },
					{ x: 0, y: 6 },
					{ x: 4.6, y: 4.6 },
				],
				true,
			);
			g.generateTexture('gate-sparkle', 12 * TEX_SCALE, 12 * TEX_SCALE);
			g.destroy();
		}
		// A handful of little stars around the gate that twinkle in and out — built
		// from tweened sprites (the same reliable path the rest of the world uses)
		// rather than a particle emitter.
		const rng = mulberry32(hashStr(`gate-sparkle:${this.area}:${targetBiome}`));
		const tints = [0xffe9a8, 0xfff4c2, 0xcde7ff];
		for (let i = 0; i < 6; i++) {
			const ox = (rng() - 0.5) * 46;
			const oy = (rng() - 0.5) * 50 - 6;
			const star = this.addDyn(this.img(x + ox, y + oy, 'gate-sparkle'))
				.setDepth(y + 60)
				.setAlpha(0)
				.setScale(0)
				.setTint(tints[i % tints.length]);
			star.setBlendMode(Phaser.BlendModes.ADD);
			const peak = 0.12 + rng() * 0.09;
			this.tweens.add({
				targets: star,
				scale: { from: 0, to: peak },
				alpha: { from: 0, to: 0.95 },
				angle: { from: -20, to: 40 },
				duration: 620 + rng() * 360,
				delay: i * 200 + rng() * 220,
				hold: 90,
				yoyo: true,
				repeat: -1,
				repeatDelay: 500 + rng() * 900,
				ease: 'Sine.easeInOut',
			});
		}
	}

	/**
	 * Live "what's still needed to open this gate" line, for the bottom prompt when
	 * standing at a locked gate. Compares the destination biome's unlock rules to
	 * current progress and lists only the parts not yet met.
	 */
	private gateRequirementText(biomeId: string): string {
		const st = bridge.shared.state;
		const d = bridge.shared.data;
		const biome = d?.biomes.find((b) => b.id === biomeId);
		const name = this.biomeName(biomeId, biome?.name || biomeId);
		const u: any = biome?.unlock;
		if (!u || !st) return t('game.gate.locked', { name });
		const prereqName = this.biomeName(u.biome, d?.biomes.find((b) => b.id === u.biome)?.name || u.biome);
		const prereq = st.biomeStates.find((b) => b.biomeId === u.biome);
		const needs: string[] = [];
		if (u.minHealth) {
			const cur = Math.round(prereq?.health || 0);
			if (cur < u.minHealth)
				needs.push(
					t('game.gate.needHealth', {
						biome: prereqName,
						goal: u.minHealth,
						cur,
					}),
				);
		}
		if (u.minAnimals) {
			const cur = prereq?.returnedCount || 0;
			if (cur < u.minAnimals)
				needs.push(
					t('game.gate.needAnimals', {
						biome: prereqName,
						goal: u.minAnimals,
						cur,
					}),
				);
		}
		if (u.minTotalAnimals) {
			const cur = st.discoveries?.length || 0;
			if (cur < u.minTotalAnimals) needs.push(t('game.gate.needTotalAnimals', { goal: u.minTotalAnimals, cur }));
		}
		if (u.requiresItem) {
			const have =
				(st.player.craftedItems?.[u.requiresItem] || 0) + ((st.player as any).craftedEver?.[u.requiresItem] || 0);
			if (have <= 0) {
				const obj = d?.habitatObjects.find((o) => o.id === u.requiresItem);
				needs.push(
					t('game.gate.needKit', {
						item: obj ? content('habitatObject', obj.id, 'name', obj.name) : u.requiresItem,
					}),
				);
			}
		}
		if (!needs.length) return t('game.gate.almost', { name });
		return t('game.gate.stillNeeds', {
			name,
			needs: needs.join(t('game.gate.sep')),
		});
	}

	/**
	 * The fixed landmarks of each biome — camp, gates, trail signs, shoreline
	 * fixtures. One method per biome: they share nothing but the state they read,
	 * and every one of them is a list of "put this here", so keeping six of them in
	 * one 300-line chain only ever meant scrolling past five biomes to reach the
	 * one you came to change.
	 */
	private drawStaticFeatures() {
		const state = bridge.shared.state;
		this.drawStation();
		switch (this.area) {
			case 'meadow':
				return this.drawMeadowFeatures(state);
			case 'forest':
				return this.drawForestFeatures(state);
			case 'wetland':
				return this.drawWetlandFeatures(state);
			case 'desert':
				return this.drawDesertFeatures(state);
			case 'alpine':
				return this.drawAlpineFeatures(state);
			case 'coastal':
				return this.drawCoastalFeatures(state);
		}
	}

	/** This area's station tier for the current save (0 when it has none). */
	private stationTierHere(): number {
		return stationTier(bridge.shared.state?.player, this.area);
	}

	/**
	 * The station standing in this biome (src/stations.ts, src/structures.ts): the
	 * building for its current tier, anchored on the south edge of that tier's
	 * footprint, a door to step inside, and a sign beside it with the tier shown
	 * as pips and the station menu behind it.
	 *
	 * Drawn only for stations that are live; the others keep their reserved
	 * grounds empty until their phase of the update builds them.
	 */
	private drawStation() {
		if (!isLiveStation(this.area)) return;
		const biome = this.area as StationBiome;
		const tier = this.stationTierHere();
		if (tier < 1) return;
		const site = STATION_SITES[biome];
		const fp = site.footprint[tier as 1 | 2 | 3];
		const key = `station-${biome}-${tier}`;
		if (!makeStationTexture(this, key)) return;
		const cx = ((fp.x0 + fp.x1 + 1) / 2) * TILE;
		const base = (fp.y1 + 1) * TILE;
		this.addDyn(this.img(cx, base, key).setOrigin(0.5, 1).setDepth(base));

		// The door and sign belong to the building as it stands now, right in front
		// of it, not out where the Tier 3 front will one day be.
		const doorTile = stationDoor(biome, tier);
		const door = { x: (doorTile.x + 0.5) * TILE, y: (doorTile.y + 0.3) * TILE };
		this.registerInteractable({
			x: door.x,
			y: door.y,
			get label() {
				return t('game.label.enterStation', { name: t(`panels.stations.${biome}.name`) });
			},
			action: () => bridge.emit('request-area', { area: stationArea(biome) }),
		});

		// The sign, beside the door: the station menu on interact.
		const sx = (doorTile.x + 2) * TILE;
		const sy = (doorTile.y + 0.5) * TILE;
		this.addDyn(
			this.img(sx, sy + 16, 'shadow')
				.setDepth(3)
				.setScale(0.9 * INV_TEX_SCALE, 0.7 * INV_TEX_SCALE),
		);
		this.solidProps.add(this.addDyn(this.img(sx, sy, 'sign').setDepth(sy)));
		this.registerInteractable({
			x: sx,
			y: sy,
			get label() {
				return t('game.label.readStationSign', { name: t(`panels.stations.${biome}.name`) });
			},
			action: () => bridge.emit('open-station', { biome }),
		});
	}

	/**
	 * A station's floor, laid the way its building is built (src/stationDecor.ts):
	 * clay tile in the desert, flagstone on the mountain, long boards by the water.
	 * The Observatory keeps the plank grid every room already has.
	 */
	private drawStationFloor(r: RoomSpec, biome: StationBiome) {
		const look = STATION_LOOKS[biome].floor;
		if (look === 'planks') return;
		const g = this.addDyn(this.add.graphics().setDepth(0.215));
		for (const room of r.rooms) {
			for (let ty = room.y0; ty <= room.y1; ty++)
				for (let tx = room.x0; tx <= room.x1; tx++) {
					const x = tx * TILE,
						y = ty * TILE;
					const seed = ((tx * 73856093) ^ (ty * 19349663)) >>> 0;
					if (look === 'tile') {
						// four clay tiles a square, every other square a shade warmer
						if ((tx + ty) % 2 === 0) g.fillStyle(0xffffff, 0.07).fillRect(x, y, TILE, TILE);
						g.fillStyle(0x7a4a2a, 0.12)
							.fillRect(x + TILE / 2 - 0.5, y, 1, TILE)
							.fillRect(x, y + TILE / 2 - 0.5, TILE, 1);
					} else if (look === 'stone') {
						// two flagstones a tile, the joints staggered row to row
						const off = ty % 2 ? 8 : 0;
						g.fillStyle(0x000000, 0.08);
						g.fillRoundedRect(x + 1 + off / 2, y + 1, 18 - (seed % 4), 13, 4);
						g.fillRoundedRect(x + 20 - off / 4 - (seed % 3), y + 1, 11, 13, 3);
						g.fillRoundedRect(x + 1, y + 17, 12 + (seed % 5), 13, 4);
						g.fillRoundedRect(x + 16 + (seed % 3), y + 17, 15 - (seed % 3), 13, 4);
						g.fillStyle(0xffffff, 0.06)
							.fillRect(x + 3, y + 2, 10, 2)
							.fillRect(x + 3, y + 18, 7, 2);
					} else {
						// long boards, a seam somewhere along each one
						g.fillStyle(0x000000, 0.07);
						for (let k = 1; k < 4; k++) g.fillRect(x, y + k * 8, TILE, 1);
						g.fillStyle(0x000000, 0.06).fillRect(x + (seed % 24) + 4, y + 8 * (seed % 4), 1, 8);
						g.fillStyle(0xffffff, 0.05).fillRect(x, y + 1, TILE, 2);
					}
				}
		}
	}

	/**
	 * What a station's rooms are dressed with at its tier (src/stationDecor.ts):
	 * windows looking out on its own country, things on the walls and in the
	 * corners, warm lamps from Tier 2 and a string of lights at Tier 3. None of it
	 * is used; it is how an upgrade shows the moment you walk in.
	 */
	private drawStationDressing(biome: StationBiome, r: RoomSpec) {
		const tier = Math.max(1, stationTier(bridge.shared.state?.player, biome));
		const d = stationDressing(biome, tier);
		const view = C(STATION_LOOKS[biome].view);
		const roomOf = (id: string) => r.rooms.find((rm) => rm.id === id);
		const calm = getPrefs().reduceMotion;

		for (const w of d.windows) {
			const room = roomOf(w.room);
			if (!room) continue;
			const cx = (room.x0 + w.dx) * TILE + 16,
				cy = (room.y0 - 1) * TILE + 15;
			this.addDyn(this.add.rectangle(cx, cy, TILE * 0.8, TILE * 0.7, C('#3b2c1e')).setDepth(0.14));
			this.addDyn(this.add.rectangle(cx, cy, TILE * 0.66, TILE * 0.56, view).setDepth(0.141));
			// sky lighter at the top of the glass, and the frame's cross bars
			this.addDyn(this.add.rectangle(cx, cy - TILE * 0.17, TILE * 0.66, TILE * 0.2, 0xffffff, 0.28).setDepth(0.142));
			this.addDyn(this.add.rectangle(cx, cy, 2, TILE * 0.56, C('#3b2c1e')).setDepth(0.143));
			this.addDyn(this.add.rectangle(cx, cy, TILE * 0.66, 2, C('#3b2c1e')).setDepth(0.143));
			this.addDyn(
				this.add
					.rectangle(cx, cy + TILE * 0.38, TILE * 0.9, 4, C(this.paintAt(r, room.x0, room.y0).accent))
					.setDepth(0.144),
			);
		}

		for (const p of d.pieces) {
			const room = roomOf(p.room);
			const key = `obj-${p.shape}`;
			if (!room || !this.textures.exists(key)) continue;
			const x = (room.x0 + p.dx) * TILE + 16;
			if (p.dy < 0) {
				this.addDyn(this.img(x, (room.y0 - 1) * TILE + 19, key).setDepth(0.16));
				continue;
			}
			const y = (room.y0 + p.dy) * TILE + 16;
			this.addDyn(this.img(x, y, key).setDepth(y));
			if (d.lamps && LIGHT_SHAPES.has(p.shape)) {
				const glow = this.addDyn(
					this.img(x, y, 'glow')
						.setTint(0xffcf80)
						.setDepth(0.23)
						.setScale(1.3 * INV_TEX_SCALE)
						.setAlpha(0.42),
				);
				glow.setBlendMode(Phaser.BlendModes.ADD);
				if (!calm)
					this.tweens.add({
						targets: glow,
						alpha: { from: 0.42, to: 0.28 },
						duration: 1600 + (p.dx % 3) * 300,
						yoyo: true,
						repeat: -1,
						ease: 'Sine.easeInOut',
					});
			}
		}

		if (d.stringLights) {
			const main = roomOf('main');
			if (main) {
				const y0 = (main.y0 - 1) * TILE + TILE - 5;
				const span = (main.x1 - main.x0 + 1) * TILE;
				const cord = this.addDyn(this.add.graphics().setDepth(0.17));
				cord.lineStyle(1, 0x3a2e22, 0.7).beginPath();
				const sag = (u: number) => y0 + Math.sin(u * Math.PI * 4) * 2.5;
				for (let i = 0; i <= 48; i++) {
					const u = i / 48;
					const px = main.x0 * TILE + u * span;
					if (i === 0) cord.moveTo(px, sag(u));
					else cord.lineTo(px, sag(u));
				}
				cord.strokePath();
				const colors = ['#ffd27a', '#ffb3a7', '#a8e0c8', '#bcd4ff'];
				const bulbs = (main.x1 - main.x0 + 1) * 2;
				for (let i = 0; i < bulbs; i++) {
					const u = (i + 0.5) / bulbs;
					const bulb = this.addDyn(
						this.add.circle(main.x0 * TILE + u * span, sag(u) + 2, 2.2, C(colors[i % colors.length])).setDepth(0.171),
					);
					if (!calm && i % 3 === 0)
						this.tweens.add({
							targets: bulb,
							alpha: { from: 1, to: 0.55 },
							duration: 900 + i * 37,
							yoyo: true,
							repeat: -1,
							ease: 'Sine.easeInOut',
						});
				}
			}
		}
	}

	/** The things inside a station to walk up to and use, for its current tier. */
	private drawStationFixtures(biome: StationBiome, r: RoomSpec) {
		const tier = Math.max(1, stationTier(bridge.shared.state?.player, biome));
		for (const f of tierDef(biome, tier).fixtures) {
			const room = r.rooms.find((rm) => rm.id === f.room);
			if (!room) continue;
			const x = (room.x0 + f.dx + 0.5) * TILE;
			const y = (room.y0 + f.dy + 0.5) * TILE;
			const key = this.textures.exists(`obj-${f.shape}`) ? `obj-${f.shape}` : 'obj-kit';
			this.addDyn(this.img(x, y, key).setDepth(y));
			this.registerInteractable({
				x,
				y,
				get label() {
					return t(`panels.stations.fixtures.${f.id}.name`);
				},
				action: () => bridge.emit('open-station-fixture', { biome, id: f.id }),
			});
		}
	}

	private drawMeadowFeatures(state: typeof bridge.shared.state) {
		// base camp: tent + flickering campfire (the crafting station/chest are placements)
		const tx2 = CAMP.tent.x * TILE,
			ty2 = CAMP.tent.y * TILE;
		// the camp building reflects your home: a tent until you build it, then your
		// chosen style, growing a little as Space is upgraded
		const homeC: any = state?.player?.home;
		const built = !!homeC?.styleLocked;
		const wantKey = built ? `home-${homeC.style}` : 'tent';
		const homeKey = this.textures.exists(wantKey) ? wantKey : 'tent';
		// the camp building grows gradually: a small tent, then each Space level a bit bigger
		const homeScale = built ? 1 + Math.max(0, (homeC.space || 2) - 2) * 0.1 : 0.85;
		this.campScale = homeScale;
		this.addDyn(
			this.img(tx2, ty2 + 22, 'shadow')
				.setDepth(3)
				.setScale(2.0 * homeScale * INV_TEX_SCALE, 1.1 * INV_TEX_SCALE),
		);
		this.addDyn(
			this.img(tx2, ty2, homeKey)
				.setDepth(ty2)
				.setScale(homeScale * INV_TEX_SCALE),
		);
		// step inside your home to decorate it. Anchored at the door, the bottom of
		// the building: it used to sit at its middle, which the solid footprint
		// keeps you a good 40px from, so the signpost beside the door or the chest
		// nearby usually won the "nearest" test and E did something else.
		this.registerInteractable({
			x: tx2,
			y: ty2 + 26 * homeScale,
			get label() {
				return t('game.label.stepInside');
			},
			action: () => bridge.emit('request-area', { area: 'home' }),
		});
		// the upgrade signpost — shown only while something's left to upgrade
		const tracks = bridge.shared.data?.homeTracks as any;
		const fullyUpgraded =
			built &&
			tracks &&
			['space', 'comfort', 'decor', 'light'].every((k) => (homeC[k] || 1) >= (tracks[k]?.levels.length || 1));
		if (!fullyUpgraded) {
			const sgx = (CAMP.tent.x - 1.2) * TILE,
				sgy = (CAMP.tent.y + 1.1) * TILE;
			this.addDyn(
				this.img(sgx, sgy + 16, 'shadow')
					.setDepth(3)
					.setScale(0.9 * INV_TEX_SCALE, 0.7 * INV_TEX_SCALE),
			);
			this.solidProps.add(this.addDyn(this.img(sgx, sgy, 'sign').setDepth(sgy)));
			this.registerInteractable({
				x: sgx,
				y: sgy,
				get label() {
					return t('game.label.upgradeHome');
				},
				action: () => bridge.emit('open-home'),
			});
		}
		const fx = CAMP.fire.x * TILE,
			fy = CAMP.fire.y * TILE;
		const fireGlow = this.addDyn(
			this.img(fx, fy, 'glow')
				.setTint(0xffb84f)
				.setDepth(fy - 1)
				.setScale(1.3 * INV_TEX_SCALE),
		);
		(fireGlow as Phaser.GameObjects.Image).setBlendMode(Phaser.BlendModes.ADD);
		this.addDyn(this.img(fx, fy, 'campfire').setDepth(fy));
		// bright core layered ABOVE the fire so the peak brightness sits on the flame
		const fireCore = this.addDyn(
			this.img(fx, fy, 'glow')
				.setTint(0xffd98a)
				.setDepth(fy + 2)
				.setAlpha(0.4)
				.setScale(0.55 * INV_TEX_SCALE),
		);
		(fireCore as Phaser.GameObjects.Image).setBlendMode(Phaser.BlendModes.ADD);

		const gx = (this.cols - 1.2) * TILE;
		const gy = this.dimsOf(this.area).gateY * TILE;
		const forestUnlocked = state?.player.unlockedBiomes.includes('forest');
		const forestOpen = forestUnlocked && this.biomeDef('forest')?.explorable;
		this.addDyn(this.img(gx, gy, forestOpen ? 'gate' : 'sign').setDepth(gy));
		if (forestOpen) this.gateSparkle(gx, gy, 'forest');
		const forestName = this.biomeName('forest', 'Old Hollow Forest');
		this.registerInteractable({
			x: gx,
			y: gy,
			label: forestOpen
				? t('game.label.walkTo', { name: forestName })
				: t('game.label.readTrailSign', { name: forestName }),
			liveLabel: forestOpen ? undefined : () => this.gateRequirementText('forest'),
			action: () => {
				if (forestOpen) bridge.emit('request-area', { area: 'forest' });
				else {
					const label = this.unlockLabel('forest') || t('game.toast.restoreMeadowFirst');
					bridge.emit('toast', {
						text: t('game.toast.forestOvergrown', { label }),
						kind: 'info',
					});
				}
			},
		});
	}

	private drawForestFeatures(state: typeof bridge.shared.state) {
		const gx = 1.2 * TILE;
		const gy = this.dimsOf(this.area).gateY * TILE;
		this.addDyn(this.img(gx, gy, 'gate').setDepth(gy));
		// `this` inside the getter would be the interactable, not the scene.
		const backLabel = () => t('game.label.walkBackTo', { name: this.biomeName('meadow', 'Willow Meadow') });
		this.registerInteractable({
			x: gx,
			y: gy,
			get label() {
				return backLabel();
			},
			action: () => bridge.emit('request-area', { area: 'meadow' }),
		});

		const sx = (this.cols - 1.2) * TILE;
		const sy = gy;
		const wetlandUnlocked = state?.player.unlockedBiomes.includes('wetland');
		const wetlandExplorable = this.biomeDef('wetland')?.explorable;
		const wetlandOpen = wetlandUnlocked && wetlandExplorable;
		this.addDyn(this.img(sx, sy, wetlandOpen ? 'gate' : 'sign').setDepth(sy));
		if (wetlandOpen) this.gateSparkle(sx, sy, 'wetland');
		const wetlandName = this.biomeName('wetland', 'Rushwater Wetland');
		this.registerInteractable({
			x: sx,
			y: sy,
			label: wetlandOpen
				? t('game.label.walkTo', { name: wetlandName })
				: t('game.label.readTrailSign', { name: wetlandName }),
			liveLabel: wetlandOpen ? undefined : () => this.gateRequirementText('wetland'),
			action: () => {
				if (wetlandOpen) {
					bridge.emit('request-area', { area: 'wetland' });
					return;
				}
				const text = wetlandUnlocked
					? t('game.toast.wetlandUnlocked')
					: t('game.toast.wetlandWashedOut', {
							label: this.unlockLabel('wetland'),
						});
				bridge.emit('toast', { text, kind: 'info' });
			},
		});
	}

	private drawWetlandFeatures(state: typeof bridge.shared.state) {
		// gate back to the forest on the west edge
		const gx = 1.2 * TILE;
		const gy = this.dimsOf(this.area).gateY * TILE;
		this.addDyn(this.img(gx, gy, 'gate').setDepth(gy));
		// `this` inside the getter would be the interactable, not the scene.
		const backLabel = () => t('game.label.walkBackTo', { name: this.biomeName('forest', 'Old Hollow Forest') });
		this.registerInteractable({
			x: gx,
			y: gy,
			get label() {
				return backLabel();
			},
			action: () => bridge.emit('request-area', { area: 'forest' }),
		});

		// trail east toward the desert (Redstone Scrubland)
		const sx = (this.cols - 1.2) * TILE;
		const sy = gy;
		const desertUnlocked = state?.player.unlockedBiomes.includes('desert');
		const desertExplorable = this.biomeDef('desert')?.explorable;
		const desertOpen = desertUnlocked && desertExplorable;
		this.addDyn(this.img(sx, sy, desertOpen ? 'gate' : 'sign').setDepth(sy));
		if (desertOpen) this.gateSparkle(sx, sy, 'desert');
		const desertName = this.biomeName('desert', 'Redstone Scrubland');
		this.registerInteractable({
			x: sx,
			y: sy,
			label: desertOpen
				? t('game.label.walkTo', { name: desertName })
				: t('game.label.readTrailSign', { name: desertName }),
			liveLabel: desertOpen ? undefined : () => this.gateRequirementText('desert'),
			action: () => {
				if (desertOpen) {
					bridge.emit('request-area', { area: 'desert' });
					return;
				}
				const text = desertUnlocked
					? t('game.toast.desertUnlocked')
					: t('game.toast.desertBlocked', {
							label: this.unlockLabel('desert'),
						});
				bridge.emit('toast', { text, kind: 'info' });
			},
		});
	}

	private drawDesertFeatures(state: typeof bridge.shared.state) {
		// gate back to the wetland on the west edge
		const gx = 1.2 * TILE;
		const gy = this.dimsOf(this.area).gateY * TILE;
		this.addDyn(this.img(gx, gy, 'gate').setDepth(gy));
		// `this` inside the getter would be the interactable, not the scene.
		const backLabel = () => t('game.label.walkBackTo', { name: this.biomeName('wetland', 'Rushwater Wetland') });
		this.registerInteractable({
			x: gx,
			y: gy,
			get label() {
				return backLabel();
			},
			action: () => bridge.emit('request-area', { area: 'wetland' }),
		});

		// trail east toward the alpine heights (Graywind Heights)
		const sx = (this.cols - 1.2) * TILE;
		const sy = gy;
		const alpineUnlocked = state?.player.unlockedBiomes.includes('alpine');
		const alpineExplorable = this.biomeDef('alpine')?.explorable;
		const alpineOpen = alpineUnlocked && alpineExplorable;
		this.addDyn(this.img(sx, sy, alpineOpen ? 'gate' : 'sign').setDepth(sy));
		if (alpineOpen) this.gateSparkle(sx, sy, 'alpine');
		const alpineName = this.biomeName('alpine', 'Graywind Heights');
		this.registerInteractable({
			x: sx,
			y: sy,
			label: alpineOpen
				? t('game.label.walkTo', { name: alpineName })
				: t('game.label.readTrailSign', { name: alpineName }),
			liveLabel: alpineOpen ? undefined : () => this.gateRequirementText('alpine'),
			action: () => {
				if (alpineOpen) {
					bridge.emit('request-area', { area: 'alpine' });
					return;
				}
				const text = alpineUnlocked
					? t('game.toast.alpineUnlocked')
					: t('game.toast.alpineBlocked', {
							label: this.unlockLabel('alpine'),
						});
				bridge.emit('toast', { text, kind: 'info' });
			},
		});
	}

	private drawAlpineFeatures(state: typeof bridge.shared.state) {
		// Graywind Heights: the mountain range is drawn statically (drawGround);
		// here we just place the trail gates in the playable region below it.
		const gy = this.dimsOf(this.area).gateY * TILE;

		// gate back to the desert on the west edge
		const gx = 1.2 * TILE;
		this.addDyn(this.img(gx, gy, 'gate').setDepth(gy));
		// `this` inside the getter would be the interactable, not the scene.
		const backLabel = () => t('game.label.walkBackTo', { name: this.biomeName('desert', 'Redstone Scrubland') });
		this.registerInteractable({
			x: gx,
			y: gy,
			get label() {
				return backLabel();
			},
			action: () => bridge.emit('request-area', { area: 'desert' }),
		});

		// trail east toward the coast (Pelican Shore)
		const sx = (this.cols - 1.2) * TILE;
		const coastalUnlocked = state?.player.unlockedBiomes.includes('coastal');
		const coastalExplorable = this.biomeDef('coastal')?.explorable;
		const coastalOpen = coastalUnlocked && coastalExplorable;
		this.addDyn(this.img(sx, gy, coastalOpen ? 'gate' : 'sign').setDepth(gy));
		if (coastalOpen) this.gateSparkle(sx, gy, 'coastal');
		const coastalName = this.biomeName('coastal', 'Pelican Shore');
		this.registerInteractable({
			x: sx,
			y: gy,
			label: coastalOpen
				? t('game.label.walkTo', { name: coastalName })
				: t('game.label.readTrailSign', { name: coastalName }),
			liveLabel: coastalOpen ? undefined : () => this.gateRequirementText('coastal'),
			action: () => {
				if (coastalOpen) {
					bridge.emit('request-area', { area: 'coastal' });
					return;
				}
				const text = coastalUnlocked
					? t('game.toast.coastalUnlocked')
					: t('game.toast.coastalSnowedIn', {
							label: this.unlockLabel('coastal'),
						});
				bridge.emit('toast', { text, kind: 'info' });
			},
		});
	}

	private drawCoastalFeatures(state: typeof bridge.shared.state) {
		// Pelican Shore is the last biome. The ocean runs down the whole east
		// edge (drawn statically in drawCoastBand), so there's no eastern gate —
		// only the trail back up to Graywind Heights on the west edge.
		const gx = 1.2 * TILE;
		const gy = this.dimsOf(this.area).gateY * TILE;
		this.addDyn(this.img(gx, gy, 'gate').setDepth(gy));
		// `this` inside the getter would be the interactable, not the scene.
		const backLabel = () => t('game.label.walkBackUpTo', { name: this.biomeName('alpine', 'Graywind Heights') });
		this.registerInteractable({
			x: gx,
			y: gy,
			get label() {
				return backLabel();
			},
			action: () => bridge.emit('request-area', { area: 'alpine' }),
		});

		// a weathered marker at the end of the shore trail, looking out to sea
		const sx = (this.landRight - 0.6) * TILE;
		const sy = 13 * TILE;
		this.addDyn(this.img(sx, sy, 'obj-driftpile').setDepth(sy));
		this.registerInteractable({
			x: sx,
			y: sy,
			get label() {
				return t('game.label.lookOcean');
			},
			action: () =>
				bridge.emit('toast', {
					text: t('game.toast.oceanView'),
					kind: 'info',
				}),
		});
	}

	private computeNodes(): NodeDef[] {
		const biome = this.biomeDef();
		if (!biome) return [];
		const s = bridge.shared.state;
		// Seed node layout by the WORLD id (not the player) so every session in one
		// world sees the same nodes in the same spots. Solo worldId === playerId, so
		// solo layouts are unchanged.
		const wid = (s as any)?.worldId || s?.player.id || 'anon';
		// A regen spot that ends up under a placement or a shaped tile relocates
		// itself to the nearest free tile, keeping its id and cooldown.
		const occupied = new Set<string>();
		for (const p of s?.placements || []) if (p.area === this.area) occupied.add(`${p.x},${p.y}`);
		for (const tt of s?.terrain || []) if (tt.area === this.area) occupied.add(`${tt.x},${tt.y}`);
		const wxType = liveWeatherType(this.worldId, this.area, s?.weather);
		const wxRes = gatherResourceFor(bridge.shared.data?.resources, this.area, wxType);
		return computeNodeLayout({
			area: this.area,
			dims: this.dimsOf(this.area),
			resources: biome.resources || [],
			nodeSeed: `${wid}-${this.area}-nodes`,
			occupied,
			weatherResourceId: wxRes?.id ?? null,
			weatherSeed: `${this.worldId}:${this.area}:wx:${wxType}`,
		});
	}

	private inCamp(tx: number, ty: number): boolean {
		return isInCamp(this.area, tx, ty);
	}

	private nearGate(tx: number, ty: number): boolean {
		return isNearGate(tx, ty, this.dimsOf(this.area));
	}

	private findFreeTile(
		cx: number,
		cy: number,
		occupied: Set<string>,
		taken: Set<string>,
	): { tx: number; ty: number } | null {
		return findFreeTileIn(cx, cy, occupied, taken, this.area, this.dimsOf(this.area));
	}

	/**
	 * The spots a sweeping basket clears alongside the one that was clicked: same
	 * material, within a couple of tiles, ready to gather now.
	 *
	 * Only the basket sweeps — the shovel and the watering can gather their own
	 * materials one spot at a time — and BASKET_SWEEP_TIER on the server is the
	 * real gate; this just decides which neighbours are worth naming.
	 */
	private sweepNeighbours(node: NodeDef): string[] {
		const s = bridge.shared.state;
		if (!s) return [];
		if ((s.player.tools?.basket || 1) < SWEEP_TIER) return [];
		const res = bridge.shared.data?.resources?.find((r: any) => r.id === node.resourceId);
		if (res?.tool !== 'basket') return [];
		const n = node as any;
		const out: string[] = [];
		for (const other of this.nodes) {
			if (out.length >= SWEEP_REACH) break;
			const o = other as any;
			if (other.id === node.id || other.resourceId !== node.resourceId) continue;
			if (Math.abs(o.tx - n.tx) > 2 || Math.abs(o.ty - n.ty) > 2) continue;
			if (!this.nodeAvailable(other)) continue;
			out.push(other.id);
		}
		return out;
	}

	private nodeAvailable(node: NodeDef): boolean {
		const s = bridge.shared.state;
		if (!s) return true;
		// Node cooldowns are world-scoped now, so match on the world id (falls back to
		// the player id for solo / legacy rows).
		const wid = (s as any).worldId || s.player.id;
		// This runs for every node, every frame, via nearestInteractable(). Building
		// the key string here and scanning nodeStates linearly cost one allocation
		// and one O(nodeStates) walk per node per frame — and nodeStates grows for
		// the life of the save, so it got worse the longer you played.
		const n = node as any;
		if (n._skWid !== wid || n._skArea !== this.area) {
			n._skWid = wid;
			n._skArea = this.area;
			n._sk = nodeStateKey(wid, this.area, node.id);
		}
		if (this.nodeStateSrc !== s.nodeStates) {
			this.nodeStateSrc = s.nodeStates;
			const m = new Map<string, any>();
			for (const ns of s.nodeStates) m.set(ns.id, ns);
			this.nodeStateMap = m;
		}
		return nodeReady(this.nodeStateMap!.get(n._sk)?.harvestedAt, s.nodeRegenSeconds, serverNow());
	}

	/**
	 * Resource nodes, diffed like terrain.
	 *
	 * The node LAYOUT is seeded from the world id, so it only changes when the set
	 * of nodes changes — not when one is gathered. Whether a node is currently
	 * available is already handled separately by updateNodeVisuals(), which just
	 * toggles two sprites. So the whole set used to be destroyed and rebuilt (a
	 * container, two images, a hit area and an infinite tween each) on every
	 * action, to end up looking identical.
	 */
	private drawNodes() {
		this.nodes = this.computeNodes();
		const want = new Map<string, NodeDef>();
		for (const node of this.nodes) want.set(node.id, node);
		for (const [id, entry] of [...this.nodeEntries]) {
			const node = want.get(id);
			if (node && this.nodeKey(node) === entry.key) continue;
			this.tweens.killTweensOf(entry.container);
			entry.container.destroy();
			this.nodeEntries.delete(id);
		}
		for (const node of this.nodes) {
			const existing = this.nodeEntries.get(node.id);
			if (existing) {
				// refreshDynamic emptied this.interactables, so survivors re-announce.
				this.interactables.push(existing.it);
				continue;
			}
			this.nodeEntries.set(node.id, this.buildNode(node));
		}
		this.updateNodeVisuals();
	}

	/** Everything about a node its sprites bake in. Availability is deliberately
	 *  absent — that is updateNodeVisuals()'s job and costs two setVisible calls. */
	private nodeKey(node: NodeDef): string {
		return `${node.resourceId}|${node.tx}|${node.ty}`;
	}

	private buildNode(node: NodeDef) {
		const data = bridge.shared.data;
		const res = data?.resources.find((r) => r.id === node.resourceId);
		const x = node.tx * TILE + 16;
		const y = node.ty * TILE + 16;
		const container = this.add.container(x, y).setDepth(y);

		const texKey = this.textures.exists(`rnode-${node.resourceId}`) ? `rnode-${node.resourceId}` : 'node';
		const img = this.img(0, 0, texKey);
		if (texKey === 'node') img.setTint(Phaser.Display.Color.HexStringToColor(res?.color || '#999999').color);
		const sprout = this.img(0, 2, 'sprout');
		container.add([img, sprout]);
		(container as any).nodeImg = img;
		(container as any).sproutImg = sprout;
		container.setSize(52, 52).setInteractive({ useHandCursor: true });
		this.nodeLayer.add(container);
		this.tweens.add({
			targets: container,
			scale: { from: 1, to: 1.07 },
			duration: 1100 + (node.tx % 5) * 130,
			yoyo: true,
			repeat: -1,
			ease: 'Sine.easeInOut',
		});
		const it: Interactable = {
			x,
			y,
			get label() {
				return t('game.label.gather', {
					name: content('resource', node.resourceId, 'name', res?.name || node.resourceId),
				});
			},
			available: () => this.nodeAvailable(node),
			action: () => {
				if (this.nodeAvailable(node))
					bridge.emit('collect-node', {
						biomeId: this.area,
						nodeId: node.id,
						resourceId: node.resourceId,
						// A sweeping basket takes the whole patch: hand the server the
						// neighboring spots of the same material that are ready right now.
						// It ignores them below the sweep tier, so this is safe to always
						// send.
						alsoNodeIds: this.sweepNeighbours(node),
					});
				// A spot that is still regrowing says nothing when clicked. The sprout
				// already shows it is coming back, and with click to move a stray click
				// on one used to end in an error toast after the walk over (playtest:
				// too much noise).
			},
		};
		// Terraform clicks pass THROUGH a gather node. Shaping the land used to stop
		// dead at every regen spot — you'd click to dig, gather a seed instead, and
		// have to build around a tile you didn't choose. Nodes are the one occupant
		// that can simply move: computeNodes() relocates any node sitting on a
		// terraformed tile to the nearest free square, keeping its id and its
		// cooldown, so digging under one nudges it aside rather than refusing.
		// (Chests and stations still swallow the click — those can't be nudged, and
		// turning "open chest" into a terraform error was the bug that rule fixed.)
		//
		// A READY node you dig under goes into the basket first. Nudged aside with its
		// item still on it, it looked like the dig had flung the item onto the next
		// tile (playtest). A node that is still regrowing just steps aside as before.
		this.registerInteractable(it, container, {
			terraformPassthrough: true,
			beforeTerraform: (tx, ty) => {
				// Looked up again: after a walk over, the spot may have moved on.
				const now = this.nodes.find((n) => n.id === node.id);
				if (!now || tx !== now.tx || ty !== now.ty) return;
				if (this.terraformActionFor(tx, ty) !== 'dig' || !this.nodeAvailable(node)) return;
				bridge.emit('collect-node', {
					biomeId: this.area,
					nodeId: node.id,
					resourceId: node.resourceId,
					alsoNodeIds: [],
				});
			},
		});
		return { key: this.nodeKey(node), container, it };
	}

	private updateNodeVisuals() {
		if (!this.alive) return;
		for (const node of this.nodes) {
			const c = this.nodeEntries.get(node.id)?.container;
			if (!c || !c.active) continue;
			const available = this.nodeAvailable(node);
			((c as any).nodeImg as Phaser.GameObjects.Image).setVisible(available);
			((c as any).sproutImg as Phaser.GameObjects.Image).setVisible(!available);
		}
	}

	// ----------------------------------------------------- feedback effects

	/** Items visibly pop out of the node, arc into your basket, and a +N floats up. */
	private playPickup(p: { nodeId: string; resourceId: string; qty: number; tool: string; color?: string }) {
		// Same mid-restart hazard the world-dirty handler guards against: during
		// scene.restart() `alive` has not flipped yet, but the scene's factories are
		// already gone — so this.add is null and every gather throws out of the
		// bridge handler. `alive` alone is not enough.
		if (!this.alive || !(this.dynamic as any)?.scene) return;
		const node = this.nodes.find((n) => n.id === p.nodeId);
		const sx = node ? node.tx * TILE + 16 : this.player.x;
		const sy = node ? node.ty * TILE + 16 : this.player.y;
		const texKey = this.textures.exists(`rnode-${p.resourceId}`) ? `rnode-${p.resourceId}` : 'node';

		// tool swing beside the player. It rides along with the caretaker for its
		// whole life, and the items below fly into it wherever it is by then: gathered
		// on the move, the basket used to hang where you'd been standing while the
		// items flew past it to your feet (playtest).
		const toolKey = `tool-${p.tool}`;
		const toolAt = () => ({ x: this.player.x + 14, y: this.player.y - 4 });
		let toolImg: Phaser.GameObjects.Image | null = null;
		if (this.textures.exists(toolKey)) {
			const at = toolAt();
			const img = this.fxSprite(at.x, at.y, toolKey).setDepth(6500).setAngle(-30);
			toolImg = img;
			const follow = () => {
				const a = toolAt();
				img.setPosition(a.x, a.y);
			};
			this.tweens.add({
				targets: img,
				angle: 28,
				duration: 220,
				yoyo: true,
				onUpdate: follow,
				onComplete: () =>
					this.tweens.add({
						targets: img,
						alpha: 0,
						duration: 160,
						onUpdate: follow,
						// Parked, not destroyed — it belongs to whoever asks next.
						onComplete: () => img.setVisible(false),
					}),
			});
		}
		// Where an item lands: in the basket while it's out, else at the caretaker.
		const landAt = () =>
			toolImg && toolImg.visible ? { x: toolImg.x, y: toolImg.y + 2 } : { x: this.player.x, y: this.player.y - 6 };
		// Little squash on the player — you can see yourself grab it.
		//
		// A yoyo tween captures its START value at the moment it begins and returns
		// THERE, not to any absolute rest pose. Gathering fast enough to overlap two
		// of these meant the second one started while the player was still mid-squash,
		// captured that squashed scale as its "rest", and yoyo'd back to it. Every
		// overlapping pickup ratcheted the distortion a little further and nothing
		// ever put it back, so a burst of rapid pickups left the caretaker visibly
		// squashed for the rest of the session.
		//
		// Killing the in-flight one and restoring the exact base scale first means
		// every squash starts from the same pose, and the final onComplete restores
		// it exactly rather than trusting float math. This is the only tween in the
		// scene that targets the player (checked), so killTweensOf is safe here — if
		// that ever stops being true, hold a reference to this tween instead.
		this.tweens.killTweensOf(this.player);
		this.player.setScale(INV_TEX_SCALE);
		this.tweens.add({
			targets: this.player,
			scaleX: 1.12 * INV_TEX_SCALE,
			scaleY: 0.9 * INV_TEX_SCALE,
			duration: 110,
			yoyo: true,
			onComplete: () => this.player.setScale(INV_TEX_SCALE),
		});

		for (let i = 0; i < Math.min(p.qty, 3); i++) {
			const item = this.fxSprite(sx, sy, texKey)
				.setDepth(6400)
				.setScale(0.55 * INV_TEX_SCALE);
			// Driven by one progress value so the target is re-read every frame and
			// the item still lands in the basket if you're walking.
			const prog = { t: 0 };
			const ex = Phaser.Math.Easing.Sine.In;
			const ey = Phaser.Math.Easing.Back.In;
			const tw = this.tweens.add({
				targets: prog,
				t: 1,
				duration: 430 + i * 90,
				delay: i * 70,
				onUpdate: () => {
					const to = landAt();
					item.setPosition(sx + (to.x - sx) * ex(prog.t), sy + (to.y - sy) * ey(prog.t));
					item.setScale((0.55 - 0.35 * prog.t) * INV_TEX_SCALE);
					item.setAlpha(1 - 0.3 * prog.t);
				},
				onComplete: () => {
					item.setVisible(false);
					item.setData('fxTween', null);
				},
			});
			item.setData('fxTween', tw);
		}
		const res = bridge.shared.data?.resources.find((r) => r.id === p.resourceId);
		this.floatText(
			sx,
			sy - 18,
			t('game.float.pickup', {
				qty: p.qty,
				name: content('resource', p.resourceId, 'name', res?.name || p.resourceId),
			}),
			'#fff7dd',
		);
	}

	private playTerraformFx(p: { x: number; y: number; action: string }) {
		// Same guard as playPickup — this is registered on the bridge right next to
		// it and torn down at the same moment.
		if (!this.alive || !(this.dynamic as any)?.scene) return;
		const x = p.x * TILE + 16;
		const y = p.y * TILE + 16;
		const toolKey = p.action === 'water' ? 'tool-watering-can' : 'tool-shovel';
		const toolImg = this.fxSprite(x + 10, y - 12, toolKey)
			.setDepth(6500)
			.setAngle(-25);
		this.tweens.add({
			targets: toolImg,
			angle: 30,
			duration: 240,
			yoyo: true,
			// Parked, not destroyed — it belongs to whoever asks next.
			onComplete: () => toolImg.setVisible(false),
		});
		const color = p.action === 'water' ? 0x8fd0e8 : 0x8a6a48;
		for (let i = 0; i < 6; i++) {
			const speck = this.fxSpeck(x, y, color).setDepth(6450);
			this.tweens.add({
				targets: speck,
				x: x + (Math.random() - 0.5) * 36,
				y: y - 6 - Math.random() * 18,
				alpha: 0,
				duration: 380 + Math.random() * 200,
				ease: 'Sine.easeOut',
				onComplete: () => speck.setVisible(false),
			});
		}
		this.floatText(
			x,
			y - 16,
			p.action === 'water'
				? t('game.float.watered')
				: p.action === 'dig'
					? t('game.float.bedReady')
					: t('game.float.cleared'),
			'#fff7dd',
		);
	}

	/** A ~3s construction flourish on the camp building when the home is built/upgraded. */
	private playBuild() {
		if (!this.alive || this.area !== 'meadow') return; // the camp building lives in the meadow
		const bx = CAMP.tent.x * TILE,
			by = CAMP.tent.y * TILE;
		// a tarp drops over the building while "construction" happens, then lifts
		const tarp = this.add.rectangle(bx, by - 4, 86, 74, C('#cdbb94'), 0.9).setDepth(by + 60);
		this.tweens.add({
			targets: tarp,
			alpha: { from: 0, to: 0.9 },
			duration: 250,
		});
		// sawdust puffs + sparkles kicking up around the base
		const puffs = this.time.addEvent({
			delay: 150,
			loop: true,
			callback: () => {
				if (!this.alive) return;
				const d = this.img(bx + (Math.random() - 0.5) * 64, by + 22 + (Math.random() - 0.5) * 16, 'glow')
					.setTint(0xe6d2a4)
					.setDepth(by + 70)
					.setScale(0.45 * INV_TEX_SCALE)
					.setAlpha(0.75)
					.setBlendMode(Phaser.BlendModes.ADD);
				this.tweens.add({
					targets: d,
					y: d.y - 20,
					alpha: 0,
					scale: 0.8 * INV_TEX_SCALE,
					duration: 620,
					ease: 'Sine.easeOut',
					onComplete: () => d.destroy(),
				});
			},
		});
		const hammer = this.time.addEvent({
			delay: 800,
			loop: true,
			callback: () => {
				if (this.alive) this.floatText(bx + (Math.random() - 0.5) * 30, by - 26, t('game.float.tapTap'), '#fff7dd');
			},
		});
		this.floatText(bx, by - 34, t('game.float.building'), '#fff7dd');
		this.time.delayedCall(3000, () => {
			puffs.remove();
			hammer.remove();
			if (!this.alive) {
				tarp.destroy();
				return;
			}
			// lift the tarp to reveal the finished building, and give it a happy little pop
			this.tweens.add({
				targets: tarp,
				alpha: 0,
				y: by - 40,
				duration: 500,
				ease: 'Sine.easeIn',
				onComplete: () => tarp.destroy(),
			});
			this.floatText(bx, by - 34, t('game.float.done'), '#d8eec2');
			bridge.emit('world-dirty'); // ensure the finished building is drawn
		});
	}

	/**
	 * Seats, and how far a caretaker drops from the seat's center to sit on it —
	 * enough that their lap lands on the surface and their boots hang in front of
	 * it. The caretaker has a seated sprite of their own (sprites/player.ts), so
	 * this is only ever a question of height.
	 */
	/** Anything you can look at yourself in — see the mirror branch in
	 *  attachPlacementInteraction and MirrorPanel in ui/Settings. The willow hoop
	 *  is the meadow's (five animals back); the driftwood one is the coast's. */
	private static readonly MIRRORS = new Set(['willowmirror', 'driftmirror']);

	private static readonly SEATS: Record<string, { dy: number }> = {
		bench: { dy: -6 },
		overlookbench: { dy: -11 },
		stool: { dy: -11 },
		armchair: { dy: -7 },
		// every other seat in the game, indoors and out. Each dy is the seating
		// surface's own height in its sprite, measured the same way as the four
		// above: the seat's center line, less half the sprite, less the ~7px from
		// the seated caretaker's origin down to their lap.
		cushions: { dy: -12 },
		cushion: { dy: -9 },
		picnic: { dy: -6 },
		lowtidebench: { dy: -10 },
		rockingchair: { dy: -6 },
		toadstool: { dy: -13 },
		lilystool: { dy: -12 },
		mosspouf: { dy: -12 },
		driftbench: { dy: -12 },
		observationblind: { dy: -9 },
		// The hammock is a seat now rather than a bed (see SLEEPABLE_OBJECTS in
		// interactions.ts). It sits lower than anything else here because the sling
		// dips: the caretaker settles INTO it rather than on top of it.
		hammock: { dy: -2 },
	};

	/** Seats you lie in rather than sit on — the prompt and the float line say so.
	 *  The pose is the same one; a hammock is not worth a second sprite. */
	private static readonly RECLINERS = new Set(['hammock']);

	/**
	 * Things that do something when you nudge them, and nothing else.
	 *
	 * The pinwheel came first and set the shape of these: press, something moves,
	 * it settles back exactly where it was. There is no state anywhere — nothing
	 * is recorded, nothing is unlocked, the save does not change — which is the
	 * point. A house you can only look at is a diorama; a house where the snow
	 * globe answers you is somewhere someone lives.
	 *
	 * Keyed by SHAPE, so the chimes and the tide chime share a line, and so does
	 * every future piece drawn with an existing shape. Each entry names its motion
	 * (see playToy) and the two strings it needs. The keys are held as data rather
	 * than as literal translate calls, so the i18n linter counts them as dynamic
	 * and reports them unused; they are spelled out in full all the same, rather
	 * than assembled from the shape, so a grep for one still lands here.
	 */
	private static readonly TOYS: Record<string, { motion: ToyMotion; label: string; float: string }> = {
		snowglobe: { motion: 'shake', label: 'game.label.toy.snowglobe', float: 'game.float.toy.snowglobe' },
		windchime: { motion: 'sway', label: 'game.label.toy.windchime', float: 'game.float.toy.windchime' },
		tidechime: { motion: 'sway', label: 'game.label.toy.tidechime', float: 'game.float.toy.tidechime' },
		prayerflags: { motion: 'flutter', label: 'game.label.toy.prayerflags', float: 'game.float.toy.prayerflags' },
		paperbutterflies: {
			motion: 'flutter',
			label: 'game.label.toy.paperbutterflies',
			float: 'game.float.toy.paperbutterflies',
		},
		dragonflies: { motion: 'flutter', label: 'game.label.toy.dragonflies', float: 'game.float.toy.dragonflies' },
		birdflock: { motion: 'flutter', label: 'game.label.toy.birdflock', float: 'game.float.toy.birdflock' },
		mousedoor: { motion: 'knock', label: 'game.label.toy.mousedoor', float: 'game.float.toy.mousedoor' },
		frogplaques: { motion: 'knock', label: 'game.label.toy.frogplaques', float: 'game.float.toy.frogplaques' },
		pebblefountain: {
			motion: 'ripple',
			label: 'game.label.toy.pebblefountain',
			float: 'game.float.toy.pebblefountain',
		},
		aquarium: { motion: 'ripple', label: 'game.label.toy.aquarium', float: 'game.float.toy.aquarium' },
		sandgarden: { motion: 'settle', label: 'game.label.toy.sandgarden', float: 'game.float.toy.sandgarden' },
		modelboat: { motion: 'sway', label: 'game.label.toy.modelboat', float: 'game.float.toy.modelboat' },
		gnome: { motion: 'knock', label: 'game.label.toy.gnome', float: 'game.float.toy.gnome' },
		buddhastatue: { motion: 'knock', label: 'game.label.toy.buddhastatue', float: 'game.float.toy.buddhastatue' },
		luckytoad: { motion: 'knock', label: 'game.label.toy.luckytoad', float: 'game.float.toy.luckytoad' },
	};

	/**
	 * How far the top of each surface sits above its tile's center — where a small
	 * thing standing on it is drawn. Same idea as SEATS, and the same reason it
	 * lives with the art rather than in the data: `surface: true` is the RULE (the
	 * server enforces it), and this is only the look.
	 */
	private static readonly SURFACE_LIFT: Record<string, number> = {
		table: 13,
		logtable: 12,
		dresser: 15,
		bookshelf: 19,
		mushroomshelf: 8,
		driftwoodshelf: 9,
	};

	/** The surface this placement is standing ON, if it is standing on one. */
	private surfaceUnder(p: { id: string; objectId: string; x: number; y: number }): Placement | undefined {
		if (!this.objectDef(p.objectId)?.small) return undefined;
		return this.placementsAt(p.x, p.y).find((o) => o.id !== p.id && this.objectDef(o.objectId)?.surface);
	}

	/** The caretaker's sprite in one pose or the other, from the saved look. */
	private playerTexture(pose: 'stand' | 'sit' | 'lie') {
		return makePlayerTexture(this, bridge.shared.state?.player.appearance, pose);
	}

	/**
	 * Take a seat. Interacting again gets you up, and so does any step in any
	 * direction (handleMovement) — sitting is a pause, never a mode you can be
	 * stuck in, so it needs no way out of its own.
	 */
	private sitOn(shape: string, bx: number, by: number) {
		if (this.sleeping) return;
		if (this.sitting) return this.standUp();
		const seat = WorldScene.SEATS[shape];
		if (!seat) return;
		const recline = WorldScene.RECLINERS.has(shape);
		this.sitting = { x: bx, y: by, recline };
		this.stillSince = this.time.now;
		this.armStillness();
		this.setWalkAudio(false);
		this.player.setTexture(this.playerTexture(recline ? 'lie' : 'sit'));
		this.player.setPosition(bx, by + seat.dy);
		// Sitting sets the walk waddle back to level. Lying tips the whole caretaker
		// over into the sling — the same move sleeping in a bed makes (sleepAt), a
		// few degrees short of flat so they still read as facing the sky rather than
		// as a sprite that fell over.
		this.player.setAngle(recline ? -72 : 0);
		this.player.setDepth(by + 6); // in front of the seat's back, on top of its seat
		this.floatText(bx, by - 26, recline ? t('game.float.lieIn') : t('game.float.sit'), '#f3ead2');
	}

	/** Back on your feet, standing just in front of the seat. */
	private standUp() {
		const seat = this.sitting;
		if (!seat) return;
		this.sitting = null;
		this.endStillness();
		this.player.setTexture(this.playerTexture('stand'));
		this.player.setAngle(0); // upright again, whichever way they were lying
		this.player.setPosition(seat.x, seat.y + 16);
		this.player.setDepth(this.player.y + 16);
	}

	// --------------------------------------------------------------- stillness

	/**
	 * The three Warmth abilities, read off the save and the shipped track table.
	 *
	 * Derived rather than stored, exactly as the server derives it (see
	 * homeAbilitiesOf) — the client is not trusted with any of this, it just has
	 * to draw the same picture the rules describe. Cheap enough to call per sit
	 * and per idle-stop; never per frame.
	 */
	private hearth(): HearthAbilities {
		// The house's abilities and the Tolling dog's, which needs no house.
		return hearthAbilitiesOf(bridge.shared.state?.player, bridge.shared.data?.homeTracks);
	}

	/**
	 * The spot the gathering forms around: the seat you took, or — with Ember
	 * Watch — wherever you have been standing still long enough to count.
	 *
	 * One anchor for both, so "who comes over, how long they take, how close they
	 * settle" is one set of rules with one input, rather than a second copy of
	 * the stillness block written for standing up.
	 */
	private stillAnchor(): { x: number; y: number } | null {
		return this.sitting || this.standingStill;
	}

	/**
	 * Work out, for the seat just taken, how long each animal in the area takes
	 * to set off — from where it was standing at that moment, nearest first (see
	 * worldRules' stillness block). Re-run whenever the animal layer is rebuilt
	 * mid-sit, because those are fresh sprites with no plans on them, and their
	 * distances are measured from wherever the new cast happens to be.
	 */
	private armStillness() {
		const seat = this.stillAnchor();
		if (!seat || !(this.animals as any)?.scene) return;
		const hearth = this.hearth();
		const st = bridge.shared.state;
		const health = st?.biomeStates.find((b) => b.biomeId === this.area)?.health ?? 0;
		const comfortOf = new Map((st?.discoveries || []).map((disc) => [disc.animalId, disc.comfort ?? 50]));
		for (const child of this.animals.getChildren()) {
			const img = child as Phaser.GameObjects.Image;
			const animal = img.getData('animal');
			if (!animal) continue; // shadows and glints ride in this layer too
			const distance = Phaser.Math.Distance.Between(img.x, img.y, seat.x, seat.y);
			// Five animals all settling on one circle would read as a ring of
			// furniture. Each keeps its own distance — hashed off the species id, so
			// it is the same distance every time rather than re-rolled on a rebuild.
			// Deliberately a narrow band: a cluster around the bench, not a spiral.
			const spread = 0.9 + ((hashStr(animal.id) % 100) / 100) * 0.3;
			img.setData('still', {
				waitMs: approachWaitMs(distance, { comfort: comfortOf.get(animal.id), health, hearth }),
				radius: Math.round(approachRadius(animal.kind, hearth) * spread),
			});
			img.setData('stillGoal', null);
		}
	}

	/**
	 * Ember Watch (Warmth 7): standing in one place, once you have done it for
	 * long enough, is a seat you did not have to bring with you.
	 *
	 * Called from handleMovement on every frame the caretaker is not asking to go
	 * anywhere, so it is written to do almost nothing on almost all of them: the
	 * clock is two numbers, and whether the ability is even on is asked ONCE, at
	 * the moment they stop, rather than sixty times a second while they stand
	 * there. A house without the ability therefore costs one comparison a frame.
	 */
	private noteStandingStill() {
		if (this.sitting || this.sleeping || this.standingStill) return;
		const now = this.time.now;
		if (this.idleSince == null) {
			this.idleSince = now;
			this.idleWatch = this.hearth().emberWatch === true;
			return;
		}
		if (!this.idleWatch || now - this.idleSince < EMBER_WATCH_STILL_MS) return;
		// Stopped long enough to count. From here the rules are the bench's, to
		// the letter — same anchor, same waits, same crowd, same silence.
		this.standingStill = { x: this.player.x, y: this.player.y };
		this.stillSince = now;
		this.armStillness();
	}

	/**
	 * Back on your feet. Whoever came over carries on from wherever they now
	 * are, rather than snapping back to the spot they were standing on when you
	 * sat down — which is why wander() keeps its home in a mutable record.
	 */
	private endStillness() {
		this.stillSince = null;
		this.standingStill = null;
		this.idleSince = null;
		for (const img of this.approaching) {
			if (!img.active) continue; // cleared by a rebuild; its data manager is gone
			// Anyone who dozed off beside the hammock wakes up as you get out of it,
			// here rather than on their next hop: a nap that carried on for three
			// seconds after you stood up would read as a stuck animation.
			this.wakeAnimal(img);
			const home = img.getData('home') as { x: number; y: number } | undefined;
			if (home) {
				home.x = img.x;
				home.y = img.y;
			}
			img.setData('stillGoal', null);
		}
		this.approaching.clear();
	}

	/**
	 * Where this animal is heading while the caretaker sits still — or null if it
	 * has not made up its mind yet, or the crowd is already full. Nothing is
	 * ranked: the wait is shortest for whoever was nearest when you sat down, so
	 * the crowd fills itself in the order you would expect to see.
	 */
	private stillGoalFor(
		img: Phaser.GameObjects.Image,
		rng: () => number,
		swim: { aquatic: boolean; ocean: boolean },
	): { x: number; y: number } | null {
		const seat = this.stillAnchor();
		if (!seat || this.stillSince == null) return null;
		const still = img.getData('still') as { waitMs: number; radius: number } | undefined;
		if (!still) return null;
		if (this.time.now - this.stillSince < still.waitMs) return null;
		// Where it would go, worked out BEFORE it claims a place in the crowd: a
		// fish with no water near the bench was taking a slot and then not coming.
		let goal: { x: number; y: number } | null | undefined;
		if (swim.aquatic || swim.ocean) {
			// Swimmers come as near as the water lets them and no nearer, which is
			// what makes a bench by the pond a different bench from one on the ridge.
			const w = swim.ocean
				? this.oceanTarget(rng, seat.x, seat.y, still.radius * 3)
				: this.fishTarget(seat.x, seat.y, still.radius * 3, rng);
			goal = w && Phaser.Math.Distance.Between(w.x, w.y, seat.x, seat.y) <= APPROACH_WATER_REACH ? w : null;
		} else {
			goal = img.getData('stillGoal') as { x: number; y: number } | null | undefined;
			// Re-rolled on arrival rather than dropped: an animal that got here
			// shuffles around the same ring instead of leaving the moment it lands.
			if (!goal || hasArrived(img.x, img.y, seat.x, seat.y, still.radius))
				goal = approachPoint(seat.x, seat.y, img.x, img.y, still.radius, rng);
		}
		if (!goal) return null;
		if (!this.approaching.has(img)) {
			for (const other of this.approaching) if (!other.active) this.approaching.delete(other);
			if (this.approaching.size >= approachMaxFor(this.hearth())) return null;
			this.approaching.add(img);
		}
		if (!swim.aquatic && !swim.ocean) img.setData('stillGoal', goal);
		return goal;
	}

	/**
	 * Each leg lands here: has it got near enough to read as company yet?
	 *
	 * Arriving says nothing and writes nothing down. A line of text over the
	 * animal's head was tried and cut — it narrated a thing you were already
	 * looking at, and turned a quiet moment into a notification.
	 */
	private stillArrived(img: Phaser.GameObjects.Image): boolean {
		const seat = this.stillAnchor();
		const still = img.getData('still') as { radius: number } | undefined;
		if (!seat || !still) return false;
		return hasArrived(img.x, img.y, seat.x, seat.y, still.radius);
	}

	/**
	 * Is this animal asleep beside the hammock right now — and if it has just
	 * dropped off, or just been disturbed, make it so.
	 *
	 * Only lying down does this. Sitting on a bench draws a gathering that stays
	 * awake and mills about, which is the right picture for a bench; a hammock in
	 * the afternoon is a different one, and the animals that come over settle all
	 * the way down with you. It is the payoff for the piece of furniture being
	 * what it is, in the same spirit as the gathering itself: nothing recorded,
	 * nothing unlocked, just what happens if you lie there.
	 *
	 * Called at the top of every wander leg, so a dozing animal simply never takes
	 * one — that is what keeps it beside you rather than drifting off mid-nap.
	 */
	private dozingNow(img: Phaser.GameObjects.Image): boolean {
		const settled = !!this.sitting?.recline && this.approaching.has(img) && this.stillArrived(img);
		if (!settled) {
			if (img.getData('doze')) this.wakeAnimal(img);
			return false;
		}
		if (!img.getData('doze')) this.startDozing(img);
		return true;
	}

	/** Curl up: slow breathing, and the odd `z`. Both are held on the sprite so
	 *  waking can undo exactly what this did. */
	private startDozing(img: Phaser.GameObjects.Image) {
		const baseY = img.scaleY;
		img.setData('doze', { baseY });
		if (getPrefs().reduceMotion) return; // still asleep — just not breathing at you
		const breath = this.tweens.add({
			targets: img,
			scaleY: { from: baseY, to: baseY * 1.06 },
			duration: 1500,
			yoyo: true,
			repeat: -1,
			ease: 'Sine.easeInOut',
		});
		// Sparse on purpose. One `z` every few seconds from a few animals is a
		// clearing full of sleeping creatures; one a second from each is a cartoon.
		const zzz = this.time.addEvent({
			delay: 2600 + Math.random() * 2400,
			loop: true,
			callback: () => {
				// The animal layer is rebuilt out from under these (refreshDynamic), and
				// a looping timer holding a destroyed sprite would tick for the rest of
				// the session. It retires itself the first time it finds one gone.
				if (!img.active) return zzz.remove();
				if (!img.getData('doze')) return;
				const z = this.add
					.text(img.x + 6, img.y - 10, 'z', {
						fontFamily: 'Quicksand, sans-serif',
						fontSize: '11px',
						color: '#dfe9ff',
						fontStyle: 'bold',
						resolution: 4, // stays crisp under camera zoom
					})
					.setOrigin(0.5)
					.setDepth(img.depth + 1);
				this.tweens.add({
					targets: z,
					y: z.y - 16,
					x: z.x + 8,
					alpha: 0,
					duration: 1500,
					ease: 'Sine.easeOut',
					onComplete: () => z.destroy(),
				});
			},
		});
		img.setData('doze', { baseY, breath, zzz });
	}

	/** Undo startDozing, whatever of it actually ran. Safe on an animal that was
	 *  never asleep, and on one whose sprite is on its way out. */
	private wakeAnimal(img: Phaser.GameObjects.Image) {
		const doze = img.getData('doze') as
			{ baseY: number; breath?: Phaser.Tweens.Tween; zzz?: Phaser.Time.TimerEvent } | undefined;
		if (!doze) return;
		img.setData('doze', null);
		doze.breath?.remove();
		doze.zzz?.remove();
		if (img.active) img.setScale(img.scaleX, doze.baseY);
	}

	/** Climb into the bed/bag, dim the room, snooze ~3s, then refresh the preserve. */
	private sleepAt(bx: number, by: number) {
		if (this.sleeping) return;
		this.sleeping = true;
		this.walk.cancel();
		// lie the caretaker down on the bed
		this.player.setPosition(bx, by - 4);
		this.player.setDepth(by + 30);
		this.player.setAngle(-78);
		bridge.emit('toast', { text: t('game.toast.goodnight'), kind: 'info' });
		// The dog with you curls up beside the bed and sleeps as long as you do.
		this.dogWalker?.bedtime(bx, by, 3600); // a moment longer than you, so it gets up after you do
		// a soft dim over the whole view (oversized + screen-fixed so zoom never matters)
		const dim = this.add
			.rectangle(-2000, -2000, 6000, 6000, 0x0a1026, 0)
			.setOrigin(0, 0)
			.setScrollFactor(0)
			.setDepth(9000);
		this.tweens.add({
			targets: dim,
			alpha: 0.6,
			duration: 600,
			ease: 'Sine.easeIn',
		});
		// drifting "z"s above the sleeper
		const zzz = this.time.addEvent({
			delay: 620,
			loop: true,
			callback: () => {
				if (!this.alive) return;
				const z = this.add
					.text(this.player.x + 12, this.player.y - 14, 'z', {
						fontFamily: 'Quicksand, sans-serif',
						fontSize: '16px',
						color: '#dfe9ff',
						fontStyle: 'bold',
						resolution: 4, // stays crisp under camera zoom
					})
					.setOrigin(0.5)
					.setDepth(9500);
				this.tweens.add({
					targets: z,
					y: z.y - 30,
					x: z.x + 14,
					alpha: 0,
					duration: 1300,
					ease: 'Sine.easeOut',
					onComplete: () => z.destroy(),
				});
			},
		});
		this.time.delayedCall(3000, () => {
			zzz.remove();
			if (!this.alive) return;
			bridge.emit('rest'); // server-side: refresh all gathering spots
			this.player.setAngle(0);
			this.player.setDepth(this.player.y + 16);
			this.tweens.add({
				targets: dim,
				alpha: 0,
				duration: 700,
				ease: 'Sine.easeOut',
				onComplete: () => dim.destroy(),
			});
			this.time.delayedCall(700, () => {
				this.sleeping = false;
			});
		});
	}

	/** One slot of the float-text ring, built on first use. */
	/**
	 * A pooled one-shot sprite for gather effects.
	 *
	 * Every pickup used to build a tool image plus up to three item images with
	 * this.add.image() and destroy them ~600ms later. Each one is an allocation, a
	 * display-list insert, and then a removal — so gathering fast enough to overlap
	 * several pickups churned GameObjects continuously, which is what made a rapid
	 * burst stutter. Same ring the float labels use.
	 *
	 * A recycled slot still carries whatever the last effect left on it, and the
	 * two callers between them set texture, position, depth, scale, angle and
	 * alpha — so everything except depth (which both call sites always set) is
	 * reset here. Miss one and an item sprite inherits the tool's -30° tilt.
	 */
	private fxSprite(x: number, y: number, key: string): Phaser.GameObjects.Image {
		const slot = this.fxNext;
		this.fxNext = (this.fxNext + 1) % WorldScene.FX_POOL;
		let img = this.fxSprites[slot];
		// destroy() nulls `.scene`, so a sprite left behind by the scene this instance
		// used to be (scene.restart() reuses the instance) is rebuilt, never reused.
		if (!img || !img.scene) {
			img = this.add.image(0, 0, key);
			this.fxSprites[slot] = img;
		}
		// Wrapping the ring mid-flight cuts the oldest effect short rather than
		// leaving two tweens fighting over one sprite.
		this.tweens.killTweensOf(img);
		// A pickup drives its item through a separate progress tween (see
		// playPickup), which killTweensOf can't see; stop that one too.
		(img.getData('fxTween') as Phaser.Tweens.Tween | null)?.remove();
		img.setData('fxTween', null);
		return img.setTexture(key).setPosition(x, y).setScale(INV_TEX_SCALE).setAngle(0).setAlpha(1).setVisible(true);
	}

	/**
	 * A pooled dirt/water speck for the terraform effect.
	 *
	 * Digging threw six fresh Arcs per click and destroyed them a third of a second
	 * later, so holding the shovel down churned GameObjects exactly the way rapid
	 * gathering did before fxSprite().
	 *
	 * The color is per-action (brown for digging, blue for watering) so it has to
	 * be re-applied on every acquire, and the tween drives the object's alpha to 0
	 * while the FILL alpha stays 0.9 — both need resetting or a recycled speck
	 * comes back invisible.
	 */
	private fxSpeck(x: number, y: number, color: number): Phaser.GameObjects.Arc {
		const slot = this.speckNext;
		this.speckNext = (this.speckNext + 1) % WorldScene.SPECK_POOL;
		let arc = this.fxSpecks[slot];
		// destroy() nulls `.scene`, so anything left behind by the scene this instance
		// used to be (scene.restart() reuses the instance) is rebuilt, never reused.
		if (!arc || !arc.scene) {
			arc = this.add.circle(0, 0, 2.4, color, 0.9);
			this.fxSpecks[slot] = arc;
		}
		this.tweens.killTweensOf(arc);
		return arc.setPosition(x, y).setFillStyle(color, 0.9).setAlpha(1).setVisible(true);
	}

	private floatLabel(slot: number): Phaser.GameObjects.Text {
		const existing = this.floatLabels[slot];
		// destroy() nulls `.scene`, so a label left behind by the scene this instance
		// used to be (scene.restart() reuses the instance) is rebuilt, never reused.
		if (existing && existing.scene) return existing;
		const label = this.add
			.text(0, 0, '', {
				fontFamily: 'Quicksand, sans-serif',
				fontSize: '13px',
				color: '#ffffff',
				fontStyle: 'bold',
				stroke: '#2b3321',
				strokeThickness: 3,
			})
			.setOrigin(0.5)
			.setDepth(7000)
			.setVisible(false);
		this.floatLabels[slot] = label;
		return label;
	}

	/**
	 * A little label that rises and fades — "+2 fiber", "tap tap", a sleeper's z.
	 *
	 * POOLED, because Text is far and away the most expensive thing Phaser can
	 * make: every one allocates its own canvas and 2D context, lays the string out,
	 * and uploads a fresh texture to the GPU. This fires on every pickup, every
	 * terraform, once every ~800ms for the length of a build and every 620ms while
	 * asleep — so create-then-destroy-1.1s-later meant a canvas and a texture upload
	 * several times a second during perfectly ordinary play, with the garbage to
	 * match.
	 *
	 * A ring of FLOAT_POOL labels is comfortably more than can ever be in flight at
	 * once (each lives 1.1s and nothing emits them faster than a couple a second),
	 * so by the time the ring comes back around a slot is long since parked. If
	 * something ever did outpace it, killing the old tween first means the oldest
	 * label is simply cut short rather than left with two tweens fighting over it.
	 */
	private floatText(x: number, y: number, text: string, color: string) {
		const slot = this.floatNext;
		this.floatNext = (this.floatNext + 1) % WorldScene.FLOAT_POOL;
		const label = this.floatLabel(slot);
		this.tweens.killTweensOf(label);
		label.setText(text).setColor(color).setPosition(x, y).setAlpha(1).setVisible(true);
		this.tweens.add({
			targets: label,
			y: y - 26,
			alpha: 0,
			duration: 1100,
			ease: 'Sine.easeOut',
			// Parked, not destroyed — it belongs to whoever asks next.
			onComplete: () => label.setVisible(false),
		});
	}

	/**
	 * Placements, diffed like terrain and nodes.
	 *
	 * This is the one that players felt most: every gather, dig, place and weather
	 * tick destroyed and rebuilt every item in the biome — sprite, shadow, hit
	 * area, pointer handler, and for harvest-ready plants an infinite tween — to
	 * end up drawing the same thing. The more you had built, the more each action
	 * cost, which is why it degraded over a session on hardware that should never
	 * have struggled.
	 */
	private drawPlacements() {
		const s = bridge.shared.state;
		if (!s) return;
		const want = new Map<string, any>();
		for (const p of s.placements) {
			if (p.area !== this.area) continue;
			if (!this.objectDef(p.objectId)) continue;
			want.set(p.id, p);
		}
		// Gone, or changed in a way its sprites baked in: drop the old build.
		for (const [id, entry] of [...this.placementSprites]) {
			const p = want.get(id);
			if (p && this.placementKey(p) === entry.key) continue;
			this.destroyPlacement(entry);
			this.placementSprites.delete(id);
		}
		for (const p of want.values()) {
			let entry = this.placementSprites.get(p.id);
			if (entry) {
				// Survived: only the clock-driven part needs touching.
				entry.applyScale();
			} else {
				entry = this.buildPlacement(p);
				this.placementSprites.set(p.id, entry);
			}
			// refreshDynamic emptied this.interactables, so survivors re-announce.
			for (const it of entry.its) this.interactables.push(it);
			if (entry.growth) this.noteGrowth(entry.growth.at, entry.growth.matures);
		}
	}

	/**
	 * Everything about a placement that its sprites bake in.
	 *
	 * Deliberately conservative: plantedAt and lastHarvestAt are in here even
	 * though they only reach the sprite indirectly, because the click handler
	 * closes over them — a stale closure would report the wrong harvest time to
	 * the placement menu. Anything not listed here must be re-derivable by
	 * applyScale(), or it does not belong outside the key.
	 */
	private placementKey(p: any): string {
		const def = this.objectDef(p.objectId);
		const growMs = (def?.growSeconds || 0) * 1000;
		const age = p.plantedAt ? serverNow() - p.plantedAt : Infinity;
		const growing = growMs > 0 && age < growMs;
		let ready = 0;
		if (def?.yield && (p.plantedAt || !def.plantable) && !growing) {
			const at = harvestReadyAt(
				def,
				{
					plantedAt: p.plantedAt,
					placedAt: p.placedAt,
					lastHarvestAt: p.lastHarvestAt,
				},
				regrowScaleFor(bridge.shared.state?.player, def),
			);
			// The sky is in the key, not in harvestReadyAt: a rain basin's glint has to
			// come and go with the weather, and this key is what triggers the repaint.
			ready = at != null && serverNow() >= at && harvestWeatherOk(def, this.currentWeatherType()) ? 1 : 0;
		}
		return [
			p.objectId,
			p.x,
			p.y,
			p.rotation || 0,
			p.color || '',
			p.plantedAt || 0,
			p.lastHarvestAt || 0,
			growing ? 1 : 0,
			ready,
			this.pathConn(p), // 0 for anything that isn't a path
			this.runConn(p), // …and for anything that isn't a run of lights
			this.surfaceUnder(p)?.objectId || '', // what it is standing on, if anything
			// Lights only: the halo is OWNED by the placement (attachLightGlow), so
			// striking a match has to rebuild the one piece rather than wait for
			// something else to repaint the area. Everything that isn't a light
			// reports the same value forever and never rebuilds for this.
			isLit(p) ? 1 : 0,
		].join('|');
	}

	private destroyPlacement(entry: PlacementEntry) {
		for (const o of entry.objs) {
			this.tweens.killTweensOf(o);
			o.destroy();
		}
	}

	/**
	 * Build one placement's sprites and interactables.
	 *
	 * The steps below are split out because each answers a different question —
	 * how does it look, is it ready to harvest, what happens when you click it —
	 * but they all decorate ONE half-built placement, so they share it explicitly
	 * as a PlacementBuild rather than through the scene. `own` is the thread that
	 * ties everything they create back to this placement's teardown.
	 */
	private buildPlacement(p: any): PlacementEntry {
		const def = this.objectDef(p.objectId)!;
		// A path is the ground rather than a thing standing on it, and the three
		// places below treat it that way: no cast shadow, an edge-aware tile so a
		// run of them is one surface, and none of the per-item flip/lean/size/shade
		// that makes a hedgerow look natural and made a walkway look like spilled
		// pills. See sprites/objects/paths.ts.
		const flat = PATH_SHAPES.has(def.shape || '');
		// A run of lights is one line the player drew, so like a path it gets
		// edge-aware art — and must skip the per-item flip/lean/size jitter below,
		// which would leave every cord meeting its neighbour at a different height.
		const run = RUN_SHAPES.has(def.shape || '');
		// Hung on a wall rather than standing on the floor. Three things follow from
		// that and nothing else does: no cast shadow (it isn't on the ground), no
		// per-item flip/lean/size jitter (a crooked picture reads as a bug, not as
		// character), and a small nudge off the wall face toward the room so it sits
		// ON the wall rather than half-buried in the dark ring behind it.
		const wall = def.mount === 'wall' && this.isIndoors;
		const objs: Phaser.GameObjects.GameObject[] = [];
		const its: Interactable[] = [];
		let growth: { at: number; matures: boolean } | undefined;
		let applyScale: () => void = () => undefined;
		/** Adopt an object into the placement layer AND the entry's teardown list. */
		const own = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
			this.placementLayer.add(o);
			objs.push(o);
			return o;
		};
		const room = wall ? this.roomSpec() : null;
		// Nudge toward the room it faces: a side wall inward, a back wall down a
		// little. Worked out from where the floor actually is rather than from the
		// bounding box, so a piece on the nook's own wall leans the right way.
		const wallDX = room ? (isFloorTile(room, p.x + 1, p.y) ? 5 : isFloorTile(room, p.x - 1, p.y) ? -5 : 0) : 0;
		const wallDY = room && isFloorTile(room, p.x, p.y + 1) ? 3 : 0;
		// standing on a table rather than on the floor: lifted onto the top, and
		// sorted in front of the thing carrying it rather than by its own row
		const carriedBy = this.surfaceUnder(p);
		const lift = carriedBy ? (WorldScene.SURFACE_LIFT[this.objectDef(carriedBy.objectId)?.shape || ''] ?? 12) : 0;
		const x = p.x * TILE + 16 + wallDX;
		const y = p.y * TILE + 16 + wallDY - lift;
		const tall = TALL_SHAPES.has(def.shape || '');
		// freshly planted things start as a sprout and grow in
		const growMs = (def.growSeconds || 0) * 1000;
		const age = p.plantedAt ? serverNow() - p.plantedAt : Infinity;
		const stillGrowing = growMs > 0 && age < growMs;
		// A seedling casts nothing. Two leaves of sprout sitting on a grown plant's
		// shadow read as the plant already being there — and as the sprout scales up
		// under a shadow that doesn't, as something hovering. The shadow arrives with
		// the plant, on the rebuild that swaps the sprout for the real sprite.
		//
		// Size and offset are left to applyScale() below, which is the one place that
		// knows how big this item is drawing right now (growth, maturity, jitter).
		const shadow = flat || wall || stillGrowing ? null : own(this.img(x, y, 'shadow').setDepth(3));
		// fall back to the generic kit sprite if this object's shape texture is
		// missing (e.g. data with a newer shape than the loaded client), so a
		// placed item never renders as a blank/black missing-texture square
		const shapeKey = flat
			? ensurePathTile(this, def.shape!, this.pathConn(p))
			: run
				? ensureRunTile(this, def.shape!, this.runConn(p))
				: `obj-${def.shape || 'kit'}`;
		let objKey = this.textures.exists(shapeKey) ? shapeKey : 'obj-kit';
		// A light that has been put out is drawn as a DIFFERENT SPRITE, not as the
		// lit one dimmed: the hearth has dark logs and ash where the flame was, the
		// lighthouse throws no beam, the lantern's pane is grey glass. Every
		// lightable shape draws an `-out` texture of itself alongside its lit one
		// (sprites/canvas.ts: lightable), for the same reason `-picked` exists — the
		// state of a thing should be legible in the thing, from across the room,
		// rather than only in the halo, which is invisible for two thirds of a day
		// anyway and never shows indoors.
		if (def.light && !isLit(p) && this.textures.exists(`${objKey}${OUT}`)) objKey = `${objKey}${OUT}`;
		// A plant that has been picked stands stripped until its yield is back:
		// bare stems, empty seed heads, an emptied bowl. Every harvestable shape
		// draws a `-picked` texture of itself (sprites/canvas.ts: pickable), so
		// harvesting is something you can SEE in the world afterwards rather than
		// only in the glint that stopped.
		const regrow = this.regrowState(p, def, stillGrowing);
		const pickedKey = `${objKey}${PICKED}`;
		const stripped = !!regrow && this.textures.exists(pickedKey);
		// Paths sit at a fixed low depth, just above terrain: they are underfoot, so
		// they must never sort in front of the caretaker walking along them the way
		// a y-sorted object does.
		const img = own(
			this.img(x, y, stillGrowing ? 'seedling' : stripped ? pickedKey : objKey).setDepth(
				flat ? 1.7 : carriedBy ? p.y * TILE + 16 + 4 : y,
			),
		);
		// A hung item is part of the wall: it draws over the wall ring and its trim
		// (depths 0.1–0.14) but stays behind anyone standing in front of it, which
		// the y-sort already gives us — the caretaker's own row is always the higher
		// number. The one thing y-sorting can't do is keep a picture off the floor,
		// so wall items never take part in the jitter below.
		// Recorded on the entry, not scheduled: armGrowthTimer() sets one timer for
		// the soonest across the whole field, and a surviving entry replays this
		// without being rebuilt.
		if (stillGrowing) growth = { at: p.plantedAt + growMs + 300, matures: true };
		const build: PlacementBuild = { p, def, x, y, tall, img, its, own };
		growth = this.attachHarvestGlint(build, stillGrowing) ?? growth;
		// Camp fixtures stay crisp and identical; everything the player crafts
		// and places gets a little deterministic character seeded from its
		// placement id, so no two crafted items look exactly alike.
		const isFixture =
			def.isChest ||
			!!def.stationMade ||
			!!def.onePerArea ||
			['workbench', 'field-journal-stand', 'bed', 'home-bed', 'home-sleeping-bag'].includes(p.objectId);
		// Living habitat keeps growing for real hours after placement
		// (matureHours): young plants render smaller and ease up to full size
		// as they mature — so the preserve visibly grows between sessions.
		const matMs = (def.matureHours || 0) * 3_600_000;
		// player-chosen quarter-turn (see PlaceObject/MoveObject), radians
		const rot = Phaser.Math.DegToRad((p as any).rotation || 0);
		// Flip, lean and shade are drawn from a generator seeded by the placement
		// id, so they are decided ONCE, here. The draw ORDER matters — it is what
		// makes a given item look the same every session — so it is unchanged.
		let sizeJitter = 1;
		let tint = 0xffffff;
		if (flat || run || isFixture || wall || carriedBy) {
			if (rot) img.setRotation(rot);
		} else {
			const vr = mulberry32(hashStr(p.id));
			img.setFlipX(vr() < 0.5);
			img.setRotation(rot + (vr() - 0.5) * 0.12); // chosen turn + a natural ±~3.5° lean
			sizeJitter = 0.9 + vr() * 0.2; // 0.9–1.1 size
			const shade = 0.82 + vr() * 0.18; // 0.82–1.0 brightness
			const v = Math.round(255 * shade);
			tint = (v << 16) | (v << 8) | v;
		}
		// paint-tool recolor: a per-item color override wins over the default tint
		if (p.color) tint = Phaser.Display.Color.HexStringToColor(p.color).color;
		if (tint !== 0xffffff) img.setTint(tint);
		// The plant coming back, fading in over the stripped one it is standing on.
		// Built from the same flip/lean/tint, so the two read as one plant.
		const regrown = stripped ? this.attachRegrowth(build, objKey, tint, regrow!) : null;
		// The only thing that keeps changing once the sprite exists. Read from the
		// clock rather than the age captured at build time, so a survivor's growth
		// stays smooth across repaints instead of freezing at its build moment.
		applyScale = () => {
			const liveAge = p.plantedAt ? serverNow() - p.plantedAt : Infinity;
			const growScale = stillGrowing && growMs > 0 ? 1 + (Math.min(liveAge, growMs) / growMs) * 0.6 : 1;
			const placedAge = serverNow() - (p.placedAt || 0);
			const matureScale = matMs > 0 && !stillGrowing && p.placedAt ? 0.72 + 0.28 * Math.min(1, placedAge / matMs) : 1;
			const size = growScale * matureScale * sizeJitter;
			const scale = size * INV_TEX_SCALE;
			img.setScale(scale);
			regrown?.setScale(scale);
			// The shadow is where the sprite meets the ground, so it tracks the size the
			// sprite is actually drawing at — and the offset scales with it, because the
			// sprite grows about its center: a young plant left on a full-size offset
			// stands a shadow's width below itself.
			shadow?.setPosition(x, y + (tall ? 22 : 10) * size);
			shadow?.setScale((tall ? 1.0 : 1.2) * size * INV_TEX_SCALE, 0.9 * size * INV_TEX_SCALE);
		};
		applyScale();
		this.attachPlacementGlow(build);
		const defName = content('habitatObject', p.objectId, 'name', def.name);
		this.attachPlacementClick(build, isFixture, defName);
		this.attachFixtureActions(build, defName);
		return { key: this.placementKey(p), objs, its, applyScale, growth };
	}

	/**
	 * A plant standing stripped while its yield grows back: when it was picked and
	 * when it will be standing full again — or null while it is standing WITH its
	 * yield on it, which covers both a plant nobody has picked yet and one whose
	 * regrow timer has already run out.
	 *
	 * A clock, and only a clock. The weather gate on a rain basin decides whether
	 * you may take the water, not whether the bowl looks full — folding the sky in
	 * here would empty a full basin on screen the moment a shower passed.
	 */
	private regrowState(p: any, def: HabitatObjectDef, stillGrowing: boolean): { from: number; readyAt: number } | null {
		if (!def.yield || stillGrowing || !p.lastHarvestAt) return null;
		const readyAt = harvestReadyAt(
			def,
			{
				plantedAt: p.plantedAt,
				placedAt: p.placedAt,
				lastHarvestAt: p.lastHarvestAt,
			},
			regrowScaleFor(bridge.shared.state?.player, def),
		);
		if (readyAt == null || readyAt <= p.lastHarvestAt || serverNow() >= readyAt) return null;
		return { from: p.lastHarvestAt, readyAt };
	}

	/**
	 * The plant coming back: its standing sprite fading in over the stripped one
	 * across what is left of the regrow window.
	 *
	 * One tween, not per-frame work — the yield fills back in in front of you if
	 * you stand and watch, and someone who walks away and comes back finds it as
	 * far along as the clock says. The stripped sprite underneath is what makes
	 * that safe: every picked draw stays inside the standing one's pixels (see
	 * pickable in sprites/canvas.ts), so the fade covers it completely rather
	 * than leaving cut stems showing through a plant that is whole again.
	 */
	private attachRegrowth(
		build: PlacementBuild,
		objKey: string,
		tint: number,
		regrow: { from: number; readyAt: number },
	): Phaser.GameObjects.Image {
		const { x, y, img, own } = build;
		const now = serverNow();
		const back = own(this.img(x, y, objKey).setDepth(img.depth));
		back.setFlipX(img.flipX).setRotation(img.rotation);
		if (tint !== 0xffffff) back.setTint(tint);
		back.setAlpha(Phaser.Math.Clamp((now - regrow.from) / (regrow.readyAt - regrow.from), 0, 1));
		this.tweens.add({
			targets: back,
			alpha: 1,
			duration: Math.max(1, regrow.readyAt - now),
			ease: 'Sine.easeIn',
		});
		return back;
	}

	/** A soft golden glint over anything ready to pick, and — when one will become
	 *  ready later — the clock reading to repaint at, so the glint appears on its
	 *  own without the player doing anything. */
	private attachHarvestGlint(build: PlacementBuild, stillGrowing: boolean): PlacementEntry['growth'] {
		const { p, def, x, y, tall, img, its, own } = build;
		// Harvest-ready plants get a soft golden glint above them; if one will
		// become ready later (regrowing after a harvest), nudge a repaint then so
		// the glint appears on its own.
		if (def.yield && (p.plantedAt || !def.plantable) && !stillGrowing) {
			const readyAt = harvestReadyAt(
				def,
				{
					plantedAt: p.plantedAt,
					placedAt: (p as any).placedAt,
					lastHarvestAt: (p as any).lastHarvestAt,
				},
				regrowScaleFor(bridge.shared.state?.player, def),
			);
			const now = serverNow();
			if (readyAt != null && now >= readyAt && harvestWeatherOk(def, this.currentWeatherType())) {
				// A single small, dim star that twinkles occasionally above the plant —
				// staggered per-plant so a field of ready plants doesn't pulse in
				// unison (the old full glow on every plant read as a wall of light).
				this.ensureMoteTexture();
				const stagger = hashStr(p.id) % 1400;
				const mote = own(
					this.img(x + (tall ? 7 : 5), y - (tall ? 22 : 10), 'harvest-mote')
						.setDepth(y + 40)
						.setTint(0xffe9a8)
						.setAlpha(0)
						.setScale(0.12),
				);
				mote.setBlendMode(Phaser.BlendModes.ADD);
				this.tweens.add({
					targets: mote,
					alpha: { from: 0, to: 0.7 },
					scale: { from: 0.08, to: 0.17 },
					angle: { from: 0, to: 40 },
					duration: 780,
					delay: stagger,
					hold: 120,
					yoyo: true,
					repeat: -1,
					repeatDelay: 900 + (hashStr(p.id + 'r') % 900),
					ease: 'Sine.easeInOut',
				});
				// Register it so E / Space (and the mobile interact button) harvest the
				// nearest ready plant, just like gathering a node. Clicking still opens
				// the placement menu (which also has a Harvest button).
				its.push({
					x,
					y,
					get label() {
						return t('game.label.harvest', {
							name: content('habitatObject', p.objectId, 'name', def.name),
						});
					},
					action: () => bridge.emit('harvest-placement', { placementId: p.id }),
				});
			} else if (readyAt != null && readyAt > serverNow()) {
				// Becoming harvestable only adds a glint — no habitat change, so no recalc.
				// Only ever a FUTURE reading: a rain basin that filled long ago and is
				// waiting on the sky has a readyAt in the past, and reporting that would
				// arm a zero-delay timer that repaints the biome again the moment it
				// fires, forever. The 5s weather poll is what repaints that one.
				return { at: readyAt + 200, matures: false };
			}
		}
		return undefined;
	}

	/** The light a placement gives off: a campfire's fire, a lantern's dull warm
	 *  pool. Both are additive halos owned by the placement. */
	private attachPlacementGlow(build: PlacementBuild) {
		const { p, def, x, y, tall, img, its, own } = build;
		this.attachLightGlow(build);
		// placed campfires glow like the base-camp fire: a warm, steady additive
		// halo (wide wash + bright core — indoors too, cozy in a tent). At night
		// the light mask also carves the dark away here. A campfire that has been
		// put out is just a ring of stones and a pile of wood: no wash, no core,
		// and firesHere() leaves it out of the night lighting and the crackle.
		if (p.objectId === 'campfire' && isLit(p)) {
			const glow = own(
				this.img(x, y, 'glow')
					.setTint(0xffb84f)
					.setDepth(y - 1)
					.setScale(1.7 * INV_TEX_SCALE),
			) as Phaser.GameObjects.Image;
			glow.setBlendMode(Phaser.BlendModes.ADD);
			const core = own(
				this.img(x, y, 'glow')
					.setTint(0xffd98a)
					.setDepth(y + 2)
					.setAlpha(0.4)
					.setScale(0.55 * INV_TEX_SCALE),
			) as Phaser.GameObjects.Image;
			core.setBlendMode(Phaser.BlendModes.ADD);
		}
	}

	/**
	 * The halo a lantern carries after dark.
	 *
	 * Dull on purpose: a lantern is not a campfire. It sits at a fifth of the
	 * fire's alpha and a third of its reach — enough that a lit path reads as lit
	 * and you can see your feet under it, not enough to turn night into evening.
	 * The alpha is 0 until updateNightLights() decides it is actually dark, so the
	 * lanterns simply look like lanterns all day.
	 */
	private attachLightGlow(build: PlacementBuild) {
		const { p, def, x, y, own } = build;
		// Two sources, on purpose. LIT_SHAPES is what the sprite layer knows about
		// (the shapes it draws with a flame in them); `light` is what the DATA says
		// is a light, which is the wider set the toggle acts on — the tide-glass
		// lantern and the sunstone bowl carry their comfort as water and curio, and
		// neither should have to be recategorised in a room to be lightable.
		if (!def.light && !LIT_SHAPES.has(def.shape || '')) return;
		if (!isLit(p)) return; // put out: no halo to fade in, nothing in the mask
		const glow = own(
			this.img(x, y - 2, 'glow')
				.setTint(0xffca6a)
				.setDepth(y - 1)
				.setAlpha(0)
				.setScale(0.75 * INV_TEX_SCALE),
		) as Phaser.GameObjects.Image;
		glow.setBlendMode(Phaser.BlendModes.ADD);
		// Indoors there is no night to come: the interior holds its own light all
		// day (see the room glow in drawHome), and updateNightLights bails before it
		// ever reaches the lantern list. So an indoor lamp carries a small steady
		// pool of its own instead, set once here — otherwise lighting the floor lamp
		// in your front room would be a keypress that changed nothing on screen.
		if (this.isIndoors) glow.setAlpha(0.16);
		else this.lampGlows.push(glow);
	}

	private attachPlacementClick(build: PlacementBuild, isFixture: boolean, defName: string) {
		const { p, def, x, y, tall, img, its, own } = build;
		img.setInteractive({ useHandCursor: true });
		// Beds render as fixtures (crisp, no random lean or tint) but do NOT claim
		// the click: sleeping is key-only, so a tap falls through to the normal
		// placement menu and you can move a bed like any other piece of furniture.
		const hasPrimaryAction = isFixture && !isSleepable(p.objectId);
		img.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
			if (bridge.shared.uiBlocking) return; // a modal is open — clicks don't reach the world
			if (this.placementObjectId || this.movingPlacementId) return;
			if (this.activeTool === 'paint' && this.isHome) return; // painting handled globally
			// shovel digs planted things back up — materials are refunded
			if (this.terraformAction() === 'dig' && def.plantable && p.plantedAt) {
				const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, x, y);
				if (dist <= 155) bridge.emit('dig-up', { placementId: p.id, name: defName });
				else if (this.clickToMoveOn(pointer))
					// Walk into reach, then dig it up, as with the shovel on bare ground.
					this.walkTo(pointer, x, y, {
						arrived: () => Phaser.Math.Distance.Between(this.player.x, this.player.y, x, y) <= 120,
						onArrive: () => {
							if (this.terraformAction() === 'dig') bridge.emit('dig-up', { placementId: p.id, name: defName });
						},
						stuckToast: t('game.toast.walkCloser'),
					});
				else bridge.emit('toast', { text: t('game.toast.walkCloser'), kind: 'info' });
				return;
			}
			if (this.terraformAction()) return;
			if (pointer.event && (pointer.event as MouseEvent).shiftKey) {
				bridge.emit('remove-placement', {
					placementId: p.id,
					objectId: p.objectId,
					name: defName,
				});
				return;
			}
			if (!hasPrimaryAction) {
				const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, x, y);
				if (dist <= 155)
					bridge.emit('placement-clicked', {
						placementId: p.id,
						objectId: p.objectId,
						name: defName,
						plantedAt: p.plantedAt,
						placedAt: (p as any).placedAt,
						lastHarvestAt: (p as any).lastHarvestAt,
						area: this.area,
						x: p.x,
						y: p.y,
						rotation: p.rotation || 0,
					});
				// Too far to open its menu. A meadow fills up with placed grass and
				// flowers, so a far click on one is a click on the ground: walk there.
				else if (this.clickToMoveOn(pointer)) this.walkTo(pointer, pointer.worldX, pointer.worldY);
				else
					bridge.emit('toast', {
						text: t('game.toast.walkCloser'),
						kind: 'info',
					});
			}
		});
	}

	/** Fixtures that DO something when you walk up to them — a tent you step into,
	 *  a chest you open, a bed you sleep in. Everything else falls through to the
	 *  ordinary placement menu. */
	private attachFixtureActions(build: PlacementBuild, defName: string) {
		const { p, def, x, y, tall, img, its, own } = build;
		if (p.objectId === 'trail-tent') {
			// your away-base: step inside to decorate it (its own little interior)
			const interior = `tent-${this.area}`;
			this.registerInteractable(
				{
					x,
					y: y + 8,
					get label() {
						return t('game.label.stepInTent');
					},
					action: () => bridge.emit('request-area', { area: interior }),
				},
				img,
				{ collect: its },
			);
		} else if (def.isChest) {
			if (!this.isIndoors) this.solidProps.add(img);
			this.registerInteractable(
				{
					x,
					y,
					get label() {
						return t('game.label.openChest', { name: defName });
					},
					action: () => bridge.emit('open-chest', { chestId: p.id }),
				},
				img,
				{ collect: its },
			);
		} else if (p.objectId === 'workbench') {
			this.registerInteractable(
				{
					x,
					y,
					get label() {
						return t('game.label.openCrafting');
					},
					action: () => bridge.emit('open-crafting'),
				},
				img,
				{ collect: its },
			);
		} else if (p.objectId === 'field-journal-stand') {
			this.registerInteractable(
				{
					x,
					y,
					get label() {
						return t('game.label.readJournal');
					},
					// A stand out in the world opens the journal AT the biome you're
					// standing in. Reopening from the menu still resumes wherever you
					// last were, but walking up to a lectern in the wetland and being
					// shown the forest page is wrong — the stand is a thing in a place.
					// tentBiome covers a stand pitched inside a trail tent, whose area
					// id is `tent-<biome>` rather than a biome id.
					action: () => bridge.emit('open-journal', { area: this.tentBiome || this.area }),
				},
				img,
				{ collect: its },
			);
		} else if (p.objectId === 'home-bookshelf') {
			// The four short books on the shelf (ui/stories.ts). KEY-ONLY, like the
			// mirror and the seats: the bookshelf is also a SURFACE that holds an
			// ornament, and a click on it has to keep meaning move / rotate / pick up
			// — a shelf you could never rearrange would be a poor trade for a menu
			// the interact key already opens.
			this.registerInteractable(
				{
					x,
					y,
					get label() {
						return t('game.label.readBooks');
					},
					action: () => bridge.emit('open-stories'),
				},
				img,
				{ keyOnly: true, collect: its },
			);
		} else if (WorldScene.MIRRORS.has(def.shape || '')) {
			// A mirror opens the appearance editor and nothing else — see MirrorPanel
			// in ui/Settings.
			//
			// KEY-ONLY, for the same reason seats and beds are: a registered click
			// action sets hasPrimaryAction, which is exactly what suppresses the
			// `placement-clicked` menu (move / rotate / pick up) further down. A
			// clickable mirror would be a mirror you could never rehang.
			this.registerInteractable(
				{
					x,
					y,
					get label() {
						return t('game.label.useMirror');
					},
					action: () => bridge.emit('open-mirror'),
				},
				img,
				{ keyOnly: true, collect: its },
			);
		} else if (p.objectId === 'home-findsboard') {
			// The pin board you hang in the house: it opens the Board of Finds, a
			// read-only look at every animal that has come back so far, assembled
			// from the discoveries already in the snapshot.
			//
			// KEY-ONLY for the same reason the mirror is — it is a thing on a wall,
			// and a click on wall decor has to keep meaning "rehang it".
			this.registerInteractable(
				{
					x,
					y,
					get label() {
						return t('game.label.readFindsBoard');
					},
					action: () => bridge.emit('open-finds'),
				},
				img,
				{ keyOnly: true, collect: its },
			);
		} else if (p.objectId === 'home-telescope') {
			// The eyepiece: cloud types while it is light, constellations once it is
			// dark (ui/Telescope.tsx picks, off the same day clock the HUD reads).
			//
			// KEY-ONLY, like the bookshelf and the mirror. A telescope is furniture
			// you stand up somewhere and then move when the view is wrong, and a
			// registered click action is exactly what would take that menu away.
			this.registerInteractable(
				{
					x,
					y,
					get label() {
						return t('game.label.useTelescope');
					},
					action: () => bridge.emit('open-telescope'),
				},
				img,
				{ keyOnly: true, collect: its },
			);
		} else if (p.objectId === 'home-tarotdeck') {
			// The deck on the table: the guide to what tarot is, and a reading you
			// lay out yourself (ui/Tarot.tsx). Nothing about it is saved.
			//
			// KEY-ONLY, like the telescope and the bookshelf. A deck is a small thing
			// you set down somewhere and then move when the light is wrong, and a
			// registered click action is exactly what would take that menu away.
			this.registerInteractable(
				{
					x,
					y,
					get label() {
						return t('game.label.readTarot');
					},
					action: () => bridge.emit('open-tarot'),
				},
				img,
				{ keyOnly: true, collect: its },
			);
		} else if (isSleepable(p.objectId)) {
			// Sleep is deliberately KEY-ONLY. Clicking a bed falls through to the
			// placement menu below (move / rotate / pick up), which is what you
			// almost always mean when you click furniture.
			this.registerInteractable(
				{
					x,
					y,
					get label() {
						return t('game.label.sleep');
					},
					action: () => this.sleepAt(x, y),
				},
				img,
				{ keyOnly: true, collect: its },
			);
		} else if (WorldScene.SEATS[def.shape || '']) {
			// Sitting is KEY-ONLY for the same reason sleeping is: a click on a piece
			// of furniture almost always means move it or pick it up, and that menu
			// is what a click should still get you.
			const recline = WorldScene.RECLINERS.has(def.shape || '');
			this.registerInteractable(
				{
					x,
					y,
					label: recline ? t('game.label.lieIn') : t('game.label.sit'),
					action: () => this.sitOn(def.shape || '', x, y),
				},
				img,
				{ keyOnly: true, collect: its },
			);
		} else if (p.objectId === 'pinwheel') {
			this.attachPinwheel(build);
		} else if (def.light && !RUN_SHAPES.has(def.shape || '')) {
			// Strike a match, or put it out.
			//
			// Runs are left out, and it is the run that is the reason: string lights
			// and the meadow's lantern row are placed tile by tile, so a six-tile swag
			// is six placements and a toggle here would be six presses to darken one
			// cord — or, if this fired for the whole run, six saves for one keypress.
			// They keep burning until that is worth doing properly.
			//
			// KEY-ONLY, like every other action on a piece of furniture: a click on a
			// lantern still means move it, turn it or pick it up.
			this.registerInteractable(
				{
					x,
					y,
					// `p` is current, not stale: `lit` is part of placementKey, so striking
					// a match rebuilds this placement — closure and all — before the next
					// frame draws the prompt. Nothing here has to go looking for the row.
					label: isLit(p) ? t('game.label.putOut', { name: defName }) : t('game.label.lightUp', { name: defName }),
					action: () => {
						this.floatText(x, y - 24, isLit(p) ? t('game.float.putOut') : t('game.float.lightUp'), '#ffca6a');
						bridge.emit('toggle-light', { placementId: p.id, lit: !isLit(p) });
					},
				},
				img,
				{ keyOnly: true, collect: its },
			);
		} else if (def.shape === 'signpost') {
			// Every waymarker on the trail reads the same: it opens the areas panel,
			// which already knows which way the trail runs and how each stretch of it
			// is coming along. One handler, four signs — and it stays one when a fifth
			// biome's marker is added, because the branch is on the SHAPE.
			this.registerInteractable(
				{
					x,
					y,
					get label() {
						return t('game.label.readWaymarker');
					},
					action: () => bridge.emit('open-biomes'),
				},
				img,
				{ keyOnly: true, collect: its },
			);
		} else if (WorldScene.TOYS[def.shape || '']) {
			this.attachToy(build, WorldScene.TOYS[def.shape || '']);
		} else if (p.objectId === 'bed') {
			this.registerInteractable(
				{
					x,
					y,
					get label() {
						return t('game.label.restMoment');
					},
					action: () =>
						bridge.emit('toast', {
							text: t('game.toast.quietBreath'),
							kind: 'info',
						}),
				},
				img,
				{ collect: its },
			);
		}
	}

	/**
	 * The pinwheel you can give a spin.
	 *
	 * Its sprite is swapped for the POST alone and the blades laid on the hub as
	 * their own image, because a texture with the pole in it cannot be turned —
	 * rotating that would swing the whole pinwheel over like a felled sign. The
	 * blades take the placement's flip, lean, size and paint colour off the sprite
	 * they are standing on rather than re-deriving them, so the two halves are one
	 * object however the per-item jitter came out.
	 *
	 * The hub is worked out THROUGH the lean rather than assumed to be straight up
	 * the middle: a pinwheel placed on a quarter-turn lies its pole over, and
	 * blades pinned to a fixed offset would float off the end of it.
	 *
	 * KEY-ONLY, like seats, beds and mirrors: a click on a piece of scenery almost
	 * always means move it or pick it up, and registering a click action here is
	 * exactly what would suppress that menu (see attachPlacementClick).
	 */
	private attachPinwheel(build: PlacementBuild) {
		const { x, y, img, its, own } = build;
		ensurePinwheelParts(this);
		img.setTexture(PINWHEEL_POST);
		// Sprites draw at INV_TEX_SCALE times the placement's own size jitter, so
		// TEX_SCALE takes us back to the logical pixels the hub offset is measured in.
		const lean = img.rotation;
		const dy = PINWHEEL_HUB_DY * img.scaleX * TEX_SCALE;
		const blades = own(
			this.img(x - dy * Math.sin(lean), y + dy * Math.cos(lean), PINWHEEL_BLADES).setDepth(img.depth + 0.05),
		);
		blades.setScale(img.scaleX, img.scaleY).setRotation(lean).setFlipX(img.flipX);
		if (img.isTinted) blades.setTint(img.tintTopLeft);
		// Where a spin winds down. Kept on the sprite because a second press arrives
		// long after this ran, with the blades wherever the last one left them.
		blades.setData('rest', lean);
		this.registerInteractable(
			{
				x,
				y,
				get label() {
					return t('game.label.spinPinwheel');
				},
				action: () => this.spinPinwheel(blades),
			},
			img,
			{ keyOnly: true, collect: its },
		);
	}

	/** How many turns one nudge is worth, and how long it takes to coast down. */
	private static readonly PINWHEEL_TURNS = 3;
	private static readonly PINWHEEL_SPIN_MS = 1500;

	/**
	 * One nudge: the blades whip round and coast to a stop.
	 *
	 * The tween drives a plain counter rather than the sprite's own `rotation`,
	 * for two reasons. It lets the spin be aimed — the wind-down is measured
	 * forward to the rest pose and then given whole turns on top, so however many
	 * times you press, and wherever the last spin had got to, it always finishes
	 * standing the way it was built instead of a few degrees off. And a counter
	 * tween is invisible to `killTweensOf(sprite)`, which is what destroyPlacement
	 * uses — hence the `active` guards, which are what keep a spin interrupted by a
	 * rebuild or a pick-up from writing to a destroyed image.
	 */
	private spinPinwheel(blades: Phaser.GameObjects.Image) {
		if (!blades.active) return;
		this.floatText(blades.x, blades.y - 20, t('game.float.spin'), '#f3ead2');
		if (getPrefs().reduceMotion) return;
		(blades.getData('spin') as Phaser.Tweens.Tween | null)?.remove();
		const rest = (blades.getData('rest') as number) || 0;
		const from = blades.rotation;
		const delta = pinwheelSpin(from, rest, WorldScene.PINWHEEL_TURNS);
		const at = { v: 0 };
		const spin = this.tweens.add({
			targets: at,
			v: 1,
			duration: WorldScene.PINWHEEL_SPIN_MS,
			ease: 'Cubic.easeOut',
			onUpdate: () => {
				if (blades.active) blades.setRotation(from + delta * at.v);
			},
			onComplete: () => {
				if (!blades.active) return;
				blades.setRotation(rest);
				blades.setData('spin', null);
			},
		});
		blades.setData('spin', spin);
	}

	/** How long each motion runs, ms. Short enough that a second press feels like
	 *  a second press rather than an interruption. */
	private static readonly TOY_MS: Record<ToyMotion, number> = {
		shake: 700,
		sway: 1600,
		flutter: 900,
		knock: 420,
		ripple: 800,
		settle: 700,
	};

	/**
	 * Wire one toy: a nudge, a line of float text, and nothing written anywhere.
	 *
	 * KEY-ONLY, like the pinwheel, the seats, the beds and the mirror — a click on
	 * a piece of scenery means move it or pick it up, and registering a click
	 * action here is exactly what would take that menu away (see
	 * attachPlacementClick).
	 */
	private attachToy(build: PlacementBuild, toy: { motion: ToyMotion; label: string; float: string }) {
		const { x, y, img, its } = build;
		this.registerInteractable(
			{
				x,
				y,
				get label() {
					return t(toy.label);
				},
				action: () => this.playToy(img, toy),
			},
			img,
			{ keyOnly: true, collect: its },
		);
	}

	/**
	 * Play one toy's motion.
	 *
	 * Rest is read off the sprite HERE rather than remembered from when it was
	 * built, because the sprite is still growing and settling between presses —
	 * applyScale() moves it as a plant matures, and a remembered pose would snap a
	 * half-grown thing to the size it was when the scene loaded.
	 *
	 * The tween drives a plain counter and the sprite follows it, exactly as
	 * spinPinwheel does, for the same two reasons: it always lands back on the
	 * rest pose however many times you press, and a counter tween is invisible to
	 * `killTweensOf(sprite)` in destroyPlacement — hence the `active` guards,
	 * which are what stop a press interrupted by a rebuild from writing to a
	 * destroyed image.
	 */
	private playToy(img: Phaser.GameObjects.Image, toy: { motion: ToyMotion; float: string }) {
		if (!img.active) return;
		this.floatText(img.x, img.y - 22, t(toy.float), '#f3ead2');
		if (getPrefs().reduceMotion) return;
		// A press mid-motion starts over from rest rather than compounding: two
		// overlapping offsets on one sprite read as a glitch, not as enthusiasm.
		const running = img.getData('toy') as Phaser.Tweens.Tween | null;
		const held = img.getData('toyRest') as ToyRest | null;
		if (running) {
			running.remove();
			if (held) this.restToy(img, held);
		}
		const rest: ToyRest = {
			x: img.x,
			y: img.y,
			rot: img.rotation,
			sx: img.scaleX,
			sy: img.scaleY,
			alpha: img.alpha,
		};
		img.setData('toyRest', rest);
		const at = { v: 0 };
		const tween = this.tweens.add({
			targets: at,
			v: 1,
			duration: WorldScene.TOY_MS[toy.motion],
			ease: 'Linear',
			onUpdate: () => {
				if (img.active) this.drawToyFrame(img, toy.motion, rest, at.v);
			},
			onComplete: () => {
				if (!img.active) return;
				this.restToy(img, rest);
				img.setData('toy', null);
				img.setData('toyRest', null);
			},
		});
		img.setData('toy', tween);
	}

	/** Put a sprite back exactly as the placement built it. */
	private restToy(img: Phaser.GameObjects.Image, rest: ToyRest) {
		img.setPosition(rest.x, rest.y);
		img.setRotation(rest.rot);
		img.setScale(rest.sx, rest.sy);
		img.setAlpha(rest.alpha);
	}

	/**
	 * One frame of a toy's motion: `k` runs 0 → 1 and everything damps toward rest
	 * as it goes, so the last frame is the rest pose whatever the motion did in
	 * between. Nothing here reads the clock — the tween owns the timing — which is
	 * what makes the whole thing reduce-motion-skippable and safe to interrupt.
	 */
	private drawToyFrame(img: Phaser.GameObjects.Image, motion: ToyMotion, rest: ToyRest, k: number) {
		const damp = 1 - k;
		switch (motion) {
			case 'shake':
				img.setPosition(rest.x + Math.sin(k * Math.PI * 10) * 5 * damp, rest.y);
				break;
			case 'sway':
				img.setRotation(rest.rot + Math.sin(k * Math.PI * 4) * 0.22 * damp);
				break;
			case 'flutter': {
				// up off its hook and a shiver on the way back down
				const lift = Math.sin(k * Math.PI) * 6;
				const beat = 1 + Math.sin(k * Math.PI * 8) * 0.05 * damp;
				img.setPosition(rest.x, rest.y - lift);
				img.setScale(rest.sx * beat, rest.sy * beat);
				img.setRotation(rest.rot + Math.sin(k * Math.PI * 6) * 0.08 * damp);
				break;
			}
			case 'knock':
				img.setPosition(rest.x, rest.y + Math.sin(k * Math.PI * 4) * 3 * damp);
				break;
			case 'ripple': {
				// squash and stretch about the same area, so it reads as water moving
				// rather than as the whole bowl growing
				const q = Math.sin(k * Math.PI * 3) * 0.06 * damp;
				img.setScale(rest.sx * (1 + q), rest.sy * (1 - q));
				break;
			}
			case 'settle':
				img.setAlpha(rest.alpha * (1 - 0.45 * Math.sin(k * Math.PI)));
				break;
		}
	}

	/**
	 * Paint the animal layer. Returns false when it could not paint at all —
	 * the save or the animal definitions had not arrived yet — so the caller
	 * knows not to record this cast as drawn. See refreshDynamic.
	 */
	private drawAnimals(): boolean {
		const s = bridge.shared.state;
		const d = bridge.shared.data;
		if (!animalsReady(d, s) || !s || !d) return false;
		const rng = mulberry32(hashStr(`${this.area}-animals-${s.discoveries.length}`));
		const here = s.discoveries.filter((disc) => disc.biomeId === this.area);
		const placementsHere = s.placements.filter((p) => p.area === this.area);

		let shown = 0;
		for (const disc of here) {
			// Bounded so a runaway discovery list can't flood the layer. Discoveries
			// arrive in the order they were earned, so anything dropped here is the
			// work you did most recently — the cap has to clear a full biome roster.
			if (shown >= ANIMAL_DRAW_CAP) break;
			const animal = d.animals.find((a) => a.id === disc.animalId);
			if (!animal) continue;
			// low comfort = rarely seen (but never gone)
			if ((disc.comfort ?? 50) < 30 && rng() < 0.6) continue;
			shown++;

			// appear near habitat they depend on when possible
			const reqIds = Object.keys(animal.requirements?.objects || {});
			const anchors = placementsHere.filter((p) => reqIds.includes(p.objectId));
			let ax: number, ay: number;
			if (anchors.length && rng() < 0.8) {
				const a = anchors[Math.floor(rng() * anchors.length)];
				ax = a.x * TILE + 16 + (rng() - 0.5) * 90;
				ay = a.y * TILE + 16 + (rng() - 0.5) * 70;
			} else {
				ax = (2 + rng() * (this.landRight - 4)) * TILE;
				ay = (this.playTop + 2 + rng() * (this.baseRows - 4)) * TILE;
			}
			// on the shore, let sea creatures drift a touch into the surf but no further
			const eastEdge = this.area === 'coastal' ? (this.landRight + 1.2) * TILE : this.worldW - TILE;
			ax = Phaser.Math.Clamp(ax, TILE, eastEdge);
			ay = Phaser.Math.Clamp(ay, (this.playTop + 1) * TILE, this.worldH - TILE);

			// Fish belong over open water only; ground-walkers (anything that isn't a
			// fish, bird, or insect) keep off open water. Birds and insects fly freely.
			const flying = animal.kind === 'bird' || animal.kind === 'insect';
			if (animal.kind === 'fish') {
				const w = this.fishTarget(ax, ay, Infinity, rng);
				if (w) {
					ax = w.x;
					ay = w.y;
				}
			} else if (!flying && this.isWaterPx(ax, ay)) {
				for (let i = 0; i < 14 && this.isWaterPx(ax, ay); i++) {
					ax = Phaser.Math.Clamp((2 + rng() * (this.landRight - 4)) * TILE, TILE, eastEdge);
					ay = Phaser.Math.Clamp(
						(this.playTop + 2 + rng() * (this.baseRows - 4)) * TILE,
						(this.playTop + 1) * TILE,
						this.worldH - TILE,
					);
				}
			}

			// marine swimmers (dolphin/whale/seal/otter/turtle) ride the open ocean
			// band, overriding the land placement above and skipping the ground shadow.
			const swimmer = this.area === 'coastal' && (animal as any).ocean === true;
			if (swimmer) {
				const o = this.oceanTarget(rng);
				ax = o.x;
				ay = o.y;
			}

			ensureAnimalTexture(this, animal.id, animal.kind);
			const { key, tint } = animalTexture(animal.id, animal.kind);
			if (animal.kind !== 'insect' && !swimmer) {
				const sh = this.img(ax, ay + 9, 'shadow')
					.setDepth(3)
					.setScale(0.75 * INV_TEX_SCALE, 0.7 * INV_TEX_SCALE)
					.setAlpha(0.8);
				this.animals.add(sh);
				const shadowTimer = this.time.addEvent({
					delay: 90,
					loop: true,
					callback: () => {
						const target = (sh as any).animal as Phaser.GameObjects.Image | undefined;
						if (target?.active && sh.active) sh.setPosition(target.x, target.y + 9);
						else if (!sh.active) shadowTimer.remove(); // stop following once the animal layer is cleared
					},
				});
				// Hand the timer to the sprite so clearLayer can cancel it immediately.
				// The self-removal above only fires on the NEXT tick, so a rapid rebuild
				// could stack a fresh timer per animal before the old ones noticed.
				sh.setData('wxTimer', shadowTimer);
				const img = this.img(ax, ay, key).setDepth(ay);
				this.animals.add(img);
				(sh as any).animal = img;
				this.decorateAnimal(img, animal, tint, rng, swimmer, !disc.timesObserved);
			} else {
				const img = this.img(ax, ay, key).setDepth(ay);
				this.animals.add(img);
				this.decorateAnimal(img, animal, tint, rng, swimmer, !disc.timesObserved);
			}
		}
		// A rebuild mid-sit (an arrival, a comfort shift, a gear toggle) hands us a
		// whole new cast; they need their plans worked out or the seat goes quiet.
		if (this.stillAnchor()) this.armStillness();
		return true;
	}

	private decorateAnimal(
		img: Phaser.GameObjects.Image,
		animal: any,
		tint: number | null,
		rng: () => number,
		ocean = false,
		unseen = false,
	) {
		if (tint) img.setTint(tint);
		// Kept on the sprite because sitting down asks questions of an animal long
		// after it was drawn: what it needs nearby, how shy its kind is, what to
		// call it when it arrives.
		img.setData('animal', animal);
		// proportional size per species (bear ≫ chipmunk ≫ salamander), with a
		// touch of per-animal jitter so individuals still vary
		const scale = animalScale(animal.id, animal.kind) * INV_TEX_SCALE;
		img.setScale(scale);
		// Sorted by its feet, not its middle. Placements and the caretaker sort by
		// the line they stand on; an animal sorting by its centre drew a deer whose
		// feet were in front of a bush behind it, and anything walking past a tree
		// slid behind it a body-length too early (playtest).
		const foot = Math.round(img.frame.height * scale * ANIMAL_FOOT);
		img.setData('foot', foot);
		img.setDepth(img.y + foot);
		// A small animal on the move was hard to click (a playtester chasing the
		// grasshopper). The hit box is never smaller than ANIMAL_MIN_HIT world px,
		// centred on the sprite, whatever its drawn size.
		const fw = img.frame.width;
		const fh = img.frame.height;
		const minLocal = ANIMAL_MIN_HIT / scale;
		const hw = Math.max(fw, minLocal);
		const hh = Math.max(fh, minLocal);
		img.setInteractive({
			hitArea: new Phaser.Geom.Rectangle((fw - hw) / 2, (fh - hh) / 2, hw, hh),
			hitAreaCallback: (area: Phaser.Geom.Rectangle, x: number, y: number) => area.contains(x, y),
			useHandCursor: true,
		});
		// Field binoculars: animals you haven't recorded in the journal yet get the
		// same twinkling golden mote as harvest-ready plants — one cue, everywhere,
		// staggered per animal so a crowd of newcomers doesn't pulse in unison.
		let glint: Phaser.GameObjects.Image | null = null;
		if (unseen && this.hasBinoculars()) {
			this.ensureMoteTexture();
			const stagger = hashStr(animal.id) % 1400;
			glint = this.add
				.image(img.x, img.y, 'harvest-mote')
				.setDepth(img.y + 400)
				.setTint(0xffe9a8)
				.setAlpha(0)
				.setScale(0.12);
			glint.setBlendMode(Phaser.BlendModes.ADD);
			this.animals.add(glint);
			this.tweens.add({
				targets: glint,
				alpha: { from: 0, to: 0.75 },
				scale: { from: 0.08, to: 0.18 },
				angle: { from: 0, to: 40 },
				duration: 780,
				delay: stagger,
				hold: 120,
				yoyo: true,
				repeat: -1,
				repeatDelay: 900 + (hashStr(animal.id + 'r') % 900),
				ease: 'Sine.easeInOut',
			});
			// pinned above the animal as it wanders (same follow trick as the swimmer shadows)
			const follow = this.time.addEvent({
				delay: 60,
				loop: true,
				callback: () => {
					if (img.active && glint!.active) {
						glint!.setPosition(img.x + 4, img.y - img.displayHeight * 0.8 - 5).setDepth(img.y + 400);
					} else {
						follow.remove();
						if (glint?.active) glint.destroy();
					}
				},
			});
			// Hand the timer to the sprite so clearLayer can cancel it immediately —
			// the same hazard the shadow follower documents. The self-removal above
			// only fires on the NEXT tick, so rapid rebuilds (every gear toggle, every
			// comfort shift) stacked a fresh 60ms timer per unrecorded animal before
			// the old ones noticed they had nothing left to follow.
			glint.setData('wxTimer', follow);
		}
		img.on('pointerdown', () => {
			if (bridge.shared.uiBlocking) return; // a modal is open — clicks don't reach the world
			// observing records it — the "someone new" glint has done its job
			if (glint?.active) glint.destroy();
			bridge.emit('animal-clicked', { animalId: animal.id });
		});
		// gentle breathing — everything in the preserve feels alive (keeps its base size).
		// Skipped under reduce-motion, like every other animal flourish; the prefs
		// subscription in create() rebuilds the animal layer when the toggle flips,
		// so all of these tweens honor the setting live.
		if (!getPrefs().reduceMotion) {
			this.tweens.add({
				targets: img,
				scaleY: { from: scale, to: scale * 0.94 },
				duration: 650 + rng() * 450,
				yoyo: true,
				repeat: -1,
				ease: 'Sine.easeInOut',
			});
		}
		// Each kind carries itself differently (see animalGait). Airborne and
		// aquatic species get a constant ambient motion; everything else only
		// animates while actually moving, so a resting meadow stays calm.
		const gait = this.animalGait(animal);
		(img as any).baseOriginY = img.displayOriginY; // resting pose, restored after every flourish
		if (!getPrefs().reduceMotion) this.startAmbientGait(img, gait, rng);
		// Species flagged `aquatic` in the data stay over open water the way fish do,
		// so otters, beavers and crayfish stop strolling across dry land.
		const moveKind = (animal as any).aquatic === true ? 'aquatic' : animal.kind;
		// Seals, otters, turtles and seabirds work both sides of the tideline.
		const amphibious = (animal as any).amphibious === true;
		this.wander(img, img.x, img.y, moveKind, rng, ocean || amphibious, gait, amphibious);
	}

	/** How a species carries itself — picks the movement flourish in wander().
	 *  hop: bouncy arcs (rabbits, squirrels, frogs…) · flit: quick wingbeats
	 *  (birds) · flutter: constant airborne bobbing (insects, bats) · swim: a
	 *  slow roll (fish + marine swimmers) · slither: side-to-side wriggle
	 *  (snakes, salamanders) · amble: a gentle walking rock (other walkers). */
	private animalGait(animal: any): 'hop' | 'flit' | 'flutter' | 'swim' | 'slither' | 'amble' {
		return gaitFor(animal);
	}

	private hopAmp(img: Phaser.GameObjects.Image): number {
		return hopAmpFor(img.scaleX);
	}

	/** Always-on motion for creatures that are never still: insects and bats
	 *  hover-bob, fish and marine swimmers roll lazily with the water. The
	 *  bounce uses displayOriginY (not y), so depth sorting and the ground
	 *  shadow stay put — a bob reads as height above the shadow. */
	private startAmbientGait(img: Phaser.GameObjects.Image, gait: string, rng: () => number) {
		const base = (img as any).baseOriginY ?? img.displayOriginY;
		if (gait === 'flutter') {
			this.tweens.add({
				targets: img,
				displayOriginY: { from: base, to: base + this.hopAmp(img) * 0.7 },
				duration: 240 + rng() * 90,
				yoyo: true,
				repeat: -1,
				ease: 'Sine.easeInOut',
			});
			this.tweens.add({
				targets: img,
				angle: { from: -5, to: 5 },
				duration: 700 + rng() * 350,
				yoyo: true,
				repeat: -1,
				ease: 'Sine.easeInOut',
			});
		} else if (gait === 'swim') {
			this.tweens.add({
				targets: img,
				angle: { from: -4, to: 4 },
				duration: 1300 + rng() * 600,
				yoyo: true,
				repeat: -1,
				ease: 'Sine.easeInOut',
			});
		}
	}

	/** Flourish tweens that run only while an animal travels a wander leg;
	 *  wander() removes them and restores the pose when the leg ends. */
	private startMoveGait(img: Phaser.GameObjects.Image, gait: string, rng: () => number): Phaser.Tweens.Tween[] {
		if (getPrefs().reduceMotion) return [];
		const base = (img as any).baseOriginY ?? img.displayOriginY;
		switch (gait) {
			case 'hop':
				return [
					this.tweens.add({
						targets: img,
						displayOriginY: { from: base, to: base + this.hopAmp(img) },
						duration: 165 + rng() * 45,
						yoyo: true,
						repeat: -1,
						ease: 'Sine.easeOut',
					}),
				];
			case 'flit':
				return [
					this.tweens.add({
						targets: img,
						displayOriginY: { from: base, to: base + this.hopAmp(img) * 0.45 },
						duration: 135 + rng() * 40,
						yoyo: true,
						repeat: -1,
						ease: 'Sine.easeInOut',
					}),
				];
			case 'slither':
				return [
					this.tweens.add({
						targets: img,
						angle: { from: -5, to: 5 },
						duration: 170 + rng() * 50,
						yoyo: true,
						repeat: -1,
						ease: 'Sine.easeInOut',
					}),
				];
			case 'amble':
				return [
					this.tweens.add({
						targets: img,
						angle: { from: -2.2, to: 2.2 },
						duration: 250 + rng() * 60,
						yoyo: true,
						repeat: -1,
						ease: 'Sine.easeInOut',
					}),
				];
			default:
				return []; // flutter/swim already carry their ambient motion
		}
	}

	/** A point out in the open ocean band (east of the shore), for marine swimmers. */
	private oceanTarget(rng: () => number, homeX?: number, homeY?: number, roam = Infinity): { x: number; y: number } {
		return pickOceanTarget(rng, this.dimsOf(this.area), homeX, homeY, roam);
	}

	/**
	 * Fireflies after dark, over the plants you put down — more of them as the
	 * biome recovers. Part of the world looking more alive as it heals rather
	 * than only greener (playtest). Ambient only: they cannot be clicked, are
	 * not a species and are never recorded. None where the night is off
	 * (reduce-motion, colorblind mode), in the dry or cold biomes, or indoors.
	 */
	private fireflies: Phaser.GameObjects.Image[] = [];
	private startFireflies() {
		if (this.isIndoors || !FIREFLY_BIOMES.has(this.area)) return;
		this.fireflies = [];
		this.time.addEvent({ delay: 700, loop: true, callback: () => this.tickFireflies() });
	}

	private tickFireflies() {
		if (!this.alive) return;
		this.fireflies = this.fireflies.filter((f) => f.active);
		const dark = !!this.lightOverlay?.visible && this.lightState.a > 0.3;
		const health = bridge.shared.state?.biomeStates.find((b) => b.biomeId === this.area)?.health ?? 0;
		const want = dark && !getPrefs().reduceMotion ? fireflyCount(health) : 0;
		const live = this.fireflies.filter((f) => !f.getData('leaving'));
		if (live.length > want) {
			// one at a time, so dawn thins them out rather than switching them off
			const f = live[0];
			f.setData('leaving', true);
			this.tweens.killTweensOf(f);
			this.tweens.add({ targets: f, alpha: 0, duration: 1600, onComplete: () => f.destroy() });
			return;
		}
		if (live.length >= want) return;
		// Over a plant or a flower where there is one in view, else anywhere in view.
		const view = this.cameras.main.worldView;
		const inView = this.lifeSpots.filter(
			(sp) => (sp.kind === 'plant' || sp.kind === 'flower') && view.contains(sp.faceX, sp.y),
		);
		const sp = inView.length ? inView[Math.floor(Math.random() * inView.length)] : null;
		const x = sp ? sp.faceX + (Math.random() - 0.5) * 40 : view.x + Math.random() * view.width;
		const y = sp ? sp.y - 14 - Math.random() * 20 : view.y + Math.random() * view.height;
		const f = this.img(x, y, 'glow')
			.setTint(0xd9ff7a)
			.setBlendMode(Phaser.BlendModes.ADD)
			.setScale((0.1 + Math.random() * 0.05) * INV_TEX_SCALE)
			.setDepth(4500)
			.setAlpha(0);
		this.fireflies.push(f);
		// a slow, wandering drift…
		this.tweens.add({
			targets: f,
			x: x + (Math.random() - 0.5) * 70,
			y: y + (Math.random() - 0.5) * 40,
			duration: 3800 + Math.random() * 2600,
			yoyo: true,
			repeat: -1,
			ease: 'Sine.easeInOut',
		});
		// …and the slow blink that makes it a firefly and not a spark
		this.tweens.add({
			targets: f,
			alpha: { from: 0, to: 0.9 },
			duration: 700 + Math.random() * 500,
			hold: 200 + Math.random() * 400,
			yoyo: true,
			repeat: -1,
			repeatDelay: 900 + Math.random() * 2200,
			delay: Math.random() * 1500,
			ease: 'Sine.easeInOut',
		});
	}

	/** Drifting leaves for a little ambient life outdoors. */
	private startLeaves() {
		// No drifting leaves on the open coast — they read as odd flecks over the
		// sand and surf. The shore gets its pelicans and foam instead. None
		// indoors either (the home or a trail tent).
		if (this.area === 'coastal' || this.isIndoors) return;
		this.time.addEvent({
			delay: 2800,
			loop: true,
			callback: () => {
				if (!this.alive) return;
				const x = Math.random() * this.worldW;
				const leaf = this.img(x, -8, 'leaf-fall').setDepth(4000).setAlpha(0.85);
				this.tweens.add({
					targets: leaf,
					y: this.worldH + 12,
					x: x + 60 + Math.random() * 120,
					angle: 200 + Math.random() * 240,
					duration: 9000 + Math.random() * 6000,
					ease: 'Sine.easeInOut',
					onComplete: () => leaf.destroy(),
				});
			},
		});
	}

	/** Is this pixel position over an open-water tile? */
	private isWaterPx(px: number, py: number): boolean {
		return this.waterTiles.has(`${Math.floor(px / TILE)},${Math.floor(py / TILE)}`);
	}

	private fishTarget(homeX: number, homeY: number, roam: number, rng: () => number): { x: number; y: number } | null {
		return pickFishTarget(this.waterTileCenters, homeX, homeY, roam, rng);
	}

	/**
	 * Gather the places animals go on errands here (animalLife.ts): the bank
	 * of every dug pond, and a spot either side of each placed pool, plant,
	 * flower patch and shelter. Anything an animal needs counts, even when its
	 * id says nothing about what it is, so a species always has its own habitat
	 * to go back to.
	 */
	private buildLifeSpots() {
		const st = bridge.shared.state;
		const data = bridge.shared.data;
		if (this.isIndoors || !st || !data) {
			this.lifeSpots = [];
			return;
		}
		const needed = new Set<string>();
		for (const a of data.animals) for (const id of Object.keys(a.requirements?.objects || {})) needed.add(id);
		const spots = shoreSpots(
			this.waterTiles,
			TILE,
			(tx, ty) => this.bridgeTiles.has(`${tx},${ty}`) || tx < 1 || tx >= this.landRight || ty <= this.playTop,
		);
		for (const pl of st.placements) {
			if (pl.area !== this.area) continue;
			const kind =
				classifyObject(pl.objectId, this.objectDef(pl.objectId)) ?? (needed.has(pl.objectId) ? 'shelter' : null);
			if (!kind) continue;
			const ox = pl.x * TILE + TILE / 2;
			const oy = pl.y * TILE + TILE / 2;
			const tall = TALL_SHAPES.has(this.objectDef(pl.objectId)?.shape || '');
			spots.push(besideObject(ox, oy, kind, pl.objectId, 1, tall), besideObject(ox, oy, kind, pl.objectId, -1, tall));
		}
		this.lifeSpots = spots;
	}

	/**
	 * Roll for an errand at the start of a leg. Null (wander as usual) most of
	 * the time, while you are sitting with them, and for a while after the last
	 * one. A greeting comes back with the sprite of the animal being greeted.
	 */
	private maybeErrand(
		img: Phaser.GameObjects.Image,
		rng: () => number,
	): { errand: Errand; partner?: Phaser.GameObjects.Image } | null {
		const now = this.time.now;
		if (this.isIndoors || this.stillAnchor() || !this.lifeSpots) return null;
		if (((img.getData('errandCd') as number | undefined) ?? 0) > now) return null;
		const animal = img.getData('animal');
		if (!animal) return null;
		const health = bridge.shared.state?.biomeStates.find((b) => b.biomeId === this.area)?.health ?? 0;
		if (rng() >= errandChance(health)) return null;
		const partnerImgs: Phaser.GameObjects.Image[] = [];
		const partners: ErrandPartner[] = [];
		for (const child of this.animals.getChildren()) {
			const other = child as Phaser.GameObjects.Image;
			const def = other.getData('animal');
			if (other === img || !def || !other.active) continue;
			partnerImgs.push(other);
			partners.push({
				id: def.id,
				kind: def.aquatic === true ? 'fish' : def.kind,
				x: other.x,
				y: other.y,
				needs: new Set(),
				eats: def.eats,
				idle:
					other.visible &&
					!other.getData('moving') &&
					!other.getData('doze') &&
					!this.approaching.has(other) &&
					((other.getData('lifeHold') as number | undefined) ?? 0) <= now,
			});
		}
		const errand = pickErrand(
			{
				id: animal.id,
				kind: animal.kind,
				x: img.x,
				y: img.y,
				needs: new Set(Object.keys(animal.requirements?.objects || {})),
				eats: animal.eats,
			},
			this.lifeSpots,
			partners,
			rng,
		);
		if (!errand) return null;
		// Walkers never stand in the water to get somewhere.
		const flying = animal.kind === 'bird' || animal.kind === 'insect';
		if (!flying && this.isWaterPx(errand.x, errand.y)) return null;
		return { errand, partner: errand.partner != null ? partnerImgs[errand.partner] : undefined };
	}

	/**
	 * The small thing an animal does on arriving at an errand. Returns how long
	 * it stays before its next leg. Under reduce-motion it only turns to face
	 * what it came for and waits there: the errand still happens, unanimated.
	 */
	private playErrand(
		img: Phaser.GameObjects.Image,
		errand: Errand,
		gait: string,
		rng: () => number,
		partner?: Phaser.GameObjects.Image,
	): number {
		const holdMs = errandHoldMs(errand.action, rng);
		if (Math.abs(errand.faceX - img.x) > 2) img.setFlipX(errand.faceX < img.x);
		if (errand.action === 'greet' && partner?.active) {
			partner.setFlipX(img.x < partner.x);
			partner.setData('lifeHold', this.time.now + holdMs);
		}
		if (getPrefs().reduceMotion) return holdMs;
		const base = (img as any).baseOriginY ?? img.displayOriginY;
		// Head-down is clockwise facing right, anticlockwise facing left.
		const fwd = img.flipX ? -1 : 1;
		// Flutter and swim gaits own the angle already (startAmbientGait).
		const ownsAngle = gait !== 'flutter' && gait !== 'swim';
		switch (errand.action) {
			case 'drink': {
				const dips = 3;
				const dipMs = 420;
				const gapMs = 380;
				if (ownsAngle)
					this.tweens.add({
						targets: img,
						angle: { from: 0, to: fwd * 14 },
						displayOriginY: { from: base, to: base - 1.5 },
						duration: dipMs,
						hold: 260,
						yoyo: true,
						repeat: dips - 1,
						repeatDelay: gapMs,
						ease: 'Sine.easeInOut',
					});
				// A ring spreads on the water each time it drinks.
				for (let i = 0; i < dips; i++)
					this.time.delayedCall(dipMs + i * (dipMs * 2 + 260 + gapMs), () => {
						if (img.active) this.waterRing(errand.faceX, img.y + 2);
					});
				break;
			}
			case 'graze':
				if (ownsAngle)
					this.tweens.add({
						targets: img,
						angle: { from: 0, to: fwd * 9 },
						duration: 170,
						yoyo: true,
						repeat: 4,
						repeatDelay: 220 + rng() * 160,
						ease: 'Sine.easeInOut',
					});
				break;
			case 'rest':
				// Settles low against the plant or shelter for a while, then gets up.
				this.tweens.add({
					targets: img,
					displayOriginY: { from: base, to: base - 1.5 },
					...(ownsAngle ? { angle: { from: 0, to: fwd * 4 } } : {}),
					duration: 700,
					hold: Math.max(0, holdMs - 1500),
					yoyo: true,
					ease: 'Sine.easeInOut',
				});
				break;
			case 'hover':
				// A slow look around the flower head before moving on.
				this.tweens.add({
					targets: img,
					x: { from: img.x - 6, to: img.x + 6 },
					duration: 600 + rng() * 200,
					yoyo: true,
					repeat: 1,
					ease: 'Sine.easeInOut',
				});
				break;
			case 'greet': {
				const amp = this.hopAmp(img) * 0.8;
				this.tweens.add({
					targets: img,
					displayOriginY: { from: base, to: base + amp },
					duration: 150,
					yoyo: true,
					repeat: 1,
					repeatDelay: 120,
					ease: 'Quad.easeOut',
				});
				// …and the other answers with one of its own.
				if (partner?.active) {
					const pBase = (partner as any).baseOriginY ?? partner.displayOriginY;
					const pAmp = this.hopAmp(partner) * 0.8;
					this.time.delayedCall(420, () => {
						if (!partner.active || partner.getData('moving')) return;
						this.tweens.add({
							targets: partner,
							displayOriginY: { from: pBase, to: pBase + pAmp },
							duration: 150,
							yoyo: true,
							ease: 'Quad.easeOut',
						});
					});
				}
				break;
			}
		}
		return holdMs;
	}

	/** A small ring spreading out on the water where an animal drinks. */
	private waterRing(x: number, y: number) {
		const ring = this.add
			.ellipse(x, y, 8, 4)
			.setStrokeStyle(1.2, 0xe4f4ff, 0.85)
			.setDepth(y - 1);
		ring.isFilled = false;
		this.tweens.add({
			targets: ring,
			scale: 3.2,
			alpha: 0,
			duration: 950,
			ease: 'Sine.easeOut',
			onComplete: () => ring.destroy(),
		});
	}

	private wander(
		img: Phaser.GameObjects.Image,
		homeX: number,
		homeY: number,
		kind: string,
		rng: () => number,
		ocean = false,
		gait: string = 'amble',
		amphibious = false,
	) {
		const roam = ocean ? 140 : kind === 'bird' || kind === 'insect' ? 130 : 80;
		const speed = ocean ? 22 : kind === 'insect' ? 26 : kind === 'bird' ? 42 : 18;
		const aquatic = kind === 'fish' || kind === 'aquatic';
		const flying = kind === 'bird' || kind === 'insect';
		// Home is a record rather than two constants because it MOVES: an animal
		// that crossed the clearing to sit with you keeps its new spot when you
		// get up (endStillness), instead of walking all the way back to pick up
		// where it left off.
		const home = { x: homeX, y: homeY };
		img.setData('home', home);
		const foot = (img.getData('foot') as number | undefined) ?? 0;
		const hop = () => {
			if (!img.active) return;
			// Asleep beside the hammock: no leg at all. Check back in a while rather
			// than every frame — a sleeping animal is the cheapest thing on screen.
			if (this.dozingNow(img)) {
				this.time.delayedCall(1600 + rng() * 2200, hop);
				return;
			}
			// Held in place: another animal is on its way over to greet this one.
			// Sitting down overrides it, the same as it overrides an errand.
			const holdUntil = (img.getData('lifeHold') as number | undefined) ?? 0;
			if (holdUntil > this.time.now && !this.stillAnchor()) {
				this.time.delayedCall(holdUntil - this.time.now + 80, hop);
				return;
			}
			const eastEdge = this.area === 'coastal' ? (this.landRight + 1.2) * TILE : this.worldW - TILE;
			let tx: number, ty: number;
			// An amphibious animal picks a side each time it moves, so it hauls out
			// onto the shore and slips back into the water over and over.
			const goSea = amphibious ? rng() < 0.55 : ocean;
			// While the caretaker sits still, an animal with a reason to be near
			// that seat spends its legs closing the distance instead of picking
			// somewhere at random. Everything else about the leg — the gait, the
			// speed, the depth sort — is the ordinary wander.
			const goal = this.stillGoalFor(img, rng, { aquatic, ocean: goSea });
			// Now and then, instead of a random leg, go somewhere on purpose: water
			// to drink, its own habitat, a plant to rest by, another animal.
			const job = goal || aquatic || goSea ? null : this.maybeErrand(img, rng);
			const errand = job?.errand ?? null;
			if (goal) {
				if (aquatic || goSea) {
					// a swimmer's goal is already a water tile; part of the way there
					// would be dry land
					tx = goal.x;
					ty = goal.y;
				} else {
					const leg = approachLeg(img.x, img.y, goal.x, goal.y, rng);
					tx = leg.x;
					ty = leg.y;
					// it still won't step into the water to reach you
					if (!flying && this.isWaterPx(tx, ty)) {
						tx = img.x;
						ty = img.y;
					}
				}
				tx = Phaser.Math.Clamp(tx, TILE, eastEdge);
				ty = Phaser.Math.Clamp(ty, (this.playTop + 1) * TILE, this.worldH - TILE);
			} else if (errand) {
				tx = Phaser.Math.Clamp(errand.x, TILE, eastEdge);
				ty = Phaser.Math.Clamp(errand.y, (this.playTop + 1) * TILE, this.worldH - TILE);
			} else if (goSea) {
				// marine swimmers drift around the open ocean band, near their spot
				const w = this.oceanTarget(rng, home.x, home.y, roam);
				tx = w.x;
				ty = w.y;
			} else if (aquatic) {
				// fish drift only between open-water tiles near them
				const w = this.fishTarget(home.x, home.y, roam, rng);
				if (!w) {
					this.time.delayedCall(1200 + rng() * 2000, hop);
					return;
				}
				tx = w.x;
				ty = w.y;
			} else {
				// walkers re-roll any target that lands on open water; fliers go anywhere
				let attempts = 0;
				do {
					tx = Phaser.Math.Clamp(home.x + (rng() - 0.5) * roam * 2, TILE, eastEdge);
					ty = Phaser.Math.Clamp(home.y + (rng() - 0.5) * roam * 1.4, (this.playTop + 1) * TILE, this.worldH - TILE);
				} while (!flying && this.isWaterPx(tx, ty) && ++attempts < 12);
				if (!flying && this.isWaterPx(tx, ty)) {
					tx = img.x;
					ty = img.y;
				} // stay put rather than step onto water
			}
			const dist = Phaser.Math.Distance.Between(img.x, img.y, tx, ty);
			img.setFlipX(tx < img.x);
			// gait flourish (bounce/wiggle/rock) runs only for the duration of
			// this leg, then the pose is restored so idle animals sit still
			const flourish = this.startMoveGait(img, gait, rng);
			const legMs = Math.max(600, (dist / speed) * 1000);
			img.setData('moving', true);
			// The one being greeted waits where it is until the greeter arrives.
			if (job?.partner) job.partner.setData('lifeHold', this.time.now + legMs + 2600);
			this.tweens.add({
				targets: img,
				x: tx,
				y: ty,
				duration: legMs,
				ease: 'Sine.easeInOut',
				// Depth only needs to change when the sprite crosses a pixel row, but
				// the raw write queued a re-sort of the whole display list on every
				// frame of every wander leg — which is why the scene was re-sorting
				// even while the player stood still.
				onUpdate: () => {
					const d = (img.y + foot) | 0;
					if (img.depth !== d) img.setDepth(d);
				},
				onComplete: () => {
					for (const t of flourish) t.remove();
					if (img.active) {
						img.setData('moving', false);
						if (gait !== 'flutter' && gait !== 'swim') img.setAngle(0);
						img.displayOriginY = (img as any).baseOriginY ?? img.displayOriginY;
						// Got where it was going on purpose: do the thing, then carry on.
						// Skipped if you sat down on the way (the gathering takes over).
						if (errand && !this.approaching.has(img)) {
							const holdMs = this.playErrand(img, errand, gait, rng, job?.partner);
							img.setData('errandCd', this.time.now + holdMs + errandCooldownMs(rng));
							this.time.delayedCall(holdMs, hop);
							return;
						}
						// hoppers and birds sometimes give one happy bounce while resting
						if ((gait === 'hop' || gait === 'flit') && rng() < 0.35 && !getPrefs().reduceMotion) {
							const base = (img as any).baseOriginY ?? img.displayOriginY;
							this.time.delayedCall(500 + rng() * 1200, () => {
								if (!img.active) return;
								this.tweens.add({
									targets: img,
									displayOriginY: { from: base, to: base + this.hopAmp(img) * 0.6 },
									duration: 150,
									yoyo: true,
									ease: 'Quad.easeOut',
								});
							});
						}
						// Pacing says what the animal is doing as plainly as the path
						// does: short pauses while it is closing on the seat (that reads
						// as deliberate), the ordinary unhurried ones once it is there
						// or when it never set off at all.
						const closing = this.approaching.has(img);
						const arrived = closing && this.stillArrived(img);
						const pause = arrived ? 1600 + rng() * 2600 : closing ? 260 + rng() * 700 : 800 + rng() * 3500;
						this.time.delayedCall(pause, hop);
					}
				},
			});
		};
		this.time.delayedCall(rng() * 1200, hop);
	}

	// ------------------------------------------------------ placement mode

	private enterPlacement(objectId: string) {
		// A queued enter-placement can arrive while the scene is torn down for a
		// restart (its display list is gone then) — building the ghost via this.add
		// would throw "Cannot read properties of null (reading 'add')".
		if (!this.alive || !this.scene.isActive()) return;
		// A station is furnished by the station; nothing of the caretaker's goes in it.
		if (this.stationBiome) {
			bridge.emit('toast', { text: t('game.toast.noPlacingInStation'), kind: 'info' });
			return;
		}
		this.exitPlacement();
		this.walk.cancelAction(); // your hands are full now
		this.placementObjectId = objectId;
		this.placeRotation = 0;
		const def = this.objectDef(objectId);
		const ghost = this.add.container(0, 0).setDepth(5000).setAlpha(0.8);
		const frame = this.img(0, 0, 'ghost-ok');
		const pk = `obj-${def?.shape || 'kit'}`;
		const preview = this.img(0, 0, this.textures.exists(pk) ? pk : 'obj-kit').setAlpha(0.75);
		ghost.add([frame, preview]);
		(ghost as any).frame = frame;
		(ghost as any).preview = preview;
		this.ghost = ghost;
	}

	/** Pick an existing placement up onto the cursor and drop it somewhere new. */
	private enterMove(placementId: string) {
		if (!this.alive || !this.scene.isActive()) return; // same guard as enterPlacement (mid-restart safety)
		this.exitPlacement();
		const placement = bridge.shared.state?.placements.find((p) => p.id === placementId);
		if (!placement) return;
		this.walk.cancelAction();
		this.movingPlacementId = placementId;
		this.placeRotation = (placement as any).rotation || 0;
		const def = this.objectDef(placement.objectId);
		const ghost = this.add.container(0, 0).setDepth(5000).setAlpha(0.85);
		const frame = this.img(0, 0, 'ghost-ok');
		const pk = `obj-${def?.shape || 'kit'}`;
		const preview = this.img(0, 0, this.textures.exists(pk) ? pk : 'obj-kit').setAlpha(0.8);
		preview.setRotation(Phaser.Math.DegToRad(this.placeRotation));
		ghost.add([frame, preview]);
		(ghost as any).frame = frame;
		(ghost as any).preview = preview;
		this.ghost = ghost;
	}

	private exitPlacement() {
		this.placementObjectId = null;
		this.movingPlacementId = null;
		this.ghost?.destroy();
		this.ghost = null;
	}

	/** The object id currently being placed or moved, if any.
	 *
	 *  Read several times a frame while a ghost is up (the rotate check, and once
	 *  per canPlaceAt call), and the moving case scanned the whole placements array
	 *  for each of them. The answer only changes when placement mode changes or the
	 *  state is swapped, so key the memo on exactly those three things and let it
	 *  invalidate itself — no enter/exitPlacement bookkeeping to keep in sync. */
	private activeObjectId(): string | null {
		const placements = bridge.shared.state?.placements;
		if (
			this.activeIdMoving === this.movingPlacementId &&
			this.activeIdPlacing === this.placementObjectId &&
			this.activeIdSrc === placements
		) {
			return this.activeIdCache;
		}
		this.activeIdMoving = this.movingPlacementId;
		this.activeIdPlacing = this.placementObjectId;
		this.activeIdSrc = placements;
		this.activeIdCache = this.movingPlacementId
			? (placements?.find((p) => p.id === this.movingPlacementId)?.objectId ?? null)
			: this.placementObjectId;
		return this.activeIdCache;
	}
	/** Whether the active place/move object can be rotated (paths, bridges, furniture…). */
	private activeRotatable(): boolean {
		const id = this.activeObjectId();
		return !!(id && this.objectDef(id)?.rotatable);
	}

	/**
	 * The placement standing on a tile of the CURRENT area, if any.
	 *
	 * canPlaceAt() runs up to three times a frame while something is on the cursor
	 * (the ghost, plus tileReachable for the terraform cursor) and every run walked
	 * the entire placements array looking for the tile — a list that only grows as
	 * the preserve is built out, which is exactly when the frame budget is
	 * tightest. It is the same shape of cost drawPlacements() was already fixed
	 * for, one level down.
	 *
	 * Built like waterTiles/bridgeTiles (a flat map of `x,y` keys) but keyed by
	 * area as well, so walking between biomes doesn't invalidate it, and memoised
	 * against the identity of the placements array like firesHere(): a new state
	 * object means a rebuild, anything else is a hit. One entry per tile is the
	 * whole answer — the server never stacks two placements on the same tile.
	 */
	/** Walking on a crafted path is quicker than on open ground: the payoff for
	 *  laying one, beyond how it looks. Read at the caretaker's feet. */
	private pathStep(): number {
		const tx = Math.floor(this.player.x / TILE);
		const ty = Math.floor((this.player.y + 8) / TILE);
		const on = this.placementAt(tx, ty);
		return on && PATH_SHAPES.has(this.objectDef(on.objectId)?.shape || '') ? PATH_SPEED : 1;
	}

	private placementAt(tx: number, ty: number): Placement | undefined {
		return this.placementsAt(tx, ty)[0];
	}

	/**
	 * Everything standing on a tile, topmost first.
	 *
	 * A tile used to hold at most one thing, and this was a Map to a single
	 * placement. The tabletop rule (canStackOn) allows exactly one exception — a
	 * small item on a surface — so the bucket is a list now, ordered so the thing
	 * ON TOP comes first: that is what a click on the tile means, and what
	 * placementAt()'s callers (paths, runs of lights) were already reading as
	 * "the placement here".
	 */
	private placementsAt(tx: number, ty: number): Placement[] {
		const placements = bridge.shared.state?.placements;
		if (!this.placementByTile || this.placementByTileSrc !== placements) {
			const map = new Map<string, Placement[]>();
			for (const p of placements || []) {
				const key = `${p.area}:${p.x},${p.y}`;
				const bucket = map.get(key);
				if (bucket) bucket.push(p);
				else map.set(key, [p]);
			}
			for (const bucket of map.values()) {
				if (bucket.length > 1)
					bucket.sort(
						(a, b) => (this.objectDef(b.objectId)?.small ? 1 : 0) - (this.objectDef(a.objectId)?.small ? 1 : 0),
					);
			}
			this.placementByTile = map;
			this.placementByTileSrc = placements;
		}
		return this.placementByTile.get(`${this.area}:${tx},${ty}`) || [];
	}

	/**
	 * How a path placement joins the ones around it.
	 *
	 * Placing a path has to change the art of its NEIGHBOURS as well as its own,
	 * which is why this is folded into placementKey(): the tile that just gained a
	 * neighbour fails its diff and is rebuilt in the same pass. The four lookups
	 * go through placementAt(), already memoised against the identity of the
	 * placements array, so this stays four map hits per path per repaint.
	 *
	 * Materials connect to each OTHER on purpose — a gravel path that runs into a
	 * plank one is still one walkway, and the junction reads better squared off
	 * than as two rounded ends that happen to touch.
	 */
	private pathConn(p: { objectId: string; x: number; y: number }): Conn {
		const isPath = (objectId?: string) => !!objectId && PATH_SHAPES.has(this.objectDef(objectId)?.shape || '');
		if (!isPath(p.objectId)) return 0;
		const at = (x: number, y: number) => isPath(this.placementAt(x, y)?.objectId);
		return connOf(at(p.x, p.y - 1), at(p.x + 1, p.y), at(p.x, p.y + 1), at(p.x - 1, p.y));
	}

	/**
	 * How a run of lights joins the ones beside it.
	 *
	 * String lights and the meadow lantern row are hung along a line, so unlike a
	 * path they connect on ONE axis: the run's own. A quarter-turned placement
	 * runs north–south, and joins its neighbours there — but only to lights of the
	 * same shape turned the same way, since a low cord and an overhead wire meeting
	 * end to end is two runs crossing, not one. The mask that comes back is always
	 * in the sprite's own frame (W = behind me along the run, E = ahead), so one
	 * set of art covers both directions and the placement's rotation does the rest.
	 *
	 * Like pathConn this rides in placementKey(), so hanging one light repaints the
	 * neighbour it just joined.
	 */
	private runConn(p: { objectId: string; x: number; y: number; rotation?: number }): Conn {
		const shape = this.objectDef(p.objectId)?.shape || '';
		if (!RUN_SHAPES.has(shape)) return 0;
		const turned = (((p.rotation || 0) % 180) + 180) % 180 !== 0;
		const joins = (x: number, y: number) => {
			const n = this.placementAt(x, y);
			if (!n || n.objectId !== p.objectId) return false;
			return (((((n as any).rotation || 0) % 180) + 180) % 180 !== 0) === turned;
		};
		return turned
			? connOf(false, joins(p.x, p.y + 1), false, joins(p.x, p.y - 1))
			: connOf(false, joins(p.x + 1, p.y), false, joins(p.x - 1, p.y));
	}

	/**
	 * The live inputs canPlaceAt() decides from.
	 *
	 * canPlaceAt() runs up to three times a frame while something is on the cursor,
	 * so the context object and its two lookup closures are built ONCE and refilled
	 * rather than reallocated per call. The caches they read through
	 * (placementAt, objectDefs, roomSpec) stay owned by the scene.
	 */
	private placeCtx: PlaceContext | null = null;
	private placeContext(): PlaceContext {
		const c = (this.placeCtx ??= {
			area: this.area,
			indoors: false,
			dims: null as any,
			room: null,
			homeSpace: 1,
			activeObjectId: null,
			activeDef: undefined,
			occupantIdAt: (tx: number, ty: number) => this.placementAt(tx, ty)?.id,
			occupantDefsAt: (tx: number, ty: number) =>
				this.placementsAt(tx, ty).map((pl) => this.objectDef(pl.objectId) as any),
			isWater: (tx: number, ty: number) => this.waterTiles.has(`${tx},${ty}`),
			stationTier: 0,
		});
		const activeId = this.activeObjectId();
		c.area = this.area;
		c.indoors = this.isIndoors;
		c.dims = this.dimsOf(this.area);
		c.room = c.indoors ? this.roomSpec() : null;
		// a trail tent always counts as the starter size — space 1
		c.homeSpace = this.tentBiome ? 1 : bridge.shared.state?.player?.home?.space || 1;
		c.activeObjectId = activeId;
		c.activeDef = activeId ? (this.objectDef(activeId) as any) : undefined;
		c.stationTier = this.stationTierHere();
		return c;
	}

	private canPlaceAt(tx: number, ty: number, forTerraform = false, ignoreId?: string): boolean {
		return canPlaceOn(tx, ty, this.placeContext(), forTerraform, ignoreId);
	}

	/**
	 * The tile a click at (tx, ty) actually puts the held piece on.
	 *
	 * The same tile for everything except a wall item, which slides along the wall
	 * past a window or another picture to the nearest free spot. The ghost is drawn
	 * here and the request is sent for here, so what you see is where it lands —
	 * and the server resolves it again through the same function, so a stale client
	 * cannot talk it into an illegal tile.
	 */
	private placeTarget(tx: number, ty: number, ignoreId?: string): { x: number; y: number } {
		return hangSpotFor(tx, ty, this.placeContext(), ignoreId) || { x: tx, y: ty };
	}

	// --------------------------------------------------------------- update

	update(_time: number, delta: number) {
		const dt = delta / 1000;
		this.frameTime = _time;
		this.positionWeatherEmitter();
		this.handleMovement(dt);
		const shadowY = this.player.y + 15;
		if (this.playerShadow.x !== this.player.x || this.playerShadow.y !== shadowY) {
			this.playerShadow.setPosition(this.player.x, shadowY);
		}
		this.handleGhost();
		this.dogWalker?.update(dt, this.player);
		this.publishDogs();
		this.roundUp();
		this.keenNose();
		this.handleInteraction();
		this.publishForPad();
		this.publishTutorialPoint();
		this.syncPosition(dt);
		this.positionSkyOverlay(); // keep the sunset glow hugging the top of the view
		this.updateNightLights(); // lamplight follows the player, fires burn bright after dark
		this.updateFireAudio(); // ...and can be heard before they can be seen
	}

	/**
	 * Run the highlight ring's pulse only while the ring can actually be seen.
	 *
	 * `repeat: -1` means the tween never completes, so it sat in the manager
	 * interpolating a scale and an alpha every single frame for the whole session —
	 * including the common case, which is that nothing is in range and the
	 * highlight is hidden (the visibility toggle beside it was already fixed for
	 * the same reason). A paused tween costs nothing and keeps its position in the
	 * cycle, so the ring picks up mid-pulse when it reappears and reads exactly as
	 * it did before. Reduce-motion still wins: applyRingMotion() parks the ring at
	 * its resting scale in create() and this never resumes it.
	 */
	private syncRingPulse() {
		const pulse = this.ringPulse;
		if (!pulse) return;
		const run = !!this.highlight?.visible && !getPrefs().reduceMotion;
		if (run === !pulse.paused) return;
		if (run) pulse.resume();
		else pulse.pause();
	}

	private setWalkAudio(active: boolean) {
		if (this.walkAudioActive === active) return;
		this.walkAudioActive = active;
		bridge.emit('audio-walk', { active });
	}

	// Where the crackle starts and stops (world px). Inside the near radius you
	// are standing at the fire; past the far one it is out of earshot. The far
	// radius is deliberately tighter than FIRE_MASK, the ring of light a fire
	// throws after dark: you should see a campfire from further away than you can
	// hear it, and a fire audible from off-screen sounds like a bug.
	private static readonly FIRE_AUDIO_NEAR = TILE * 1.5;
	private static readonly FIRE_AUDIO_FAR = TILE * 6;

	private setFireAudio(level: number) {
		if (level === this.fireAudioLevel) return;
		this.fireAudioLevel = level;
		bridge.emit('audio-fire', { level });
	}

	/**
	 * How near the caretaker is to the nearest fire, as a 0..1 the mixer fades on.
	 *
	 * Sent as a level rather than an on/off so the sound arrives with you instead
	 * of appearing at a threshold — and quantised to twentieths before it is
	 * compared, so walking past a campfire sends a couple of dozen messages rather
	 * than one per frame for as long as you are in range.
	 */
	private updateFireAudio() {
		const fires = this.firesHere();
		let level = 0;
		if (fires.length) {
			let nearest = Infinity;
			for (const f of fires) {
				const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, f.x, f.y);
				if (d < nearest) nearest = d;
			}
			const near = WorldScene.FIRE_AUDIO_NEAR;
			const far = WorldScene.FIRE_AUDIO_FAR;
			level = nearest <= near ? 1 : nearest >= far ? 0 : 1 - (nearest - near) / (far - near);
		}
		this.setFireAudio(Math.round(level * 20) / 20);
	}

	/** The compact interact key to show in-world — prefer a real key over the wide
	 *  word "Space", so the little hover badge never overflows. */
	private interactHintKey(): string {
		// Read every frame by the prompt builder. Bindings only change on rebind,
		// which already calls through rebindMoveKeys() — so cache and invalidate
		// there rather than re-deriving the label 60 times a second.
		if (!this.hintKeyCache && getInputMode() === 'pad') this.hintKeyCache = padCap('A');
		if (!this.hintKeyCache) {
			const toks = getBindings().interact;
			this.hintKeyCache = keyLabel(toks.find((tk) => tk !== 'space') || toks[0] || 'e');
		}
		return this.hintKeyCache;
	}

	private rebindMoveKeys() {
		this.hintKeyCache = '';
		const kb = this.input.keyboard;
		if (!kb) return;
		// Never remove/destroy the fixed keys (arrows/Space/Esc/Shift) — Phaser keeps
		// one Key per code, so a rebind onto an arrow shares the scene's arrow key.
		const FIXED = new Set([16, 27, 32, 37, 38, 39, 40]);
		for (const arr of Object.values(this.moveKeys))
			for (const key of arr) if (!FIXED.has(key.keyCode)) kb.removeKey(key, true);
		const b = getBindings();
		const build = (tokens: string[]): Phaser.Input.Keyboard.Key[] =>
			tokens
				.map((tok) => keyCodeFor(tok))
				.filter((c): c is number => c != null)
				.map((c) => kb.addKey(c));
		this.moveKeys = {
			up: build(b.moveUp),
			down: build(b.moveDown),
			left: build(b.moveLeft),
			right: build(b.moveRight),
			interact: build(b.interact),
		};
		if (this.interactBadge && !this.isTouch) this.interactBadge.setText(this.interactHintKey());
	}

	private static anyKeyDown(arr: Phaser.Input.Keyboard.Key[]): boolean {
		for (let i = 0; i < arr.length; i++) if (arr[i].isDown) return true;
		return false;
	}

	/** Click to move applies to a plain left click (or a tap), with the setting on. */
	private clickToMoveOn(pointer: Phaser.Input.Pointer): boolean {
		if (!getPrefs().clickToMove) return false;
		if (this.sleeping || bridge.shared.uiBlocking) return false;
		if (pointer.button !== 0) return false;
		const ev = pointer.event as MouseEvent | undefined;
		return !(ev && (ev.shiftKey || ev.ctrlKey || ev.metaKey || ev.altKey));
	}

	/** Start walking toward a world point; see `walk`. */
	private walkTo(
		pointer: Phaser.Input.Pointer,
		x: number,
		y: number,
		opts: Omit<WalkTarget, 'x' | 'y' | 'click'> = {},
	) {
		const tx = Phaser.Math.Clamp(x, 18, this.worldW - 18);
		const ty = Phaser.Math.Clamp(y, this.playTop * TILE + 20, this.worldH - 18);
		this.walk.start({ ...opts, x: tx, y: ty, click: pointer.event });
		// A small ring where you clicked, so the click visibly landed. It fades on
		// its own; with reduced motion it simply stays until you arrive.
		if (!this.moveMarker || !this.moveMarker.scene) {
			this.moveMarker = this.add.graphics();
			this.moveMarker.lineStyle(3, 0xfff1a8, 0.9).strokeEllipse(0, 0, 26, 14);
			this.moveMarker.lineStyle(6, 0xfff1a8, 0.25).strokeEllipse(0, 0, 32, 18);
		}
		this.tweens.killTweensOf(this.moveMarker);
		this.moveMarker
			.setPosition(tx, ty + 8)
			.setDepth(ty)
			.setAlpha(1)
			.setScale(1)
			.setVisible(true);
		if (!getPrefs().reduceMotion)
			this.tweens.add({ targets: this.moveMarker, alpha: 0, scale: 0.6, duration: 700, ease: 'Sine.easeIn' });
	}

	private hideMoveMarker() {
		if (this.moveMarker?.scene) {
			this.tweens.killTweensOf(this.moveMarker);
			this.moveMarker.setVisible(false);
		}
	}

	private handleMovement(dt: number) {
		if (this.sleeping) {
			this.setWalkAudio(false);
			return;
		} // can't roam while asleep
		let vx = 0,
			vy = 0;
		const mk = this.moveKeys;
		// Was `arr.some(key => key.isDown)` — one outer closure plus four inner
		// callbacks allocated every frame, for a four-way check.
		const held = WorldScene.anyKeyDown;
		if (held(mk.left)) vx -= 1;
		if (held(mk.right)) vx += 1;
		if (held(mk.up)) vy -= 1;
		if (held(mk.down)) vy += 1;
		// controller left stick
		const pad = bridge.shared.pad;
		if (vx === 0 && vy === 0 && (pad.x !== 0 || pad.y !== 0)) {
			vx = pad.x;
			vy = pad.y;
		}
		// virtual joystick (mobile)
		const joy = bridge.shared.joy;
		if (vx === 0 && vy === 0 && (Math.abs(joy.x) > 0.15 || Math.abs(joy.y) > 0.15)) {
			vx = joy.x;
			vy = joy.y;
		}
		// A panel is open: the world behind a modal does not walk. Clicks are
		// already swallowed for exactly this reason (installPointer), and keys were
		// not — which only became obvious with the telescope, whose own controls
		// are the arrow keys, but was always true of every panel. Zeroed rather
		// than returned early so the stop runs through the standing-still path
		// below: walk audio off, the waddle settles upright, stillness noted.
		if (bridge.shared.uiBlocking) {
			vx = 0;
			vy = 0;
		}
		// Click to move. Any real input takes over at once, and an open panel
		// cancels the walk rather than pausing it.
		const steer = this.walk.steer(this.player.x, this.player.y, vx !== 0 || vy !== 0 || bridge.shared.uiBlocking);
		const steering = !!steer;
		if (steer) {
			vx = steer.vx;
			vy = steer.vy;
		}
		// Sitting ends the moment you ask to go somewhere, and the step you asked
		// for happens on this same frame — so leaving a bench is just walking.
		if (this.sitting) {
			if (vx === 0 && vy === 0) {
				this.setWalkAudio(false);
				return;
			}
			this.standUp();
		}
		if (vx === 0 && vy === 0) {
			this.setWalkAudio(false);
			// settle back upright when standing still. Snap to 0 once it is visually
			// upright — the old decay never reached zero, so it kept dirtying the
			// player transform on every frame the player stood still, forever.
			const rot = this.player.rotation;
			if (rot !== 0) this.player.setRotation(Math.abs(rot) < 1e-3 ? 0 : rot * 0.8);
			this.noteStandingStill();
			this.publishTile(); // a fresh spawn or a door lands you on a tile too
			return;
		}
		// Walking again ends whatever had gathered, exactly as getting off a bench
		// does — one line, and only on the frame it actually changes something.
		if (this.idleSince != null || this.standingStill) this.endStillness();
		// The controller's aim tile faces where you walk, and walking takes back
		// any nudge the right stick gave it.
		if (Math.abs(vx) >= Math.abs(vy)) {
			this.padFacing.x = Math.sign(vx);
			this.padFacing.y = 0;
		} else {
			this.padFacing.x = 0;
			this.padFacing.y = Math.sign(vy);
		}
		this.padAim.x = this.padFacing.x;
		this.padAim.y = this.padFacing.y;
		this.walkT += dt * 11;
		this.player.setRotation(Math.sin(this.walkT) * 0.075); // cozy waddle
		const len = Math.hypot(vx, vy);
		// Hiking boots (when owned and switched on) give a gentle speed bump, and
		// a WELL RESTED caretaker — one who slept in a home cozy enough to earn it
		// — walks quicker until noon on top of that (server/cozy.ts). Multiplied,
		// not replaced: the two are separate things you did to go faster.
		// Three separate things you did to go faster, multiplied rather than
		// ranked: the boots you crafted, the night you slept in a room you made
		// comfortable, and (Comfort 7) the house that keeps you on your feet.
		const speed =
			160 *
			(this.hasBoots() ? 1.2 : 1) *
			this.restedBoost() *
			this.briskStep() *
			this.pathStep() * // on a path you laid
			walkScale(bridge.shared.state?.player); // Coach Dog (src/dogs.ts)
		let nx = this.player.x + (vx / len) * speed * dt;
		let ny = this.player.y + (vy / len) * speed * dt;

		nx = Phaser.Math.Clamp(nx, 18, this.worldW - 18);
		ny = Phaser.Math.Clamp(ny, this.playTop * TILE + 20, this.worldH - 18);

		// A click-to-move walk that is nearly straight up or down should not flicker
		// the caretaker left and right on every frame.
		if (steering ? Math.abs(vx) > 0.25 : vx !== 0) this.player.setFlipX(vx < 0);

		// open water blocks walking — unless a bridge spans that tile. On Pelican
		// Shore the ocean band along the east edge is always impassable.
		const blocked = (px: number, py: number) => this.walkBlocked(px, py);
		// If we're already standing in open water (e.g. a bed was flooded
		// underfoot), don't trap the player — let them walk straight back out.
		const alreadyInWater = blocked(this.player.x, this.player.y);
		if (!alreadyInWater && blocked(nx, ny)) {
			if (!blocked(nx, this.player.y))
				ny = this.player.y; // slide along the bank
			else if (!blocked(this.player.x, ny)) nx = this.player.x;
			else {
				nx = this.player.x;
				ny = this.player.y;
			}
		}

		if (steering) ({ x: nx, y: ny } = this.walk.limitStep(this.player.x, this.player.y, nx, ny, blocked));

		const moved = Phaser.Math.Distance.Between(this.player.x, this.player.y, nx, ny) > 0.1;
		if (steering) {
			const say = this.walk.stepped(moved, dt * 1000);
			if (say) bridge.emit('toast', { text: say, kind: 'info' });
		}
		this.player.setPosition(nx, ny);
		// Phaser's depth setter calls displayList.queueDepthSort() unconditionally —
		// it does not check whether the value actually changed. Guarding it keeps
		// the scene's ~10k-object display list from being re-sorted on frames where
		// nothing moved.
		const depth = ny + 16;
		if (this.player.depth !== depth) this.player.setDepth(depth);
		this.setWalkAudio(moved);
		this.publishTile();
	}

	/**
	 * The tile under the caretaker's feet, as `data-player-tile="x,y"` (and the
	 * area as `data-player-area`) on the game screen element. Read by the browser
	 * tests, which have no other way to know where the caretaker is standing.
	 * Written only when the tile changes, so it costs one string compare a frame.
	 * Same feet rule as the collision test in handleMovement.
	 */
	private publishTile() {
		const tx = Math.floor(this.player.x / TILE);
		const ty = Math.floor((this.player.y + 8) / TILE);
		const v = `${this.area}|${tx},${ty}`;
		if (v === this.lastTileAttr) return;
		this.lastTileAttr = v;
		const el = this.game.canvas?.closest('.game-screen');
		if (!el) return;
		el.setAttribute('data-player-tile', `${tx},${ty}`);
		el.setAttribute('data-player-area', this.area);
	}

	/** What the controller layer needs from the world each frame: whether an
	 *  object is in hand, and where the caretaker is on the canvas. */
	private publishForPad() {
		bridge.shared.placing = !!(this.placementObjectId || this.movingPlacementId);
		const cam = this.cameras.main;
		const wv = cam.worldView;
		const ps = bridge.shared.playerScreen;
		const x = (this.player.x - wv.x) * cam.zoom;
		const y = (this.player.y - wv.y) * cam.zoom;
		const left = this.player.flipX;
		const aim = this.padAimTile();
		const ax = (aim.x * TILE + TILE / 2 - wv.x) * cam.zoom;
		const ay = (aim.y * TILE + TILE / 2 - wv.y) * cam.zoom;
		if (!ps) bridge.shared.playerScreen = { x, y, facingLeft: left, aimX: ax, aimY: ay };
		else {
			ps.x = x;
			ps.y = y;
			ps.facingLeft = left;
			ps.aimX = ax;
			ps.aimY = ay;
		}
	}

	// The tutorial arrow's world target (see src/ui/TutorialArrow.tsx). Looking
	// one up walks the nodes, animals or terrain, so it is redone a few times a
	// second rather than every frame; turning it into screen space is every frame,
	// so the arrow stays pinned while the camera moves.
	private tutPick = { key: '', at: -Infinity, found: false, wx: 0, wy: 0, lift: 0 };
	/** A pulsing outline on the tile the tutorial means, when it means a kind of
	 *  ground. The arrow alone pointed at the watering can; a Deck tester held the
	 *  can and still couldn't tell which tile was the bed (playtest). */
	private tutTile: Phaser.GameObjects.Graphics | null = null;
	private showTutorialTile(wx: number | null, wy = 0) {
		if (wx === null) {
			this.tutTile?.setVisible(false);
			return;
		}
		if (!this.tutTile || !this.tutTile.scene) {
			this.tutTile = this.add.graphics().setDepth(4);
			const g = this.tutTile;
			g.lineStyle(3, 0xfff1a8, 1).strokeRoundedRect(-TILE / 2 + 2, -TILE / 2 + 2, TILE - 4, TILE - 4, 6);
			g.lineStyle(6, 0xfff1a8, 0.25).strokeRoundedRect(-TILE / 2, -TILE / 2, TILE, TILE, 8);
		}
		const pulse = getPrefs().reduceMotion ? 1 : 0.55 + 0.45 * Math.sin(this.time.now / 260);
		this.tutTile.setPosition(wx, wy).setAlpha(pulse).setVisible(true);
	}
	private publishTutorialPoint() {
		const want = bridge.shared.tutorialWorld;
		if (!want || this.isIndoors) {
			bridge.shared.tutorialPoint = null;
			this.showTutorialTile(null);
			return;
		}
		const now = this.time.now;
		const pick = this.tutPick;
		if (pick.key !== want || now - pick.at > 250) {
			pick.key = want;
			pick.at = now;
			const hit = this.findTutorialTarget(want);
			pick.found = !!hit;
			if (hit) {
				pick.wx = hit.x;
				pick.wy = hit.y;
				pick.lift = hit.lift;
			}
		}
		if (!pick.found) {
			bridge.shared.tutorialPoint = null;
			this.showTutorialTile(null);
			return;
		}
		this.showTutorialTile(want.startsWith('terrain:') || want.startsWith('place:') ? pick.wx : null, pick.wy);
		const cam = this.cameras.main;
		const wv = cam.worldView;
		const x = (pick.wx - wv.x) * cam.zoom;
		const y = (pick.wy - wv.y) * cam.zoom;
		const lift = pick.lift * cam.zoom;
		const tp = bridge.shared.tutorialPoint;
		if (!tp) bridge.shared.tutorialPoint = { x, y, lift };
		else {
			tp.x = x;
			tp.y = y;
			tp.lift = lift;
		}
	}

	/** The nearest thing of a kind, for the tutorial arrow: a ready gathering spot
	 *  ('gather:seeds,fiber'), an animal ('animal:grasshopper') or a kind of
	 *  ground ('terrain:watered'). World coordinates of its middle, and how far
	 *  above that its top is. */
	private findTutorialTarget(want: string): { x: number; y: number; lift: number } | null {
		const [kind, arg = ''] = want.split(':');
		// Just above the thing. Once the caretaker's interact ring lands on it, the
		// ring and its key badge take over and the arrow steps aside (below).
		const BADGE_CLEAR = TILE * 0.55;
		const px = this.player.x;
		const py = this.player.y;
		let best: { x: number; y: number; lift: number } | null = null;
		let bestD = Infinity;
		const consider = (x: number, y: number, lift: number) => {
			const d = (x - px) * (x - px) + (y - py) * (y - py);
			if (d < bestD) {
				bestD = d;
				best = { x, y, lift };
			}
		};
		if (kind === 'gather') {
			const only = arg ? new Set(arg.split(',')) : null;
			for (const node of this.nodes) {
				if (only && !only.has(node.resourceId)) continue;
				if (!this.nodeAvailable(node)) continue;
				consider(node.tx * TILE + TILE / 2, node.ty * TILE + TILE / 2, BADGE_CLEAR);
			}
		} else if (kind === 'animal') {
			for (const obj of this.animals.getChildren()) {
				const img = obj as Phaser.GameObjects.Image;
				if (!img.active || !img.visible || img.getData('animal')?.id !== arg) continue;
				consider(img.x, img.y, img.displayHeight / 2);
			}
		} else if (kind === 'place') {
			// Something is in hand: point at an open tile right beside the caretaker
			// where it would go down. Pointing back at the crafting button while
			// placement mode was already on made a tester think they had to reopen
			// the menu (playtest).
			if (!this.placementObjectId && !this.movingPlacementId) return null;
			const ptx = Math.floor(px / TILE);
			const pty = Math.floor((py + 8) / TILE);
			let hit = false; // the nearest ring with an open tile wins
			for (let r = 1; r <= 3 && !hit; r++) {
				for (let dy = -r; dy <= r; dy++) {
					for (let dx = -r; dx <= r; dx++) {
						if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue; // this ring only
						const tx = ptx + dx;
						const ty = pty + dy;
						if (!this.tileReachable(tx, ty) || !this.canPlaceAt(tx, ty)) continue;
						consider(tx * TILE + TILE / 2, ty * TILE + TILE / 2, BADGE_CLEAR);
						hit = true;
					}
				}
			}
		} else if (kind === 'terrain') {
			for (const tt of bridge.shared.state?.terrain || []) {
				if (tt.area !== this.area || tt.type !== arg) continue;
				// A bed with something growing in it can't be planted again or flooded.
				if (this.placementsAt(tt.x, tt.y).length) continue;
				consider(tt.x * TILE + TILE / 2, tt.y * TILE + TILE / 2, BADGE_CLEAR);
			}
		}
		// The interact ring and key badge are on it now: they say "press here" more
		// clearly than an arrow stacked on top of them would.
		const b = best as { x: number; y: number } | null;
		if (b && this.lastFocusSource === 'near' && this.lastFocusX === b.x && this.lastFocusY === b.y) return null;
		return best;
	}

	/** The tile a controller's actions land on (see padAim). */
	private padAimTile() {
		return {
			x: Math.floor(this.player.x / TILE) + this.padAim.x,
			y: Math.floor((this.player.y + 8) / TILE) + this.padAim.y,
		};
	}

	/** The nearest animal close enough to meet with A, when nothing else is in
	 *  reach. With a mouse you click an animal; a controller walks up to it. */
	private padNearbyAnimal(): Phaser.GameObjects.Image | null {
		if (!(this.animals as any)?.scene) return null;
		let best: Phaser.GameObjects.Image | null = null;
		let bestD = TILE * 2.5;
		for (const child of this.animals.getChildren()) {
			const img = child as Phaser.GameObjects.Image;
			if (!img.getData('animal') || !img.visible || img.listenerCount('pointerdown') === 0) continue;
			const d = Phaser.Math.Distance.Between(img.x, img.y, this.player.x, this.player.y);
			if (d < bestD) {
				bestD = d;
				best = img;
			}
		}
		return best;
	}

	private handleGhost() {
		if (!this.ghost || (!this.placementObjectId && !this.movingPlacementId)) return;
		const pointer = this.input.activePointer;
		const tx = Math.floor(pointer.worldX / TILE);
		const ty = Math.floor(pointer.worldY / TILE);
		const ignore = this.movingPlacementId || undefined;
		const spot = this.placeTarget(tx, ty, ignore);
		this.ghost.setPosition(spot.x * TILE + 16, spot.y * TILE + 16);
		const ok = this.canPlaceAt(tx, ty, false, ignore);
		// setTexture re-resolves the texture, the frame and the display origin. The
		// answer changes only when the pointer crosses between a legal and an
		// illegal tile, so compare the key first.
		const ghostImg = (this.ghost as any).frame as Phaser.GameObjects.Image;
		const ghostKey = ok ? 'ghost-ok' : 'ghost-bad';
		if (ghostImg.texture.key !== ghostKey) ghostImg.setTexture(ghostKey);
	}

	private nearestInteractable(): Interactable | null {
		let best: Interactable | null = null;
		// generous reach so E grabs what you're clearly standing near (was 68)
		let bestD2 = 90 * 90;
		const px = this.player.x;
		const py = this.player.y;
		// Distance first, availability second. available() hits the node-state map,
		// and ~95% of interactables are out of reach on any given frame, so testing
		// it first meant paying for every node in the area 60 times a second.
		// Squared distance also drops a Math.sqrt per interactable per frame.
		for (const it of this.interactables) {
			const dx = px - it.x;
			const dy = py - it.y;
			const d2 = dx * dx + dy * dy;
			if (d2 >= bestD2) continue;
			if (it.available && !it.available()) continue;
			best = it;
			bestD2 = d2;
		}
		const dog = this.dogWalker?.nearest(px, py, Math.sqrt(bestD2));
		if (dog) {
			const name = dog.name;
			this.dogIt = {
				key: `dog:${dog.biome}`,
				x: dog.x,
				y: dog.y,
				get label() {
					return t(dog.companion ? 'game.label.dogFollowing' : 'game.label.dog', { name });
				},
				action: () => this.petDog(dog.biome),
				holdAction: () => this.toggleFollow(dog.biome),
			};
			return this.dogIt;
		}
		return best;
	}

	private handleInteraction() {
		const terraforming = this.terraformAction();
		const busy = this.placementObjectId || this.movingPlacementId;
		// E/Space interactions stay available while terraforming — only clicks shape
		// the ground, so holding the shovel/can no longer locks you out of chests and beds
		//
		// On a controller A does nearly everything, so the tool decides what it
		// means: holding the shovel, the can or the paint (or an object to place),
		// A works the marked tile, and things nearby don't light up for it.
		const padTool = getInputMode() === 'pad' && (!!terraforming || this.activeTool === 'paint');
		const near = busy || padTool ? null : this.nearestInteractable();
		// Nothing else in reach: the interact key meets the animal beside you, on
		// a keyboard as well as a controller. It used to be controller-only, so on
		// a keyboard the only way to observe was to click a small moving sprite.
		const meetAnimal = !near && !busy && !padTool && !this.sitting && !this.sleeping ? this.padNearbyAnimal() : null;
		// Prefer the thing you're standing beside; otherwise light up whatever the
		// pointer is hovering, so it's clear what a click would act on.
		const hovered = this.hoveredIt && this.hoveredIt.available && !this.hoveredIt.available() ? null : this.hoveredIt;
		const focus = near || (busy || terraforming ? null : hovered);
		const focusSource: 'near' | 'hover' | null = near ? 'near' : focus ? 'hover' : null;

		// Fire exactly once when the ring lands on a new target (or clears), so
		// callers can react (for example: contextual UI) without getting spammed
		// every frame. The hover SFX is reserved for true "in range" focus only.
		// Was a template literal rebuilt every frame purely to detect change. Same
		// comparison, four scalar reads, no allocation.
		// Something that moves (a dog) is the same target wherever it walks.
		const fx = focus ? (focus.key ? 0 : focus.x) : Infinity;
		const fy = focus ? (focus.key ? 0 : focus.y) : Infinity;
		const flabel = focus ? (focus.key ? `${focus.key}|${focus.label}` : focus.label) : null;
		const targetChanged = fx !== this.lastFocusX || fy !== this.lastFocusY || flabel !== this.lastFocusLabel;
		if (targetChanged || focusSource !== this.lastFocusSource) {
			this.lastFocusX = fx;
			this.lastFocusY = fy;
			this.lastFocusLabel = flabel;
			this.lastFocusSource = focusSource;
			if (focus && focusSource) {
				bridge.emit('interactable-hover', {
					x: focus.x,
					y: focus.y,
					label: focus.label,
					source: focusSource,
				});
				if (this.hasFocusHistory && targetChanged && focusSource === 'near') {
					bridge.emit('audio-sfx', { id: 'hover' });
				}
				this.hasFocusHistory = true;
			} else {
				bridge.emit('interactable-hover-clear');
			}
		}

		// Walked up to a locked gate → post what's still needed to the corner feed,
		// but only when the remaining list actually CHANGES (not on every approach),
		// so repeatedly walking up to the same gate doesn't spam the feed.
		// liveLabel() rebuilds the whole "what you still need" sentence — several
		// linear scans over biomes/habitat objects plus a handful of i18n
		// interpolations — and the result is byte-identical almost every frame.
		// A requirements line does not need to be recomputed at 60Hz.
		if (near?.liveLabel && this.frameTime - this.lastGateCheckAt >= 250) {
			this.lastGateCheckAt = this.frameTime;
			const info = near.liveLabel();
			if (info !== this.lastGateInfo) {
				this.lastGateInfo = info;
				bridge.emit('gate-info', { text: info });
			}
		}

		// Pulsing highlight on whatever you can interact with right now — but never
		// while the caretaker is settled. Sitting draws them at the seat's own
		// position, so the ring the seat put on the ground ends up centred on the
		// person sitting in it, with the key badge floating over their head: the
		// game pointing at you to tell you that you are there. The key still works
		// (that is how you get up again) and the bottom bar still says so; it is
		// only the ring and badge that go. Sleeping is the same picture for the
		// same reason.
		if ((focus || meetAnimal) && !this.sitting && !this.sleeping && getPrefs().interactHint !== false) {
			if (!this.highlight.visible) {
				this.highlight.setVisible(true);
				this.syncRingPulse(); // the pulse only ticks while the ring is on screen
			}
			// The ring follows the animal as it wanders.
			if (focus) this.highlight.setPosition(focus.x, focus.y + 2);
			else this.highlight.setPosition(meetAnimal!.x, meetAnimal!.y + 2);
			const verb = focus ? focus.verb || '' : t('game.verb.observe');
			if (this.interactVerb && this.interactVerb.text !== verb) {
				this.interactVerb.setText(verb).setVisible(!!verb);
			}
		} else if (this.highlight.visible) {
			// The common case is "nothing in range", which used to re-assert
			// visible=false on every single frame for the whole session.
			this.highlight.setVisible(false);
			this.syncRingPulse();
		}

		// terraform tile cursor under the pointer
		if (terraforming) {
			const pointer = this.input.activePointer;
			const tx = Math.floor(pointer.worldX / TILE);
			const ty = Math.floor(pointer.worldY / TILE);
			const ok = this.tileReachable(tx, ty);
			if (!this.tileCursor.visible) this.tileCursor.setVisible(true);
			this.tileCursor.setPosition(tx * TILE + 16, ty * TILE + 16);
			const cursorKey = ok ? 'ghost-ok' : 'ghost-bad';
			if (this.tileCursor.texture.key !== cursorKey) this.tileCursor.setTexture(cursorKey);
		} else if (getInputMode() === 'pad' && !busy) {
			// On a controller, mark the aim tile whenever there is something on it
			// to act on, so R2 never fires at a spot you can't see.
			const aim = this.padAimTile();
			const has = this.placementsAt(aim.x, aim.y).length > 0;
			if (has !== this.tileCursor.visible) this.tileCursor.setVisible(has);
			if (has) {
				this.tileCursor.setPosition(aim.x * TILE + 16, aim.y * TILE + 16);
				if (this.tileCursor.texture.key !== 'ghost-ok') this.tileCursor.setTexture('ghost-ok');
			}
		} else if (this.tileCursor.visible) {
			this.tileCursor.setVisible(false);
		}

		const onPad = getInputMode() === 'pad';
		const verb = this.isTouch && !onPad ? t('game.prompt.tap') : this.interactHintKey();
		const clickVerb = this.isTouch ? t('game.prompt.tap') : t('game.prompt.click');
		const rotHint = onPad
			? this.activeRotatable()
				? t('game.prompt.rotateHintPad', { key: `${padCap('LEFT')}${padCap('RIGHT')}` })
				: ''
			: !this.isTouch && this.activeRotatable()
				? t('game.prompt.rotateHint')
				: '';
		const cancelHint = onPad
			? t('game.prompt.padCancel', { key: padCap('B') })
			: this.isTouch
				? ''
				: t('game.prompt.escCancel');
		const stopHint = onPad
			? t('game.prompt.padStopPlacing', { key: padCap('B') })
			: this.isTouch
				? ''
				: t('game.prompt.escStopPlacing');
		// A locked gate's detailed "what's still needed" text goes to the corner feed
		// (see gate-info below), not this narrow bar — here it just shows its short
		// "read the trail sign" label like any other interactable.
		const padAnimal = meetAnimal;
		const padAnimalDef = padAnimal?.getData('animal');
		// Nothing to walk up to: A opens whatever stands on the marked tile.
		const aimTile = onPad ? this.padAimTile() : null;
		const padItem =
			aimTile && !near && !padAnimal && !busy && !padTool ? this.placementsAt(aimTile.x, aimTile.y)[0] : undefined;
		const padItemDef = padItem ? bridge.shared.data?.habitatObjects.find((o) => o.id === padItem.objectId) : undefined;
		const nearMain = near
			? t('game.prompt.near', { verb, label: near.label })
			: padAnimalDef
				? t('game.prompt.padAnimal', {
						verb,
						name: content('animal', padAnimalDef.id, 'name', padAnimalDef.name || padAnimalDef.id),
					})
				: padItem
					? t('game.prompt.near', {
							verb,
							label: content('habitatObject', padItem.objectId, 'name', padItemDef?.name || padItem.objectId),
						})
					: '';
		const padToolPrompt = padTool
			? t(
					terraforming === 'dig'
						? 'game.prompt.padDig'
						: terraforming === 'water'
							? 'game.prompt.padWater'
							: 'game.prompt.padPaint',
					{ verb },
				)
			: '';
		// Selecting the shovel or watering can used to prepend an explanation of the
		// tool ("Shovel — click ground to dig a bed…"). The toolbelt already names the
		// selected tool and its tooltip explains it, so the bar restated it on every
		// frame the tool was held — and pushed the actual interaction prompt to the far
		// end of a long line. This bar is only for what the interact key will do.
		const prompt = this.movingPlacementId
			? (onPad ? t('game.prompt.padMove', { verb }) : t('game.prompt.moveTile', { verb: clickVerb })) +
				rotHint +
				cancelHint
			: this.placementObjectId
				? (onPad ? t('game.prompt.padPlace', { verb }) : t('game.prompt.placeTile', { verb: clickVerb })) +
					rotHint +
					stopHint
				: padTool
					? padToolPrompt
					: nearMain;
		if (prompt !== this.lastPrompt) {
			this.lastPrompt = prompt;
			bridge.emit('prompt', prompt);
		}
		let interactPressed = this.padInteract;
		this.padInteract = false;
		for (const key of this.moveKeys.interact) {
			if (Phaser.Input.Keyboard.JustDown(key)) interactPressed = true;
		}
		// A press on something that can also be held (a dog) waits for its release
		// or for DOG_HOLD_MS: a tap pets, a hold opens its menu (stepPress).
		if (this.holdIt || (interactPressed && near?.holdAction && !(onPad && (busy || padTool)))) {
			const r = stepPress(this.holdIt ? { target: this.holdIt, at: this.holdAt } : null, {
				pressed: interactPressed,
				down: this.padInteractHeld || this.moveKeys.interact.some((k) => k.isDown),
				now: this.frameTime,
				target: near,
				holdable: true,
				holdMs: DOG_HOLD_MS,
			});
			this.walk.cancel(); // you stopped for the dog
			this.holdIt = r.pending?.target ?? null;
			this.holdAt = r.pending?.at ?? 0;
			if (r.fire === 'tap') r.target?.action();
			if (r.fire === 'hold') r.target?.holdAction?.();
			return;
		}
		if (!interactPressed) return;
		// Using what is beside you replaces what you were on your way to do.
		if (near || padAnimal) this.walk.cancel();
		// A on a controller with a tool or an object in hand, or aimed at a placed
		// item: the controller layer clicks the marked tile, the same path a mouse
		// click takes (place, dig, water, paint, open the item's menu).
		if (onPad && (busy || padTool)) bridge.emit('pad-aim-click');
		else if (near) near.action();
		else if (padAnimal)
			padAnimal.emit('pointerdown'); // the same handler a click runs
		else if (padItem) bridge.emit('pad-aim-click');
	}

	private syncPosition(dt: number) {
		this.moveAccum += dt;
		if (this.moveAccum < this.syncEverySec) return;
		this.moveAccum = 0;
		this.flushPosition();
	}

	/**
	 * Save the player's position now, if it has actually moved since the last save.
	 *
	 * Pulled out of syncPosition so the tab going away can force one. Without it,
	 * lengthening the web sync window would lose up to that many seconds of walking
	 * every time someone closed the tab mid-stride — with it, a clean close (tab
	 * closed, navigated away, switched apps) lands the current position and the
	 * longer window only costs anything in a hard crash.
	 *
	 * The >0.5 tile guard stays: standing still must not generate saves, which is
	 * what makes it safe to call this on every hide.
	 */
	private flushPosition() {
		const tx = this.player.x / TILE;
		const ty = this.player.y / TILE;
		if (Math.abs(tx - this.lastSynced.x) > 0.5 || Math.abs(ty - this.lastSynced.y) > 0.5) {
			this.lastSynced = { x: tx, y: ty };
			bridge.emit('player-moved', { x: tx, y: ty });
		}
	}
}
