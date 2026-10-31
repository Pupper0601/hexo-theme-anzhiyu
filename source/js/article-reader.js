(() => {
	if (window.articleAudioInitialized) return;
	window.articleAudioInitialized = true;

	const dock = () => document.querySelector('.article-audio-dock');
	const states = new WeakMap();
	const chapterRequests = new WeakMap();
	const pendingSwitches = new WeakMap();
	// Font Awesome Free 6.7.2 solid play/pause SVG paths (CC BY 4.0).
	const icons = {
		play: '<svg viewBox="0 0 384 512" aria-hidden="true" focusable="false"><path d="M73 39c-14.8-9.1-33.4-9.4-48.5-.9S0 62.6 0 80L0 432c0 17.4 9.4 33.4 24.5 41.9s33.7 8.1 48.5-.9L361 297c14.3-8.7 23-24.2 23-41s-8.7-32.2-23-41L73 39z"/></svg>',
		pause: '<svg viewBox="0 0 320 512" aria-hidden="true" focusable="false"><path d="M48 64C21.5 64 0 85.5 0 112L0 400c0 26.5 21.5 48 48 48l32 0c26.5 0 48-21.5 48-48l0-288c0-26.5-21.5-48-48-48L48 64zm192 0c-26.5 0-48 21.5-48 48l0 288c0 26.5 21.5 48 48 48l32 0c26.5 0 48-21.5 48-48l0-288c0-26.5-21.5-48-48-48l-32 0z"/></svg>'
	};
	const stateFor = (media) => {
		if (!states.has(media)) states.set(media, { sectionIndex: null, chapter: null });
		return states.get(media);
	};
	const setStatus = (media, message) => {
		const status = media.closest('.article-audio-dock')?.querySelector('.article-audio-status');
		if (status) status.textContent = message;
	};
	const setOpen = (currentDock, open, returnFocus = false) => {
		const trigger = currentDock.querySelector('.article-audio-trigger');
		const panel = currentDock.querySelector('.article-audio-panel');
		panel.hidden = !open;
		trigger.setAttribute('aria-expanded', String(open));
		trigger.setAttribute('aria-label', open ? '关闭朗读设置' : '打开朗读设置');
		if (open) currentDock.querySelector('.article-audio-voice').focus();
		if (!open && returnFocus) trigger.focus();
	};
	const voiceFor = (currentDock) => currentDock.querySelector('.article-audio-voice').value;
	const chaptersFor = (currentDock, voice) => {
		let requests = chapterRequests.get(currentDock);
		if (!requests) {
			requests = new Map();
			chapterRequests.set(currentDock, requests);
		}
		if (!requests.has(voice)) {
			const url = currentDock.querySelector('.article-audio-media').dataset[`${voice}ChaptersSrc`];
			requests.set(voice, fetch(url).then((response) => {
				if (!response.ok) throw new Error(`章节音频索引加载失败：${response.status}`);
				return response.json();
			}).then((data) => {
				if (!Array.isArray(data.chapters)) throw new Error('章节音频索引格式错误');
				return data.chapters.map((chapter) =>
					chapter && Number.isFinite(chapter.start) && Number.isFinite(chapter.end) &&
					chapter.end > chapter.start ? chapter : null);
			}).catch((error) => {
				requests.delete(voice);
				throw error;
			}));
		}
		return requests.get(voice);
	};
	const refreshButtons = (media) => {
		const article = document.querySelector('#article-container');
		if (!article) return;
		const selectedIndex = stateFor(media).sectionIndex ?? 'article';
		for (const button of article.querySelectorAll('.article-audio-section-button')) {
			const playing = button.dataset.sectionIndex === String(selectedIndex) && !media.paused && !media.ended;
			const label = `${playing ? '暂停' : '播放'}${button.dataset.sectionTitle}`;
			button.classList.toggle('is-playing', playing);
			button.setAttribute('aria-pressed', String(playing));
			button.setAttribute('aria-label', label);
			button.title = label;
			if (button.dataset.icon !== (playing ? 'pause' : 'play')) {
				button.innerHTML = icons[playing ? 'pause' : 'play'];
				button.dataset.icon = playing ? 'pause' : 'play';
			}
		}
	};
	const refreshAvailability = async (currentDock) => {
		const voice = voiceFor(currentDock);
		const buttons = document.querySelectorAll('#article-container .article-audio-section-button:not([data-section-index="article"])');
		buttons.forEach((button) => { button.disabled = true; });
		try {
			const chapters = await chaptersFor(currentDock, voice);
			if (dock() !== currentDock || voiceFor(currentDock) !== voice) return;
			buttons.forEach((button) => {
				const chapter = chapters[Number(button.dataset.sectionIndex)];
				button.disabled = !chapter || Boolean(chapter.id && button.dataset.headingId && chapter.id !== button.dataset.headingId);
			});
		} catch (error) {
			setStatus(currentDock.querySelector('.article-audio-media'), error.message);
		}
	};
	const addButton = (heading, index, title) => {
		if (heading.querySelector('.article-audio-section-button')) return;
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'article-audio-section-button';
		button.dataset.sectionIndex = String(index);
		button.dataset.headingId = heading.id;
		button.dataset.sectionTitle = title;
		button.disabled = index !== 'article';
		button.setAttribute('aria-label', `播放${title}`);
		button.setAttribute('aria-pressed', 'false');
		button.title = `播放${title}`;
		button.innerHTML = icons.play;
		button.dataset.icon = 'play';
		heading.append(button);
	};
	const initialize = () => {
		const currentDock = dock();
		const article = document.querySelector('#article-container');
		if (!currentDock || !article) return;
		const title = article.querySelector('#CrawlerTitle');
		if (title) addButton(title, 'article', '整篇文章');
		let index = 0;
		for (const heading of article.querySelectorAll('h2, h3, h4, h5, h6')) {
			if (heading.closest('header, script, style, iframe, audio, video, .aplayer, .mermaid-wrap, .ai-summary, .article-audio-player, .headerlink, pre, li, p, blockquote, figcaption, td, th, figure.highlight')) continue;
			addButton(heading, index, `「${heading.textContent.trim()}」`);
			index += 1;
		}
		refreshAvailability(currentDock);
	};
	const playSelection = async (button, currentDock) => {
		if (button.disabled) return;
		const media = currentDock.querySelector('.article-audio-media');
		const state = stateFor(media);
		const index = button.dataset.sectionIndex === 'article' ? null : Number(button.dataset.sectionIndex);
		if (state.sectionIndex === index && !media.paused) {
			media.pause();
			return;
		}
		if (index === null) {
			if (state.sectionIndex !== null || media.ended) media.currentTime = 0;
			state.sectionIndex = null;
			state.chapter = null;
		} else {
			const chapter = (await chaptersFor(currentDock, voiceFor(currentDock)))[index];
			if (!chapter) return;
			if (state.sectionIndex !== index || media.currentTime < chapter.start || media.currentTime >= chapter.end - 0.05) {
				media.currentTime = chapter.start;
			}
			state.sectionIndex = index;
			state.chapter = chapter;
		}
		media.play().catch(() => setStatus(media, '请点击播放以继续朗读'));
		refreshButtons(media);
	};

	document.addEventListener('click', (event) => {
		const currentDock = dock();
		if (!currentDock) return;
		const sectionButton = event.target.closest('.article-audio-section-button');
		if (sectionButton) {
			playSelection(sectionButton, currentDock).catch((error) =>
				setStatus(currentDock.querySelector('.article-audio-media'), error.message));
			return;
		}
		const trigger = event.target.closest('.article-audio-trigger');
		if (trigger && currentDock.contains(trigger)) {
			setOpen(currentDock, currentDock.querySelector('.article-audio-panel').hidden, true);
			return;
		}
		if (event.target.closest('.article-audio-close') && currentDock.contains(event.target)) {
			setOpen(currentDock, false, true);
			return;
		}
		if (!currentDock.contains(event.target)) setOpen(currentDock, false);
	});
	document.addEventListener('keydown', (event) => {
		if (event.key !== 'Escape') return;
		const currentDock = dock();
		if (currentDock && !currentDock.querySelector('.article-audio-panel').hidden) {
			setOpen(currentDock, false, true);
		}
	});
	document.addEventListener('change', (event) => {
		const currentDock = dock();
		if (!currentDock || !currentDock.contains(event.target)) return;
		const media = currentDock.querySelector('.article-audio-media');
		if (event.target.matches('.article-audio-rate')) {
			media.playbackRate = Number(event.target.value);
			return;
		}
		if (!event.target.matches('.article-audio-voice')) return;
		refreshAvailability(currentDock);
		const source = media.dataset[`${event.target.value}Src`];
		if (!source || media.getAttribute('src') === source) return;
		const state = stateFor(media);
		const previous = pendingSwitches.get(media);
		pendingSwitches.set(media, {
			position: previous?.position ?? media.currentTime,
			sectionIndex: state.sectionIndex,
			chapter: state.chapter,
			rate: media.playbackRate,
			resume: previous?.resume ?? (!media.paused && !media.ended)
		});
		media.pause();
		media.src = source;
		media.load();
	});
	document.addEventListener('loadedmetadata', async (event) => {
		if (!event.target.matches('.article-audio-media')) return;
		const media = event.target;
		const pending = pendingSwitches.get(media);
		if (!pending) return;
		let position = pending.position;
		if (pending.sectionIndex !== null && pending.chapter) {
			try {
				const currentDock = media.closest('.article-audio-dock');
				const chapter = (await chaptersFor(currentDock, voiceFor(currentDock)))[pending.sectionIndex];
				if (pendingSwitches.get(media) !== pending) return;
				if (chapter) {
					const progress = (pending.position - pending.chapter.start) / (pending.chapter.end - pending.chapter.start);
					position = chapter.start + Math.max(0, Math.min(1, progress)) * (chapter.end - chapter.start);
					stateFor(media).chapter = chapter;
				}
			} catch (error) {
				setStatus(media, error.message);
			}
		}
		if (pendingSwitches.get(media) !== pending) return;
		pendingSwitches.delete(media);
		media.playbackRate = pending.rate;
		try {
			media.currentTime = Number.isFinite(media.duration)
				? Math.min(position, Math.max(0, media.duration - 0.1))
				: position;
		} catch (error) {
			setStatus(media, '切换音色后无法恢复播放位置');
		}
		if (pending.resume) media.play().catch(() => setStatus(media, '请点击播放以继续朗读'));
		refreshButtons(media);
	}, true);
	document.addEventListener('timeupdate', (event) => {
		if (!event.target.matches('.article-audio-media')) return;
		const media = event.target;
		const chapter = stateFor(media).chapter;
		if (chapter && !media.paused && media.currentTime >= chapter.end - 0.05) {
			media.pause();
			media.currentTime = chapter.end;
		}
	}, true);
	for (const name of ['play', 'pause', 'ended']) {
		document.addEventListener(name, (event) => {
			if (event.target.matches('.article-audio-media')) refreshButtons(event.target);
		}, true);
	}
	document.addEventListener('loadstart', (event) => {
		if (event.target.matches('.article-audio-media')) setStatus(event.target, '正在加载音频');
	}, true);
	document.addEventListener('canplay', (event) => {
		if (event.target.matches('.article-audio-media')) setStatus(event.target, '');
	}, true);
	document.addEventListener('error', (event) => {
		if (!event.target.matches('.article-audio-media')) return;
		pendingSwitches.delete(event.target);
		setStatus(event.target, '该音色音频暂不可用，请选择其他音色');
	}, true);
	document.addEventListener('pjax:send', () => {
		const media = dock()?.querySelector('.article-audio-media');
		if (media) media.pause();
	});
	document.addEventListener('pjax:complete', initialize);
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize);
	else initialize();
})();
