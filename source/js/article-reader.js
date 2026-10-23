(() => {
	if (window.articleAudioInitialized) return;
	window.articleAudioInitialized = true;

	const player = () => document.querySelector('.article-audio-player');

	document.addEventListener('change', (event) => {
		if (!event.target.matches('.article-audio-rate')) return;
		const media = player()?.querySelector('.article-audio-media');
		if (media) media.playbackRate = Number(event.target.value);
	});

	document.addEventListener('loadstart', (event) => {
		if (!event.target.matches('.article-audio-media')) return;
		const status = player()?.querySelector('.article-audio-status');
		if (status) status.textContent = '正在加载音频';
	}, true);

	document.addEventListener('canplay', (event) => {
		if (!event.target.matches('.article-audio-media')) return;
		const status = player()?.querySelector('.article-audio-status');
		if (status) status.textContent = '';
	}, true);

	document.addEventListener('error', (event) => {
		if (!event.target.matches('.article-audio-media')) return;
		const status = player()?.querySelector('.article-audio-status');
		if (status) status.textContent = '音频暂不可用，请稍后重试';
	}, true);

	document.addEventListener('pjax:send', () => {
		const media = player()?.querySelector('.article-audio-media');
		if (media) media.pause();
	});
})();
