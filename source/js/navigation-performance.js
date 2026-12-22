'use strict';

(() => {
	const PREFETCH_DELAY = 80;
	const MAX_PREFETCHES = 6;
	const prefetchTimers = new WeakMap();
	const prefetchedUrls = new Set();
	let prefetchCount = 0;

	const getConnection = () => navigator.connection || navigator.mozConnection || navigator.webkitConnection;

	const canPrefetch = () => {
		const connection = getConnection();
		const slowConnections = ['slow-2g', '2g'];
		return !connection?.saveData && !slowConnections.includes(connection?.effectiveType);
	};

	const getLinkUrl = link => {
		const href = link?.getAttribute('href');
		if (!href || href.startsWith('#') || /^(javascript|mailto|tel):/i.test(href)) return null;

		try {
			const url = new URL(href, window.location.href);
			if (!['http:', 'https:'].includes(url.protocol) || url.origin !== window.location.origin) return null;
			if (url.pathname === window.location.pathname && url.search === window.location.search) return null;
			url.hash = '';
			return url;
		} catch (error) {
			return null;
		}
	};

	const isNavigationLink = link => {
		if (!(link instanceof HTMLAnchorElement)) return false;
		if (link.target && link.target !== '_self' || link.hasAttribute('download')) return false;
		if (link.dataset.pjaxState === 'external') return false;
		if (!link.closest('#recent-posts, #archive, #category, #tag, #pagination, .pagination-post, .site-page, #site-name')) return false;
		return Boolean(getLinkUrl(link));
	};

	const setLoading = isLoading => {
		const indicator = document.getElementById('pjax-loading');
		if (!indicator) return;

		document.body.classList.toggle('pjax-loading', isLoading);
		document.documentElement.setAttribute('aria-busy', String(isLoading));
		indicator.classList.toggle('is-active', isLoading);
	};

	const prefetch = link => {
		if (!canPrefetch() || prefetchCount >= MAX_PREFETCHES || !isNavigationLink(link)) return;

		const url = getLinkUrl(link);
		if (!url || prefetchedUrls.has(url.href)) return;

		prefetchedUrls.add(url.href);
		prefetchCount += 1;
		const resource = document.createElement('link');
		resource.rel = 'prefetch';
		resource.as = 'document';
		resource.href = url.href;
		resource.dataset.anzhiyuPrefetch = 'navigation';
		document.head.appendChild(resource);
	};

	const schedulePrefetch = link => {
		if (prefetchTimers.has(link)) return;

		const timer = window.setTimeout(() => {
			prefetchTimers.delete(link);
			prefetch(link);
		}, PREFETCH_DELAY);
		prefetchTimers.set(link, timer);
	};

	document.addEventListener('pointerover', event => {
		const link = event.target.closest?.('a');
		if (!link || (event.relatedTarget instanceof Node && link.contains(event.relatedTarget))) return;
		schedulePrefetch(link);
	}, true);

	document.addEventListener('focusin', event => {
		const link = event.target.closest?.('a');
		if (link) schedulePrefetch(link);
	}, true);

	document.addEventListener('touchstart', event => {
		const link = event.target.closest?.('a');
		if (link) prefetch(link);
	}, { capture: true, passive: true });

	document.addEventListener('click', event => {
		if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		const link = event.target.closest?.('a');
		if (link && isNavigationLink(link)) setLoading(true);
	}, true);

	document.addEventListener('pjax:send', () => setLoading(true));
	document.addEventListener('pjax:complete', () => {
		prefetchCount = 0;
		setLoading(false);
	});
	document.addEventListener('pjax:error', () => setLoading(false));
	document.addEventListener('pjax:timeout', () => setLoading(false));

	window.anzhiyuNavigation = {
		startLoading: () => setLoading(true),
		stopLoading: () => setLoading(false),
		prefetch
	};
})();
