import { useEffect, useRef, useState } from 'react';
import { api, forgetSave, getTransport, exportActiveSolo } from '../api';
import { hatPalette } from '../color';
import { sendFeedback } from '../feedback';
import { DEMO } from '../demo';
import { bridge } from '../game/bridge';
import { useGame } from '../state';
import { hasKey, LOCALE_NAMES, chooseLocale, dateLocale } from '../i18n';
import { useI18n } from '../i18n/react';
import {
	usePrefs,
	setPrefs,
	useResolvedTheme,
	FONT_CHOICES,
	GRAPHICS_QUALITIES,
	FRAME_CAPS,
	type TextScale,
	type ColorblindMode,
	type FontChoice,
	type ThemeChoice,
	type GraphicsQuality,
} from '../prefs';
import {
	BIND_ACTIONS,
	getBindings,
	setBinding,
	resetBindings,
	tokenFromEvent,
	keyLabel,
	type BindCategory,
} from '../keybindings';
import type { Appearance, AppearanceOptions } from '../types';
import { CharacterPreview, Icon } from './icons';
import { PadControls } from './PadControls';
import { confirmAsync } from './ConfirmDialog';
import { usePadState } from '../gamepad/glyphs';

/**
 * One roll of the dice — a fully random appearance from the available options.
 * Hats usually keep their classic colors; sometimes the roll re-tints them.
 */
export function randomizeAppearance(opts: AppearanceOptions | undefined, current: Appearance): Appearance {
	if (!opts) return current;
	const pick = <T,>(arr: T[] | undefined): T | undefined =>
		arr && arr.length ? arr[Math.floor(Math.random() * arr.length)] : undefined;
	const hat = pick(opts.hats) ?? current.hat;
	return {
		skin: pick(opts.skins) ?? current.skin,
		hair: pick(opts.hair) ?? current.hair,
		outfit: pick(opts.outfits) ?? current.outfit,
		hat,
		hatColor: hat !== 'none' && Math.random() < 0.35 ? (pick(opts.hatColors) ?? null) : null,
		hairstyle: pick(opts.hairstyles) ?? current.hairstyle,
		beard: pick(opts.beards) ?? current.beard ?? 'none',
		body: pick(opts.bodies) ?? current.body,
	};
}

/**
 * The look the New Game creator opens on. Nobody should meet the same default
 * character every time, so skin, hair color, hairstyle, build, outfit — and a
 * beard roughly a third of the time — are all rolled fresh. Only the hat is
 * held at its default ('none'), so the first preview reads clearly and picking
 * a hat still feels like a deliberate choice.
 */
export function randomStartingAppearance(opts: AppearanceOptions | undefined, current: Appearance): Appearance {
	if (!opts) return current;
	const pick = <T,>(arr: T[] | undefined): T | undefined =>
		arr && arr.length ? arr[Math.floor(Math.random() * arr.length)] : undefined;
	return {
		...current,
		skin: pick(opts.skins) ?? current.skin,
		hair: pick(opts.hair) ?? current.hair,
		outfit: pick(opts.outfits) ?? current.outfit,
		hairstyle: pick(opts.hairstyles) ?? current.hairstyle,
		body: pick(opts.bodies) ?? current.body,
		beard: Math.random() < 0.3 ? 'beard' : 'none',
	};
}

/**
 * How many colour swatches the SETTINGS editor shows per row.
 *
 * Settings renders these rows beside the character preview (see
 * AppearanceEditor), which spends ~100px of width the New Game creator doesn't.
 * At the catalog's 17 colours that pushed three swatches AND the eyedropper onto
 * a second line, leaving a ragged orphan row under Skin, Hair and Outfit. 13
 * plus the eyedropper fits on one line. The creator is unconstrained and still
 * shows all 17.
 */
const SETTINGS_SWATCHES = 13;

/**
 * Evenly spaced subset of `list`, endpoints included — NOT the first `max`.
 * Truncating would have cut the tail off every palette, which on SKIN_TONES
 * means deleting the four deepest tones; sampling keeps each palette's full
 * range and just coarsens it. Nothing is lost outright either way: every colour
 * in the catalog is still reachable through the row's eyedropper.
 */
function thinSwatches(list: string[], max: number | undefined, current: string): string[] {
	if (!max || list.length <= max || max < 2) return list;
	const kept = Array.from({ length: max }, (_, i) => list[Math.round((i * (list.length - 1)) / (max - 1))]);
	// The player's saved colour may be one of the ones just dropped. Swap it back
	// in over its nearest kept neighbour rather than render a row with nothing
	// selected, which reads as "my colour is gone".
	if (current && list.includes(current) && !kept.includes(current)) {
		const at = list.indexOf(current);
		let nearest = 0;
		for (let i = 1; i < kept.length; i++) {
			if (Math.abs(list.indexOf(kept[i]) - at) < Math.abs(list.indexOf(kept[nearest]) - at)) nearest = i;
		}
		kept[nearest] = current;
	}
	return kept;
}

