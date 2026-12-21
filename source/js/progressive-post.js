'use strict';

(() => {
	const getArticle = () => document.querySelector('#article-container[data-progressive-post]');

	const getChunks = article => Array.from(article.querySelectorAll('[data-progressive-src]'));

	const loadChunk = async (placeholder, article) => {
		if (!placeholder || placeholder.dataset.progressiveState === 'loading' || placeholder.dataset.progressiveState === 'loaded') return;

		placeholder.dataset.progressiveState = 'loading';
		placeholder.setAttribute('aria-busy', 'true');

		try {
			const response = await fetch(placeholder.dataset.progressiveSrc, {
				headers: { Accept: 'text/html' }
			});
			if (!response.ok) throw new Error(`HTTP ${response.status}`);

			const content = document.createElement('div');
			content.className = 'progressive-post-loaded';
			content.innerHTML = await response.text();
			placeholder.replaceWith(content);
			placeholder.dataset.progressiveState = 'loaded';

			window.lazyLoadInstance?.update();
			document.dispatchEvent(new CustomEvent('anzhiyu:progressive-content-loaded', {
				detail: { container: content, article }
			}));
		} catch (error) {
			console.error('渐进式文章内容加载失败:', error);
			placeholder.dataset.progressiveState = 'error';
			placeholder.removeAttribute('aria-busy');
			placeholder.innerHTML = '<button type="button" class="progressive-post-retry">重新加载本节</button>';
			placeholder.querySelector('button').addEventListener('click', () => loadChunk(placeholder, article), { once: true });
		}
	};

	const loadChunkForHash = async (article, hash) => {
		if (!hash) return;

		const targetId = decodeURIComponent(hash.slice(1));
		const placeholder = getChunks(article).find(item =>
			(item.dataset.progressiveTargets || '').split(',').includes(targetId)
		);
		if (!placeholder) return;

		await loadChunk(placeholder, article);
		requestAnimationFrame(() => document.getElementById(targetId)?.scrollIntoView());
	};

	const boot = () => {
		const article = getArticle();
		if (!article || article.dataset.progressiveBooted === 'true') return;
		article.dataset.progressiveBooted = 'true';

		const chunks = getChunks(article);
		if (!chunks.length) return;

		if (!('IntersectionObserver' in window)) {
			chunks.reduce((promise, chunk) => promise.then(() => loadChunk(chunk, article)), Promise.resolve());
		} else {
			const observer = new IntersectionObserver(entries => {
				entries.forEach(entry => {
					if (!entry.isIntersecting) return;
					observer.unobserve(entry.target);
					loadChunk(entry.target, article);
				});
			}, { rootMargin: '320px 0px' });
			chunks.forEach(chunk => observer.observe(chunk));
		}

		loadChunkForHash(article, window.location.hash);
		window.addEventListener('hashchange', () => loadChunkForHash(article, window.location.hash));
	};

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
	else boot();
})();
