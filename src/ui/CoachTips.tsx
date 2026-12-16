import { useEffect, useRef, useState } from 'react';
import { useGame } from '../state';
import { useI18n } from '../i18n/react';
import { Icon } from './icons';
import { keyVars, tutorialActive, tutorialOwnsPanel } from './Tutorial';
import { bridge } from '../game/bridge';
import { hasKey } from '../i18n';
import { padVars, usePadState } from '../gamepad/glyphs';
import { isTouchDevice } from './MobileControls';
import { usePrefs } from '../prefs';

// ── Contextual hints ──────────────────────────────────────────────────────────
// The first time a player opens each menu (or steps into their home), a short
// explanation of what it's for appears as a slim banner at the top of the screen
// — visible right there over the open menu, so they understand it while they're
// looking at it — and is ALSO dropped into the activity feed (notable), so it
// stays there to scroll back to. Each hint fires once ever (localStorage), so the
// guidance never repeats or nags. A hint is tied to whatever it describes and
// goes when that does: a menu hint clears when its menu closes, an area hint when
// you walk out of the area. Either way it also fades out on its own once there
// has been time to read it (see the timer above the render).

// Which menus explain themselves on first open. Keys resolve to panels.coach.<key>
// (a single short sentence); the icon matches the menu's own button.
const PANEL_HINTS: Record<string, { icon: string; key: string }> = {
	journal: { icon: 'journal', key: 'journal' },
	achievements: { icon: 'star', key: 'achievements' },
	feed: { icon: 'chat', key: 'feed' },
	inventory: { icon: 'basket', key: 'inventory' },
	crafting: { icon: 'hammer', key: 'crafting' },
	tools: { icon: 'tools', key: 'tools' },
	goals: { icon: 'target', key: 'goals' },
	biomes: { icon: 'map', key: 'biomes' },
	weather: { icon: 'cloud', key: 'weather' },
	settings: { icon: 'gear', key: 'settings' },
};

const SEEN_KEY = 'wild-willows:coach-seen';
function loadSeen(): Set<string> {
	try {
		return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'));
	} catch {
		return new Set();
	}
}
function persistSeen(seen: Set<string>) {
	try {
		localStorage.setItem(SEEN_KEY, JSON.stringify([...seen]));
	} catch {
		/* ignore */
	}
}

/** Set while a banner is up; App's Escape chain calls it through
 *  dismissCoachTip(). A module-level hook rather than game state because the
 *  banner is entirely CoachTips' business — App only needs to know whether
 *  there was one to close. */
let dismissCurrent: (() => boolean) | null = null;

/** Dismiss the coach banner if one is showing. Returns true if it did, so a
 *  caller working down a close chain knows the keypress was spent. */
export function dismissCoachTip(): boolean {
	return dismissCurrent ? dismissCurrent() : false;
}

interface Active {
	id: string;
	icon: string;
	key: string;
	/** The panel this hint belongs to; the banner auto-clears when it closes.
	 *  null for hints that aren't about a menu. */
	panelTie: string | null;
	/** The area this hint belongs to; the banner auto-clears when you walk out of
	 *  it. null for hints that aren't about a place. A hint explains whatever you
	 *  are currently looking at, so it should outlive neither the menu nor the
	 *  place it describes — it used to sit there until dismissed, which meant a
	 *  note about your home followed you around the whole preserve. */
	areaTie: string | null;
	/** Set on a moment tip: its text, already worded for the input in hand. */
	text?: string;
}

// ── Moment tips ───────────────────────────────────────────────────────────────
// One line each, raised at the moment it is useful rather than up front. A Quick
// Start save has no tutorial, so these do its teaching: how to gather the first
// time the world loads, how to craft once there is enough to, how to place once
// something is crafted. The last three catch the spots playtesters got stuck on
// (habitat placed but no animal coming, a planting that looks like it vanished,
// a pond nobody could figure out) and are raised for every save once the
// tutorial is out of the way. Copy lives in panels.coach.moment.<id>, with
// `.pad` and `.touch` versions where the wording names an input.
const MOMENT_ICONS: Record<string, string> = {
	start: 'walk',
	craft: 'hammer',
	place: 'pin',
	needs: 'journal',
	seedling: 'leaf',
	pond: 'drop',
};
// Habitat pieces placed without a new animal turning up before the journal tip.
const STUCK_PLACEMENTS = 3;
// What a Grass Patch takes; the craft tip waits until the basket holds both.
const FIRST_RECIPE_MATS = ['seeds', 'fiber'];
const sum = (o: Record<string, number> | undefined) => Object.values(o || {}).reduce((a, b) => a + (b || 0), 0);

