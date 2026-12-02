import { useI18n } from '../i18n/react';
import { useMouseMode } from '../gamepad/mouseMode';
import { usePadState } from '../gamepad/glyphs';
import { PadCap } from './PadCap';

/** A small pill along the bottom while the controller is in mouse mode, saying
 *  how to get back to walking. */
export function MouseModeHint() {
	const { t } = useI18n();
	const on = useMouseMode();
	const pad = usePadState();
	if (!on || pad.mode !== 'pad') return null;
	return (
		<div className="mouse-mode-hint" role="status">
			<b>{t('app.mouseMode.on')}</b>
			<span className="mouse-mode-sep" aria-hidden="true">
				·
			</span>
			<PadCap btn="A" /> {t('app.mouseMode.click')}
			<span className="mouse-mode-sep" aria-hidden="true">
				·
			</span>
			<PadCap btn="LS" />
			<PadCap btn="RS" /> {t('app.mouseMode.back')}
		</div>
	);
}
