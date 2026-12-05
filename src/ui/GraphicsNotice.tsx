import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/react';
import { graphicsIssue, subscribeGraphics, type GraphicsIssue } from '../graphicsHealth';
import { Icon } from './icons';

/**
 * A plain notice when the browser can't draw the world properly: WebGL is off
 * (the world renders pale and untinted) or the graphics context was lost and
 * didn't come back (the frame is frozen). See src/graphicsHealth.ts.
 */
export function GraphicsNotice() {
	const { t } = useI18n();
	const [issue, setIssue] = useState<GraphicsIssue>(graphicsIssue());
	const [dismissed, setDismissed] = useState<GraphicsIssue | null>(null);
	useEffect(() => subscribeGraphics(setIssue), []);
	if (issue === 'none' || dismissed === issue) return null;
	return (
		<div className="graphics-notice" role="alert">
			<Icon name="help" size={17} />
			<span>
				<b>{t(`app.graphics.${issue}.title`)}</b> {t(`app.graphics.${issue}.body`)}
			</span>
			{issue === 'lost' ? (
				<button className="on" onClick={() => window.location.reload()}>
					{t('app.graphics.reload')}
				</button>
			) : null}
			<button
				className="toast-close"
				onClick={() => setDismissed(issue)}
				title={t('app.common.dismiss')}
				aria-label={t('app.common.dismissMessage')}
			>
				<Icon name="close" size={13} />
			</button>
		</div>
	);
}