/**
 * The appearance option rows (Skin/Hair/Style/Beard/Build/Outfit/Hat/Hat
 * color). Shared by the Settings editor below AND the New Game creator in
 * Welcome.tsx, so new looks only need adding once.
 *
 * `maxSwatches` caps the COLOUR rows only (skin/hair/outfit) — the style, hat
 * and build rows are labelled chips that already wrap tidily. Omit it for the
 * full palette.
 */
export function AppearanceRows({
	value,
	onChange,
	maxSwatches,
}: {
	value: Appearance;
	onChange: (a: Appearance) => void;
	maxSwatches?: number;
}) {
	const { data } = useGame();
	const { t } = useI18n();
	const opts = data?.appearanceOptions;
	// Option labels live in the catalog (app.appearance.<group>.<id>); unknown
	// ids (newer data than this client) fall back to the raw id, as before.
	const optLabel = (group: string, id: string) => {
		const k = `app.appearance.${group}.${id}`;
		return hasKey(k) ? t(k) : id;
	};
	const set = (patch: Partial<Appearance>) => onChange({ ...value, ...patch });

	return (
		<>
			<div className="swatch-row">
				<span className="swatch-label">{t('app.appearance.skin')}</span>
				{thinSwatches(opts?.skins || [], maxSwatches, value.skin).map((c) => (
					<button
						type="button"
						key={c}
						className={`swatch-btn ${value.skin === c ? 'sel' : ''}`}
						style={{ background: c }}
						onClick={() => set({ skin: c })}
						aria-label={t('app.appearance.skinAria', { color: c })}
					/>
				))}
				<label className="swatch-pick" title={t('app.appearance.pickSkin')}>
					<Icon name="eyedropper" size={14} />
					<input
						type="color"
						value={value.skin}
						onChange={(e) => set({ skin: e.target.value })}
						aria-label={t('app.appearance.customSkin')}
					/>
				</label>
			</div>
			<div className="swatch-row">
				<span className="swatch-label">{t('app.appearance.hair')}</span>
				{thinSwatches(opts?.hair || [], maxSwatches, value.hair).map((c) => (
					<button
						type="button"
						key={c}
						className={`swatch-btn ${value.hair === c ? 'sel' : ''}`}
						style={{ background: c }}
						onClick={() => set({ hair: c })}
						aria-label={t('app.appearance.hairAria', { color: c })}
					/>
				))}
				<label className="swatch-pick" title={t('app.appearance.pickHair')}>
					<Icon name="eyedropper" size={14} />
					<input
						type="color"
						value={value.hair}
						onChange={(e) => set({ hair: e.target.value })}
						aria-label={t('app.appearance.customHair')}
					/>
				</label>
			</div>
			<div className="swatch-row">
				<span className="swatch-label">{t('app.appearance.style')}</span>
				{(opts?.hairstyles || []).map((h) => (
					<button
						type="button"
						key={h}
						className={`hat-btn ${value.hairstyle === h ? 'sel' : ''}`}
						onClick={() => set({ hairstyle: h })}
					>
						{optLabel('hairstyleLabel', h)}
					</button>
				))}
			</div>
			{/* Build and Beard are two chips each — they share one row rather than
			    burning two nearly-empty lines. */}
			<div className="swatch-row">
				<span className="swatch-label">{t('app.appearance.build')}</span>
				{(opts?.bodies || []).map((b) => (
					<button
						type="button"
						key={b}
						className={`hat-btn ${value.body === b ? 'sel' : ''}`}
						onClick={() => set({ body: b })}
					>
						{optLabel('bodyLabel', b)}
					</button>
				))}
				<span className="swatch-label swatch-label-next">{t('app.appearance.beard')}</span>
				{(opts?.beards || []).map((b) => (
					<button
						type="button"
						key={b}
						className={`hat-btn ${(value.beard || 'none') === b ? 'sel' : ''}`}
						onClick={() => set({ beard: b })}
					>
						{optLabel('beardLabel', b)}
					</button>
				))}
			</div>
			<div className="swatch-row">
				<span className="swatch-label">{t('app.appearance.outfit')}</span>
				{thinSwatches(opts?.outfits || [], maxSwatches, value.outfit).map((c) => (
					<button
						type="button"
						key={c}
						className={`swatch-btn ${value.outfit === c ? 'sel' : ''}`}
						style={{ background: c }}
						onClick={() => set({ outfit: c })}
						aria-label={t('app.appearance.outfitAria', { color: c })}
					/>
				))}
				<label className="swatch-pick" title={t('app.appearance.pickOutfit')}>
					<Icon name="eyedropper" size={14} />
					<input
						type="color"
						value={value.outfit}
						onChange={(e) => set({ outfit: e.target.value })}
						aria-label={t('app.appearance.customOutfit')}
					/>
				</label>
			</div>
			<div className="swatch-row">
				<span className="swatch-label">{t('app.appearance.hat')}</span>
				{(opts?.hats || []).map((h) => (
					// picking a hat starts from its classic colors; the eyedropper re-tints
					<button
						type="button"
						key={h}
						className={`hat-btn ${value.hat === h ? 'sel' : ''}`}
						onClick={() => set({ hat: h, hatColor: null })}
					>
						{optLabel('hatLabel', h)}
					</button>
				))}
				{value.hat !== 'none' && (
					<label
						className="swatch-pick"
						title={value.hat === 'flower' ? t('app.appearance.recolorCrown') : t('app.appearance.recolorHat')}
					>
						<Icon name="eyedropper" size={14} />
						<input
							type="color"
							value={value.hatColor || hatPalette(value.hat).a}
							onChange={(e) => set({ hatColor: e.target.value })}
							aria-label={t('app.appearance.customHat')}
						/>
					</label>
				)}
			</div>
		</>
	);
}

