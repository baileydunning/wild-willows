/* Wild Willows — keep your place when you switch language.
 *
 * The English and Spanish copies of a page share their element ids, so the
 * language links remember which part of the page you were reading (the last
 * element with an id at or above the top of the window, and how far past its
 * top you had scrolled) and the other copy scrolls back to the same part on
 * load. A ratio of the page height is the fallback: the two copies are not the
 * same length, so a raw pixel offset would land somewhere else.
 *
 * sessionStorage, keyed to the page being opened and only honored for a few
 * seconds, so it never affects a page you reach any other way.
 */
(function () {
	'use strict';

	var KEY = 'wwLangScroll';
	var TTL = 15000;
	/** /es and /es/ are the same page; so are /learn and /learn/. */
	function norm(path) {
		return path.length > 1 ? path.replace(/\/+$/, '') : path;
	}

	function navOffset() {
		var nav = document.querySelector('.nav');
		return nav ? nav.getBoundingClientRect().height : 0;
	}

	function anchorNow() {
		var top = navOffset() + 4;
		var best = null;
		var els = document.body.querySelectorAll('[id]');
		for (var i = 0; i < els.length; i++) {
			var el = els[i];
			if (el.closest('nav, script, style, template, ww-runner')) continue;
			var r = el.getBoundingClientRect();
			if (r.height === 0 && r.width === 0) continue;
			if (getComputedStyle(el).position === 'fixed') continue; // a lightbox or toast, not the page
			if (r.top <= top) best = { id: el.id, dy: top - r.top };
			else break;
		}
		return best;
	}

	/* The two copies of a page are the same markup with the words translated, so
	   the n-th block of text in one is the n-th in the other. That pins the spot
	   far more closely than the nearest id can. A "block of text" is any element
	   that is not inline and holds text of its own: inline tags (a bold word, a
	   link) are left out, because a translation can use more or fewer of them. */
	function blocks() {
		var out = [];
		var els = document.body.getElementsByTagName('*');
		for (var i = 0; i < els.length; i++) {
			var el = els[i];
			var own = false;
			for (var n = el.firstChild; n; n = n.nextSibling)
				if (n.nodeType === 3 && /\S/.test(n.nodeValue)) {
					own = true;
					break;
				}
			if (!own) continue;
			if (el.closest('nav, footer, template, script, style, noscript, ww-runner, svg')) continue;
			if (getComputedStyle(el).display.indexOf('inline') === 0) continue;
			out.push(el);
		}
		return out;
	}

	function blockNow() {
		var top = navOffset() + 4;
		var list = blocks();
		for (var i = 0; i < list.length; i++) {
			var r = list[i].getBoundingClientRect();
			if (r.height === 0) continue;
			if (r.bottom > top) return { count: list.length, idx: i, frac: Math.max(0, (top - r.top) / r.height) };
		}
		return null;
	}

	function remember(href) {
		try {
			var url = new URL(href, location.href);
			if (url.origin !== location.origin) return;
			var max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
			var a = window.scrollY > 0 ? anchorNow() : null;
			var blk = window.scrollY > 0 ? blockNow() : null;
			sessionStorage.setItem(
				KEY,
				JSON.stringify({
					path: norm(url.pathname),
					at: Date.now(),
					id: a && a.id,
					dy: a ? a.dy : 0,
					ratio: window.scrollY / max,
					blk: blk,
				}),
			);
		} catch (e) {
			/* storage refused: the link still works, it just starts at the top */
		}
	}

	function restore() {
		var saved;
		try {
			saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
			sessionStorage.removeItem(KEY);
		} catch (e) {
			return;
		}
		if (!saved || saved.path !== norm(location.pathname) || Date.now() - saved.at > TTL) return;
		if (location.hash) return; // the link asked for a place of its own
		function target() {
			var blk = saved.blk;
			if (blk) {
				var list = blocks();
				var b = list.length === blk.count && list[blk.idx];
				if (b) {
					var r = b.getBoundingClientRect();
					return r.top + window.scrollY - navOffset() - 4 + blk.frac * r.height;
				}
			}
			var el = saved.id && document.getElementById(saved.id);
			if (el) return el.getBoundingClientRect().top + window.scrollY - navOffset() - 4 + (saved.dy || 0);
			return (saved.ratio || 0) * Math.max(0, document.documentElement.scrollHeight - innerHeight);
		}
		var y = target();
		if (!(y > 0)) return;
		window.scrollTo({ top: y, behavior: 'instant' });
		/* Images and fonts can still move things after this runs. Settle once more
		   when the page finishes loading, unless the reader has scrolled since. */
		var placed = window.scrollY;
		window.addEventListener(
			'load',
			function () {
				if (Math.abs(window.scrollY - placed) > 2) return;
				var again = target();
				if (again > 0) window.scrollTo({ top: again, behavior: 'instant' });
			},
			{ once: true },
		);
	}

	document.addEventListener('click', function (e) {
		var a = e.target && e.target.closest ? e.target.closest('a[hreflang]') : null;
		if (a && a.href) remember(a.href);
	});

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', restore);
	else restore();
})();