export function CoachTips() {
	const { state, data, panel, pushLog } = useGame();
	const { t } = useI18n();
	const onPad = usePadState().mode === 'pad';
	usePrefs(); // key names follow the player's bindings
	const touch = isTouchDevice();
	// A moment tip's copy for the input in hand, the same way the tutorial does it.
	const momentText = (id: string): string => {
		const base = `panels.coach.moment.${id}`;
		if (onPad && hasKey(`${base}.pad`)) return t(`${base}.pad`, padVars(t));
		if (touch && hasKey(`${base}.touch`)) return t(`${base}.touch`);
		return t(`${base}.text`, keyVars(t));
	};
	const seenRef = useRef<Set<string>>(loadSeen());
	const [active, setActive] = useState<Active | null>(null);

	// Show a hint once: mark it seen, log it to the feed, and raise the banner.
	const fireRef = useRef<(a: Active) => void>(() => {});
	fireRef.current = (a: Active) => {
		if (seenRef.current.has(a.id)) return;
		seenRef.current.add(a.id);
		persistSeen(seenRef.current);
		pushLog(a.icon, `${t('panels.coach.label')} · ${a.text ?? t(`panels.coach.${a.key}`)}`, true);
		setActive(a);
	};

	// First time each menu opens → raise its banner.
	useEffect(() => {
		// The tutorial is walking the player through this very menu and has its own
		// line above it; this tip waits for a later visit rather than talking over it.
		if (tutorialOwnsPanel(bridge.shared.state, panel)) return;
		if (panel && PANEL_HINTS[panel]) {
			const h = PANEL_HINTS[panel];
			fireRef.current({ id: `panel:${panel}`, icon: h.icon, key: h.key, panelTie: panel, areaTie: null });
		}
	}, [panel]);

	// A menu-tied banner clears when that menu closes or another opens.
	useEffect(() => {
		setActive((a) => (a && a.panelTie && a.panelTie !== panel ? null : a));
	}, [panel]);

	// First time you step into your home — and it goes when you step back out.
	const area = state?.player?.area;
	useEffect(() => {
		if (area === 'home') fireRef.current({ id: 'home', icon: 'home', key: 'home', panelTie: null, areaTie: 'home' });
	}, [area]);

	// An area-tied banner clears when you leave that area, the same way a menu-tied
	// one clears when its menu closes.
	useEffect(() => {
		setActive((a) => (a && a.areaTie && a.areaTie !== area ? null : a));
	}, [area]);

	// ── Moment tips (see MOMENT_ICONS above) ──
	const moment = (id: string, ties: { panelTie?: string | null; areaTie?: string | null } = {}) =>
		fireRef.current({
			id: `moment:${id}`,
			icon: MOMENT_ICONS[id],
			key: `moment.${id}`,
			panelTie: ties.panelTie ?? null,
			areaTie: ties.areaTie ?? null,
			text: momentText(id),
		});
	const player = state?.player;
	const quick = player?.onboarding === 'quick';
	const tutorialRunning = tutorialActive(state);
	// Tips that some action should take down when it happens (the gather line
	// once something is gathered, the craft line once crafting opens, and so on).
	const clearMoment = (id: string) => setActive((a) => (a?.id === `moment:${id}` ? null : a));

	// Quick Start: how to gather, shortly after the world first appears.
	useEffect(() => {
		if (!quick || tutorialRunning || player?.area !== 'meadow') return;
		// A new save starts with a little water and a flower in the basket, so the
		// question is whether they've gathered from the land yet, not whether the
		// basket is empty.
		const gathered = FIRST_RECIPE_MATS.some((m) => (player?.inventory?.[m] || 0) > 0);
		if (gathered || sum(player?.craftedEver) > 0) return;
		const id = window.setTimeout(() => moment('start'), 1200);
		return () => window.clearTimeout(id);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [quick, tutorialRunning, !!player]);
	useEffect(() => bridge.on('collected', () => clearMoment('start')), []);

	// Quick Start: enough for a first craft, and nothing crafted yet.
	const inv = player?.inventory;
	const canFirstCraft = FIRST_RECIPE_MATS.every((m) => (inv?.[m] || 0) > 0);
	const craftedAny = sum(player?.craftedEver) > 0;
	useEffect(() => {
		if (quick && !tutorialRunning && canFirstCraft && !craftedAny && !panel) moment('craft');
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [quick, tutorialRunning, canFirstCraft, craftedAny, panel]);
	useEffect(() => {
		if (panel === 'crafting') clearMoment('craft');
	}, [panel]);

	// Quick Start: something is crafted, crafting is closed, and nothing has been
	// put down yet. Tied to the crafting menu NOT being open, so it waits for the
	// player to come out of it and clears when they go back in to place.
	const objects = data?.habitatObjects;
	const isHabitat = (id: string) => {
		const def = objects?.find((o) => o.id === id);
		return !!def && def.healthValue > 0 && !def.isChest && def.placement !== 'indoor';
	};
	const holdingHabitat = Object.entries(player?.craftedItems || {}).some(([id, n]) => (n || 0) > 0 && isHabitat(id));
	const placedHabitat = Object.entries(player?.standing?.placed || {}).some(([id, n]) => (n || 0) > 0 && isHabitat(id));
	useEffect(() => {
		if (quick && !tutorialRunning && holdingHabitat && !placedHabitat && !panel && player?.area !== 'home')
			moment('place');
		if (placedHabitat || panel === 'crafting') clearMoment('place');
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [quick, tutorialRunning, holdingHabitat, placedHabitat, panel]);

	// Everyone, once the tutorial is done: habitat keeps going down and no new
	// animal comes. That means a need is unmet, and the journal says which.
	const returned = state?.discoveries?.length ?? 0;
	const sinceReturn = useRef(0);
	useEffect(() => {
		sinceReturn.current = 0;
	}, [returned]);
	useEffect(
		() =>
			bridge.on('place-at', (p: any) => {
				if (tutorialActive(bridge.shared.state) || !isHabitat(p?.objectId)) return;
				sinceReturn.current += 1;
				if (sinceReturn.current >= STUCK_PLACEMENTS) moment('needs');
			}),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[objects, onPad, touch],
	);
	useEffect(() => {
		if (panel === 'journal') clearMoment('needs');
	}, [panel]);

	// Everyone, once the tutorial is done: the first planting. A fresh seedling is
	// small enough that playtesters thought it had disappeared.
	const planted = sum(player?.standing?.planted);
	const plantedSeen = useRef<number | null>(null);
	useEffect(() => {
		if (!player) return;
		if (plantedSeen.current === null) {
			plantedSeen.current = planted; // what the save loaded with is not news
			return;
		}
		if (planted > plantedSeen.current && !tutorialRunning) moment('seedling');
		plantedSeen.current = planted;
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [planted, !!player]);

	// Everyone, once the tutorial is done: several watered beds and no water yet.
	const terrain = state?.terrain;
	const watered = terrain?.filter((tt: any) => tt.type === 'watered').length || 0;
	const flooded = terrain?.some((tt: any) => tt.type === 'water') || false;
	useEffect(() => {
		if (!tutorialRunning && watered >= 3 && !flooded) moment('pond');
		if (flooded) clearMoment('pond');
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [tutorialRunning, watered, flooded]);

	// Esc is handled by App's close chain rather than a listener of our own. It
	// used to be one here, which meant a single press ran BOTH: the banner went
	// away and the menu underneath closed with it — so there was no way to dismiss
	// a menu's own hint and keep reading that menu. Registering with the chain
	// makes one press do one thing, hint first, menu second.
	// A tip that is not about the menu on screen waits behind it: a moment tip or
	// a home tip used to stay up over any menu opened after it, on top of the
	// menu's own text and buttons (playtest: the gathering tip sat across the
	// Meadow Ecology Center's introduction). Hidden, not cleared, so it comes back
	// when the menu closes, and its clock stops while it waits (below).
	const covered = !!active && !!panel && active.panelTie !== panel;
	const coveredRef = useRef(covered);
	coveredRef.current = covered;

	useEffect(() => {
		// Escape goes to the menu while the tip is waiting behind it.
		dismissCurrent =
			active && !covered
				? () => {
						setActive(null);
						return true;
					}
				: null;
		return () => {
			dismissCurrent = null;
		};
	}, [active, covered]);

	// Tips go away on their own after enough time to read them: about 5 seconds
	// plus a beat per word, capped. They're also in the activity feed, so nothing
	// is lost. The clock pauses while the pointer is on the banner, so a player who
	// is still reading isn't cut off.
	const hovering = useRef(false);
	useEffect(() => {
		if (!active) return;
		const text = active.text ?? t(`panels.coach.${active.key}`);
		const words = text.split(/\s+/).length;
		const ms = Math.min(15000, 5000 + words * 250);
		let id = 0;
		const arm = () => {
			id = window.setTimeout(() => {
				if (hovering.current || coveredRef.current) arm();
				else setActive((a) => (a === active ? null : a));
			}, ms);
		};
		arm();
		return () => window.clearTimeout(id);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [active]);

	if (!active || covered) return null;

	return (
		// A moment tip is about the world, so it sits low, just above the toolbelt
		// near the caretaker; a menu tip stays up top, over the menu it explains.
		<div
			className={`coach-banner${active.text ? ' coach-banner-moment' : ''}`}
			role="status"
			onMouseEnter={() => {
				hovering.current = true;
			}}
			onMouseLeave={() => {
				hovering.current = false;
			}}
		>
			<div className="coach-banner-icon">
				<Icon name={active.icon} size={18} />
			</div>
			<div className="coach-banner-text">
				<b>{t('panels.coach.label')}</b> {active.text ?? t(`panels.coach.${active.key}`)}
			</div>
			<button className="coach-banner-close" onClick={() => setActive(null)} aria-label={t('panels.common.close')}>
				<Icon name="close" size={14} />
			</button>
		</div>
	);
}