/** Reusable appearance picker (used by Settings; the New Game creator shares AppearanceRows). */
export function AppearanceEditor({ value, onChange }: { value: Appearance; onChange: (a: Appearance) => void }) {
	return (
		<div className="creator-cols">
			<div className="creator-preview">
				<CharacterPreview appearance={value} size={120} />
			</div>
			<div className="creator-options">
				<AppearanceRows value={value} onChange={onChange} maxSwatches={SETTINGS_SWATCHES} />
			</div>
		</div>
	);
}

/**
 * What a caretaker looks like before anything has been chosen. Shared so the
 * Settings panel and the mirror can't drift into two different "unset" faces.
 */
export const APPEARANCE_DEFAULTS: Appearance = {
	skin: '#eec39a',
	hair: '#6e4a33',
	outfit: '#4a7c59',
	hat: 'none',
	hairstyle: 'short',
	beard: 'none',
	body: 'slim',
};

/**
 * The Driftwood Mirror's panel — the same appearance editor Settings shows,
 * reached by walking up to a mirror you hung on your wall instead of by opening
 * a menu.
 *
 * It is deliberately ONLY the look. Settings keeps language, accessibility, the
 * account section and everything else; a mirror that opened the whole settings
 * menu would be a menu with a picture frame around it. Changing your hair is the
 * one thing a mirror is actually for.
 *
 * Nobody is gated behind the mirror: Settings still edits appearance for players
 * who have never reached Pelican Shore (where the mirror's recipe unlocks), and
 * both paths save through the same api.updateAppearance.
 */
export function MirrorPanel() {
	const { state, setPanel, refresh, notify } = useGame();
	const { t } = useI18n();
	const [appearance, setAppearance] = useState<Appearance>({
		...APPEARANCE_DEFAULTS,
		...(state?.player.appearance || {}),
	});
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	if (!state) return null;

	const save = async () => {
		setSaving(true);
		setError(null);
		try {
			const r = await api.updateAppearance(appearance);
			// The scene redraws the caretaker from this event, so the change shows
			// on the sprite behind the panel before the refresh lands.
			bridge.emit('appearance-changed', r.appearance);
			await refresh();
			notify(t('app.settings.lookSaved'));
			setPanel(null);
		} catch (e: any) {
			setError(e.message || t('app.settings.errSaveLook'));
		} finally {
			setSaving(false);
		}
	};

	return (
		<div className="panel-backdrop" onClick={() => setPanel(null)}>
			<div className="panel panel-wide" onClick={(e) => e.stopPropagation()}>
				<div className="panel-head">
					<h2>
						<Icon name="user" size={20} /> {t('app.mirror.title')}
					</h2>
					<button className="icon-btn" onClick={() => setPanel(null)} aria-label={t('app.common.close')}>
						<Icon name="close" />
					</button>
				</div>
				<div className="panel-body settings-body">
					<p className="muted small">{t('app.mirror.blurb')}</p>
					<AppearanceEditor value={appearance} onChange={setAppearance} />
					{error && <p className="form-error">{error}</p>}
					<div className="form-actions end">
						<button className="big-btn" onClick={() => setPanel(null)} disabled={saving}>
							<span>{t('app.mirror.cancel')}</span>
						</button>
						<button className="big-btn primary" onClick={save} disabled={saving}>
							<Icon name="check" /> <span>{saving ? t('app.settings.saving') : t('app.mirror.save')}</span>
						</button>
					</div>
				</div>
			</div>
		</div>
	);
}

/**
 * Light / Dark / Match system, as a three-way segmented control.
 *
 * A <select> would have matched the other pickers here, but this is the one
 * setting whose result you can see the instant you touch it — three always-
 * visible chips let you flick between them and watch the panel change, instead
 * of opening a menu that covers the thing it's restyling.
 *
 * The System chip names what it resolves to right now ("Match system — dark")
 * rather than leaving you to guess, and follows along if you change it at the
 * OS level with this panel open.
 */
export function ThemeControl() {
	const { t } = useI18n();
	const prefs = usePrefs();
	const resolved = useResolvedTheme();
	const choices: { id: ThemeChoice; icon: string }[] = [
		{ id: 'light', icon: 'sun' },
		{ id: 'dark', icon: 'moon' },
		{ id: 'system', icon: 'monitor' },
	];
	return (
		<div className="a11y-row theme-row">
			<span className="a11y-label">
				<b>{t('app.settings.theme')}</b>
				<span className="muted small">
					{prefs.theme === 'system'
						? t(`app.settings.themeHint.system.${resolved}`)
						: t(`app.settings.themeHint.${prefs.theme}`)}
				</span>
			</span>
			<div className="theme-picker" role="radiogroup" aria-label={t('app.settings.theme')}>
				{choices.map(({ id, icon }) => (
					<button
						key={id}
						type="button"
						role="radio"
						aria-checked={prefs.theme === id}
						className={`theme-chip ${prefs.theme === id ? 'on' : ''}`}
						onClick={() => setPrefs({ theme: id })}
					>
						<Icon name={icon} size={15} />
						<span>{t(`app.settings.theme${id[0].toUpperCase()}${id.slice(1)}`)}</span>
					</button>
				))}
			</div>
		</div>
	);
}

/**
 * Rendering fidelity: High (native device pixels, full particle/weather load) or
 * Low (1× pixel density, thinner weather) — for machines that can't hold a
 * smooth frame rate at full quality. Takes effect immediately, no restart.
 * Shares the theme-picker's chip styling since it's the same shape of choice.
 */
export function GraphicsQualityControl() {
	const { t } = useI18n();
	const prefs = usePrefs();
	return (
		<div className="a11y-row theme-row">
			<span className="a11y-label">
				<b>{t('app.settings.graphicsQuality')}</b>
				<span className="muted small">{t(`app.settings.graphicsQualityHint.${prefs.graphicsQuality}`)}</span>
			</span>
			<div className="theme-picker" role="radiogroup" aria-label={t('app.settings.graphicsQuality')}>
				{GRAPHICS_QUALITIES.map((id: GraphicsQuality) => (
					<button
						key={id}
						type="button"
						role="radio"
						aria-checked={prefs.graphicsQuality === id}
						className={`theme-chip ${prefs.graphicsQuality === id ? 'on' : ''}`}
						onClick={() => setPrefs({ graphicsQuality: id })}
					>
						<Icon name={id === 'high' ? 'sparkle' : 'leaf'} size={15} />
						<span>{t(`app.settings.graphicsQuality${id[0].toUpperCase()}${id.slice(1)}`)}</span>
					</button>
				))}
			</div>
		</div>
	);
}

/** Frame-rate cap: as fast as the display, or 60 / 40 / 30 to save battery. */
export function FrameRateControl() {
	const { t } = useI18n();
	const prefs = usePrefs();
	return (
		<div className="a11y-row theme-row">
			<span className="a11y-label">
				<b>{t('app.settings.frameRate')}</b>
				<span className="muted small">{t('app.settings.frameRateHint')}</span>
			</span>
			<div className="theme-picker" role="radiogroup" aria-label={t('app.settings.frameRate')}>
				{FRAME_CAPS.map((cap) => (
					<button
						key={cap}
						type="button"
						role="radio"
						aria-checked={prefs.frameCap === cap}
						className={`theme-chip ${prefs.frameCap === cap ? 'on' : ''}`}
						onClick={() => setPrefs({ frameCap: cap })}
					>
						<span>{cap === 0 ? t('app.settings.frameRateMax') : cap}</span>
					</button>
				))}
			</div>
		</div>
	);
}

/** Accessibility controls (reduce motion, colorblind/high-contrast, text size).
 *  Shared by the in-game Settings panel and the title-screen Accessibility modal. */
export function AccessibilityControls() {
	const { t } = useI18n();
	const prefs = usePrefs();
	return (
		<>
			<ThemeControl />
			<div className="a11y-row">
				<span className="a11y-label">
					<b>{t('app.settings.simpleText')}</b>
					<span className="muted small">{t('app.settings.simpleTextHint')}</span>
				</span>
				<label className="switch">
					<input
						type="checkbox"
						checked={prefs.simpleText}
						onChange={(e) => setPrefs({ simpleText: e.target.checked })}
						aria-label={t('app.settings.simpleText')}
					/>
					<span className="track" />
					<span className="thumb" />
				</label>
			</div>
			<div className="a11y-row">
				<span className="a11y-label">
					<b>{t('app.settings.highContrast')}</b>
					<span className="muted small">{t('app.settings.highContrastHint')}</span>
				</span>
				<label className="switch">
					<input
						type="checkbox"
						checked={prefs.highContrast}
						onChange={(e) => setPrefs({ highContrast: e.target.checked })}
						aria-label={t('app.settings.highContrast')}
					/>
					<span className="track" />
					<span className="thumb" />
				</label>
			</div>
			<div className="a11y-row">
				<span className="a11y-label">
					<b>{t('app.settings.reduceMotion')}</b>
					<span className="muted small">{t('app.settings.reduceMotionHint')}</span>
				</span>
				<label className="switch">
					<input
						type="checkbox"
						checked={prefs.reduceMotion}
						onChange={(e) => setPrefs({ reduceMotion: e.target.checked })}
						aria-label={t('app.settings.reduceMotion')}
					/>
					<span className="track" />
					<span className="thumb" />
				</label>
			</div>
			<div className="a11y-row">
				<span className="a11y-label">
					<b>{t('app.settings.interactHint')}</b>
					<span className="muted small">{t('app.settings.interactHintHint')}</span>
				</span>
				<label className="switch">
					<input
						type="checkbox"
						checked={prefs.interactHint}
						onChange={(e) => setPrefs({ interactHint: e.target.checked })}
						aria-label={t('app.settings.interactHint')}
					/>
					<span className="track" />
					<span className="thumb" />
				</label>
			</div>
			<div className="a11y-row">
				<span className="a11y-label">
					<b>{t('app.settings.clickToMove')}</b>
					<span className="muted small">{t('app.settings.clickToMoveHint')}</span>
				</span>
				<label className="switch">
					<input
						type="checkbox"
						checked={prefs.clickToMove}
						onChange={(e) => setPrefs({ clickToMove: e.target.checked })}
						aria-label={t('app.settings.clickToMove')}
					/>
					<span className="track" />
					<span className="thumb" />
				</label>
			</div>
			<div className="a11y-row">
				<span className="a11y-label">
					<b>{t('app.settings.colorblind')}</b>
					{/* The hint is per-mode so the menu teaches what each condition is and
					    what the setting does — not just a label. */}
					<span className="muted small">{t(`app.settings.colorblindHint.${prefs.colorblindMode}`)}</span>
				</span>
				<select
					aria-label={t('app.settings.colorblind')}
					value={prefs.colorblindMode}
					onChange={(e) => setPrefs({ colorblindMode: e.target.value as ColorblindMode })}
				>
					<option value="off">{t('app.settings.colorblindOff')}</option>
					<option value="redgreen">{t('app.settings.colorblindRedGreen')}</option>
					<option value="blueyellow">{t('app.settings.colorblindBlueYellow')}</option>
					<option value="mono">{t('app.settings.colorblindMono')}</option>
				</select>
			</div>
			{/* Font and text size are both "how the words look", so they share a row.
			    They wrap back to stacked when there isn't width for two — which the
			    largest text scale and the widest fonts will do on a narrow panel. */}
			<div className="settings-pair">
				<div className="craft-filter lang-filter">
					<label htmlFor="settings-font">{t('app.settings.font')}:</label>
					{/* Each option carries the class that sets its own typeface, so where the
					    browser honours font-family on <option> the list previews itself.
					    Several don't, which is fine — picking one restyles the whole UI
					    immediately, and that's the preview that always works. */}
					<select
						id="settings-font"
						value={prefs.fontChoice}
						onChange={(e) => setPrefs({ fontChoice: e.target.value as FontChoice })}
					>
						{FONT_CHOICES.map((f) => (
							<option key={f} value={f} className={`font-opt-${f}`}>
								{/* Sibling keys (fontStorybook, fontRounded…) rather than font.storybook:
								    `settings.font` is already the row label, and the catalog flattener
								    can't hold a string and a nested object under one key. */}
								{t(`app.settings.font${f[0].toUpperCase()}${f.slice(1)}`)}
							</option>
						))}
					</select>
				</div>
				<div className="craft-filter lang-filter">
					<label htmlFor="settings-textscale">{t('app.settings.textSize')}:</label>
					<select
						id="settings-textscale"
						value={prefs.textScale}
						onChange={(e) => setPrefs({ textScale: e.target.value as TextScale })}
					>
						<option value="sm">{t('app.settings.textSm')}</option>
						<option value="md">{t('app.settings.textMd')}</option>
						<option value="lg">{t('app.settings.textLg')}</option>
						<option value="xl">{t('app.settings.textXl')}</option>
					</select>
				</div>
			</div>
		</>
	);
}

/** Sound controls: independent on/off toggles and volume sliders for music
 *  (plus ambience/weather) and sound effects. Shared like AccessibilityControls
 *  so the title screen could surface it too. */
export function SoundControls() {
	const { t } = useI18n();
	const prefs = usePrefs();
	const pct = (v: number) => `${Math.round(v * 100)}%`;
	return (
		<>
			<div className="a11y-row">
				<span className="a11y-label">
					<b>{t('app.settings.music')}</b>
					<span className="muted small">{t('app.settings.musicHint')}</span>
				</span>
				<label className="switch">
					<input
						type="checkbox"
						checked={prefs.musicEnabled}
						onChange={(e) => setPrefs({ musicEnabled: e.target.checked })}
						aria-label={t('app.settings.music')}
					/>
					<span className="track" />
					<span className="thumb" />
				</label>
			</div>
			<div className="volume-row">
				<label htmlFor="settings-music-volume">{t('app.settings.musicVolume')}</label>
				<input
					id="settings-music-volume"
					type="range"
					min={0}
					max={100}
					step={1}
					value={Math.round(prefs.musicVolume * 100)}
					disabled={!prefs.musicEnabled}
					onChange={(e) => setPrefs({ musicVolume: Number(e.target.value) / 100 })}
					aria-label={t('app.settings.musicVolume')}
				/>
				<span className="volume-value">{pct(prefs.musicVolume)}</span>
			</div>
			<div className="a11y-row">
				<span className="a11y-label">
					<b>{t('app.settings.soundEffects')}</b>
					<span className="muted small">{t('app.settings.soundEffectsHint')}</span>
				</span>
				<label className="switch">
					<input
						type="checkbox"
						checked={prefs.sfxEnabled}
						onChange={(e) => setPrefs({ sfxEnabled: e.target.checked })}
						aria-label={t('app.settings.soundEffects')}
					/>
					<span className="track" />
					<span className="thumb" />
				</label>
			</div>
			<div className="volume-row">
				<label htmlFor="settings-sfx-volume">{t('app.settings.sfxVolume')}</label>
				<input
					id="settings-sfx-volume"
					type="range"
					min={0}
					max={100}
					step={1}
					value={Math.round(prefs.sfxVolume * 100)}
					disabled={!prefs.sfxEnabled}
					onChange={(e) => setPrefs({ sfxVolume: Number(e.target.value) / 100 })}
					aria-label={t('app.settings.sfxVolume')}
				/>
				<span className="volume-value">{pct(prefs.sfxVolume)}</span>
			</div>
		</>
	);
}

/** Keybinding editor: rebind any movement / tool / panel key. Rebinds swap on
 *  conflict; the arrow keys always move as a fixed fallback (see keybindings.ts). */
export function KeybindingControls() {
	const { t } = useI18n();
	usePrefs(); // re-render when a binding changes
	const [listening, setListening] = useState<string | null>(null);
	const [warn, setWarn] = useState(false);

	// While listening, capture the next key in the capture phase and stop it before
	// the global panel/tool shortcut handler in App can act on it.
	useEffect(() => {
		if (!listening) return;
		const onKey = (e: KeyboardEvent) => {
			e.preventDefault();
			e.stopImmediatePropagation();
			if (e.key === 'Escape') {
				setListening(null);
				setWarn(false);
				return;
			}
			const token = tokenFromEvent(e);
			if (!token) {
				setWarn(true);
				return;
			}
			const [bindId, slotStr] = listening.split('#');
			setBinding(bindId, Number(slotStr), token);
			setListening(null);
			setWarn(false);
		};
		window.addEventListener('keydown', onKey, true);
		return () => window.removeEventListener('keydown', onKey, true);
	}, [listening]);

	const binds = getBindings();
	const cats: BindCategory[] = ['movement', 'action', 'tools', 'panels'];
	return (
		<div className="keybinds">
			{cats.map((cat) => (
				<div className="keybind-group" key={cat}>
					<div className="keybind-cat">{t(`app.settings.keybinds.cat.${cat}`)}</div>
					{BIND_ACTIONS.filter((a) => a.category === cat).map((a) => (
						<div className="keybind-row" key={a.id}>
							<span className="keybind-label">{t(a.label)}</span>
							<span className="keybind-keys">
								{binds[a.id].map((tok, slot) => {
									const sel = `${a.id}#${slot}`;
									return (
										<button
											key={slot}
											type="button"
											className={`keybind-key ${listening === sel ? 'listening' : ''}`}
											onClick={() => {
												setWarn(false);
												setListening((cur) => (cur === sel ? null : sel));
											}}
											aria-label={t('app.settings.keybinds.rebindAria', { action: t(a.label) })}
										>
											{listening === sel ? t('app.settings.keybinds.press') : keyLabel(tok)}
										</button>
									);
								})}
							</span>
						</div>
					))}
				</div>
			))}
			{warn && <p className="muted small keybind-warn">{t('app.settings.keybinds.unsupported')}</p>}
			<div className="keybind-actions">
				<button type="button" className="link" onClick={() => resetBindings()}>
					{t('app.settings.keybinds.reset')}
				</button>
			</div>
			<p className="muted small">{t('app.settings.keybinds.note')}</p>
		</div>
	);
}

export function SettingsPanel() {
	const { state, setPanel, notify, refresh, logout, exportDemo } = useGame();
	const { t, locale } = useI18n();
	const pad = usePadState();
	const [appearance, setAppearance] = useState<Appearance>({
		...APPEARANCE_DEFAULTS,
		...(state?.player.appearance || {}),
	});
	const [saving, setSaving] = useState(false);
	const [exporting, setExporting] = useState(false);
	const [passcode, setPasscode] = useState('');
	const [deleting, setDeleting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [curPass, setCurPass] = useState('');
	const [newPass, setNewPass] = useState('');
	const [confirmPass, setConfirmPass] = useState('');
	const [changing, setChanging] = useState(false);
	const [fbMessage, setFbMessage] = useState('');
	const [fbEmail, setFbEmail] = useState('');
	const [sendingFb, setSendingFb] = useState(false);
	// After a confirmed send, "Sent!" replaces the button for a little while.
	const [fbSent, setFbSent] = useState(false);
	const fbSentTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	useEffect(
		() => () => {
			if (fbSentTimer.current) clearTimeout(fbSentTimer.current);
		},
		[],
	);

	if (!state) return null;
	const player = state.player;
	// Solo saves have no real passcode (a fixed local token) and are deleted from
	// the title screen's load menu, so both account sections only apply online.
	const isSolo = getTransport() === 'solo';

	const saveLook = async () => {
		setSaving(true);
		setError(null);
		try {
			const r = await api.updateAppearance(appearance);
			bridge.emit('appearance-changed', r.appearance);
			await refresh();
			notify(t('app.settings.lookSaved'));
		} catch (e: any) {
			setError(e.message || t('app.settings.errSaveLook'));
		} finally {
			setSaving(false);
		}
	};

	// Export the active save to a downloadable JSON file — the whole world plus the
	// caretaker's name and look — so the player has an offline backup.
	//
	// The demo takes the other road. Its save can live on the hosted Harper rather
	// than in a local slot (see DEMO_WEB_BACKEND), where the solo exporter would
	// find nothing to write, so it goes through the game's own demo export, which
	// handles either backend. Same button, same file, and it means "you can do this
	// any time from Settings" — which the demo's prompt now tells people — is true
	// for every demo player rather than only the offline ones.
	const exportSave = async () => {
		setExporting(true);
		setError(null);
		try {
			if (DEMO) {
				const name = await exportDemo();
				if (!name) setError(t('app.settings.errExport'));
				else notify(t('app.settings.saveExported'));
				return;
			}
			const out = await exportActiveSolo();
			if (!out) {
				setError(t('app.settings.errExport'));
				return;
			}
			const blob = new Blob([out.contents], { type: 'application/json' });
			const url = URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;
			a.download = out.filename;
			document.body.appendChild(a);
			a.click();
			a.remove();
			setTimeout(() => URL.revokeObjectURL(url), 1000);
			notify(t('app.settings.saveExported'));
		} catch (e: any) {
			setError(e.message || t('app.settings.errExport'));
		} finally {
			setExporting(false);
		}
	};

	const changePass = async () => {
		setError(null);
		if (newPass.length < 4 || newPass.length > 32) {
			setError(t('app.settings.errPasscodeLength'));
			return;
		}
		if (newPass !== confirmPass) {
			setError(t('app.settings.errPasscodeMatch'));
			return;
		}
		setChanging(true);
		try {
			await api.changePasscode(curPass, newPass);
			setCurPass('');
			setNewPass('');
			setConfirmPass('');
			notify(t('app.settings.passcodeUpdated'));
		} catch (e: any) {
			setError(e.message || t('app.settings.errChangePasscode'));
		} finally {
			setChanging(false);
		}
	};

	const submitFeedback = async () => {
		setError(null);
		setSendingFb(true);
		try {
			const { sent } = await sendFeedback(fbMessage, fbEmail, state);
			setFbMessage('');
			setFbEmail('');
			if (sent) {
				// Confirmed by the server: swap the button for "Sent!" for 5s.
				setFbSent(true);
				if (fbSentTimer.current) clearTimeout(fbSentTimer.current);
				fbSentTimer.current = setTimeout(() => setFbSent(false), 5000);
			} else {
				notify(t('app.settings.feedbackQueued'));
			}
		} catch (e: any) {
			setError(e.message || t('app.settings.errFeedback'));
		} finally {
			setSendingFb(false);
		}
	};

	const deleteSave = async () => {
		if (!(await confirmAsync(t('app.confirm.deleteSave', { name: player.name })))) return;
		setDeleting(true);
		setError(null);
		try {
			await api.deletePlayer(player.name, passcode);
			forgetSave();
			logout();
		} catch (e: any) {
			setError(e.message || t('app.settings.errDelete'));
			setDeleting(false);
		}
	};

	return (
		<div className="panel-backdrop" onClick={() => setPanel(null)}>
			<div className="panel panel-wide" onClick={(e) => e.stopPropagation()}>
				<div className="panel-head">
					<h2>
						<Icon name="gear" size={20} /> {t('app.settings.title')}
					</h2>
					<button className="icon-btn" onClick={() => setPanel(null)} aria-label={t('app.common.close')}>
						<Icon name="close" />
					</button>
				</div>
				<div className="panel-body settings-body">
					<h3>
						<Icon name="user" size={15} /> {t('app.settings.yourCaretaker', { name: player.name })}
					</h3>
					<AppearanceEditor value={appearance} onChange={setAppearance} />
					<div className="form-actions end">
						<button className="big-btn primary" onClick={saveLook} disabled={saving}>
							<Icon name="check" /> <span>{saving ? t('app.settings.saving') : t('app.settings.saveLook')}</span>
						</button>
					</div>

					<h3>
						<Icon name="globe" size={15} /> {t('app.settings.language')}
					</h3>
					<div className="craft-filter lang-filter">
						<label htmlFor="settings-language">{t('app.settings.language')}:</label>
						<select id="settings-language" value={locale} onChange={(e) => void chooseLocale(e.target.value)}>
							{Object.entries(LOCALE_NAMES).map(([code, name]) => (
								<option key={code} value={code}>
									{name}
								</option>
							))}
						</select>
					</div>

					<h3>
						<Icon name="note" size={15} /> {t('app.settings.sound')}
					</h3>
					<SoundControls />

					<h3>
						<Icon name="monitor" size={15} /> {t('app.settings.graphics')}
					</h3>
					<GraphicsQualityControl />
					<FrameRateControl />

					<h3>
						<Icon name="sliders" size={15} /> {t('app.settings.accessibility')}
					</h3>
					<AccessibilityControls />

					{/* The controller map first when one is in use; a Steam Deck has no
					    keyboard to rebind, so it doesn't get the key editor at all. */}
					{pad.seen && (
						<>
							<h3>
								<Icon name="gamepad" size={15} /> {t('app.settings.padTitle')}
							</h3>
							<PadControls />
						</>
					)}

					{pad.family !== 'deck' && (
						<>
							<h3>
								<Icon name="sliders" size={15} /> {t('app.settings.keybinds.title')}
							</h3>
							<KeybindingControls />
						</>
					)}

					{(isSolo || DEMO) && (
						<>
							<h3>
								<Icon name="download" size={15} /> {t('app.settings.exportSaveTitle')}
							</h3>
							{/* The demo's copy points at the full game's Import Save rather than
							    at "another computer" — carrying the meadow across is the whole
							    reason a demo player exports anything. */}
							<p className="muted small">
								{DEMO ? t('app.settings.exportSaveHintDemo') : t('app.settings.exportSaveHint')}
							</p>
							<div className="form-actions end">
								<button className="big-btn primary" onClick={exportSave} disabled={exporting}>
									<Icon name="download" size={15} />{' '}
									<span>{exporting ? t('app.settings.exporting') : t('app.settings.exportSave')}</span>
								</button>
							</div>
						</>
					)}

					{!isSolo && !DEMO && (
						<>
							<h3>
								<Icon name="lock" size={15} /> {t('app.settings.changePasscode')}
							</h3>
							<p className="muted small">{t('app.settings.changePasscodeHint')}</p>
							<div className="pass-row">
								<label className="field">
									<Icon name="lock" size={16} />
									<input
										type="password"
										placeholder={t('app.settings.currentPasscode')}
										value={curPass}
										onChange={(e) => setCurPass(e.target.value)}
									/>
								</label>
								<label className="field">
									<Icon name="lock" size={16} />
									<input
										type="password"
										placeholder={t('app.settings.newPasscode')}
										value={newPass}
										onChange={(e) => setNewPass(e.target.value)}
									/>
								</label>
								<label className="field">
									<Icon name="lock" size={16} />
									<input
										type="password"
										placeholder={t('app.settings.confirmNew')}
										value={confirmPass}
										onChange={(e) => setConfirmPass(e.target.value)}
									/>
								</label>
								<button
									className="big-btn primary"
									style={{ width: 'auto', marginTop: 0 }}
									disabled={changing || !curPass || !newPass || !confirmPass}
									onClick={changePass}
								>
									<Icon name="check" size={15} />{' '}
									<span>{changing ? t('app.settings.updating') : t('app.settings.updatePasscode')}</span>
								</button>
							</div>

							<h3>
								<Icon name="trash" size={15} /> {t('app.settings.deleteSaveTitle')}
							</h3>
							<p className="muted small">{t('app.settings.deleteSaveHint', { name: player.name })}</p>
							<div className="danger-row">
								<label className="field">
									<Icon name="lock" size={16} />
									<input
										type="password"
										placeholder={t('app.settings.passcode')}
										value={passcode}
										onChange={(e) => setPasscode(e.target.value)}
									/>
								</label>
								<button
									className="delete-save-btn"
									style={{ width: 'auto', marginTop: 0 }}
									disabled={deleting || !passcode}
									onClick={deleteSave}
								>
									<Icon name="trash" size={15} />{' '}
									<span>{deleting ? t('app.settings.deleting') : t('app.settings.deleteForever')}</span>
								</button>
							</div>
						</>
					)}

					<h3>
						<Icon name="chat" size={15} /> {t('app.settings.sendFeedback')}
					</h3>
					<p className="muted small">{t('app.settings.feedbackHint')}</p>
					<div className="feedback-row">
						<textarea
							placeholder={t('app.settings.feedbackPlaceholder')}
							value={fbMessage}
							maxLength={4000}
							onChange={(e) => setFbMessage(e.target.value)}
							aria-label={t('app.settings.feedbackAria')}
						/>
						<div className="feedback-actions">
							<label className="field">
								<Icon name="user" size={16} />
								<input
									type="email"
									placeholder={t('app.settings.emailPlaceholder')}
									value={fbEmail}
									onChange={(e) => setFbEmail(e.target.value)}
								/>
							</label>
							{fbSent ? (
								<span className="feedback-sent" role="status">
									<Icon name="check" size={15} /> <span>{t('app.settings.sent')}</span>
								</span>
							) : (
								<button
									className="big-btn primary"
									style={{ width: 'auto', marginTop: 0 }}
									disabled={sendingFb || !fbMessage.trim()}
									onClick={submitFeedback}
								>
									<Icon name="forward" size={15} />{' '}
									<span>{sendingFb ? t('app.settings.sending') : t('app.settings.sendFeedback')}</span>
								</button>
							)}
						</div>
					</div>
					{error && <p className="form-error">{error}</p>}
					<p className="build-stamp">
						{t('app.settings.build', { time: new Date(__BUILD_TIME__).toLocaleString(dateLocale()) })}
					</p>
				</div>
			</div>
		</div>
	);
}
