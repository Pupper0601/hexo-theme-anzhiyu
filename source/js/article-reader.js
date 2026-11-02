(() => {
	if (window.articleAudioInitialized) return;
	window.articleAudioInitialized = true;

	const icons = {
		play: '<i class="fa-solid fa-play" aria-hidden="true"></i>',
		pause: '<i class="fa-solid fa-pause" aria-hidden="true"></i>'
	};
	const states = new WeakMap();
	const excludedSelector = 'script, style, iframe, .aplayer, .mermaid-wrap, .ai-summary, .article-audio-dock, .headerlink, button';
	const headingSelector = 'h2, h3, h4, h5, h6';
	const chunkLimit = 180;

	const dock = () => document.querySelector('.article-audio-dock');
	const speech = () => window.speechSynthesis;
	const supported = () => Boolean(window.speechSynthesis && window.SpeechSynthesisUtterance);
	const stateFor = (currentDock) => {
		if (!states.has(currentDock)) {
			states.set(currentDock, {
				activeSection: null,
				chunks: [],
				chunkIndex: 0,
				status: 'idle',
				token: 0,
				voices: [],
				sections: { fullText: '', sections: [] }
			});
		}
		return states.get(currentDock);
	};
	const setStatus = (currentDock, message) => {
		const status = currentDock?.querySelector('.article-audio-status');
		const progress = currentDock?.querySelector('.article-audio-progress');
		if (status) status.textContent = message;
		if (progress && message) progress.textContent = message;
	};
	const setPlayButton = (currentDock, playing) => {
		const button = currentDock?.querySelector('.article-audio-play');
		if (!button) return;
		button.innerHTML = icons[playing ? 'pause' : 'play'];
		button.setAttribute('aria-label', playing ? '暂停朗读' : '开始朗读');
		button.title = playing ? '暂停朗读' : '开始朗读';
	};
	const normalize = (value) => value.replace(/\s+/g, ' ').trim();
	const splitText = (value) => {
		const text = normalize(value);
		if (!text) return [];
		const chunks = [];
		let rest = text;
		while (rest.length > chunkLimit) {
			const candidate = rest.slice(0, chunkLimit);
			const boundary = Math.max(
				candidate.lastIndexOf('。'),
				candidate.lastIndexOf('！'),
				candidate.lastIndexOf('？'),
				candidate.lastIndexOf('；'),
				candidate.lastIndexOf('，'),
				candidate.lastIndexOf(' ')
			);
			const cut = boundary > chunkLimit * 0.45 ? boundary + 1 : chunkLimit;
			chunks.push(rest.slice(0, cut).trim());
			rest = rest.slice(cut).trim();
		}
		if (rest) chunks.push(rest);
		return chunks;
	};
	const textFromFragment = (fragment) => {
		const wrapper = document.createElement('div');
		wrapper.append(fragment);
		wrapper.querySelectorAll(excludedSelector).forEach((node) => node.remove());
		return normalize(wrapper.textContent || '');
	};
	const collectSections = (article) => {
		const title = article.querySelector('#CrawlerTitle');
		const body = article.cloneNode(true);
		body.querySelector('header')?.remove();
		body.querySelectorAll(excludedSelector).forEach((node) => node.remove());
		const fullText = normalize(`${title?.textContent || ''} ${body.textContent || ''}`);
		const sections = [];
		const headings = [...article.querySelectorAll(headingSelector)].filter((heading) =>
			!heading.closest('header, script, style, iframe, .aplayer, .mermaid-wrap, .ai-summary, .article-audio-dock, pre, li, p, blockquote, figcaption, td, th, figure.highlight'));
		headings.forEach((heading, index) => {
			const nextHeading = headings[index + 1];
			const range = document.createRange();
			range.setStartAfter(heading);
			if (nextHeading) range.setEndBefore(nextHeading);
			else range.setEndAfter(article);
			const content = textFromFragment(range.cloneContents());
			const headingText = normalize(heading.textContent || '');
			sections.push({
				id: heading.id,
				text: normalize(`${headingText} ${content}`)
			});
		});
		return { fullText, sections };
	};
	const voicesFor = (currentDock) => {
		const state = stateFor(currentDock);
		state.voices = supported() ? speech().getVoices() : [];
		return state.voices;
	};
	const populateVoices = (currentDock) => {
		const select = currentDock.querySelector('.article-audio-voice');
		if (!select) return;
		const previous = select.value || 'auto';
		const voices = voicesFor(currentDock);
		select.replaceChildren(new Option('自动选择中文音色', 'auto'));
		const sorted = [...voices].sort((left, right) => {
			const leftChinese = /^zh(?:-|$)/i.test(left.lang);
			const rightChinese = /^zh(?:-|$)/i.test(right.lang);
			return Number(rightChinese) - Number(leftChinese) || left.name.localeCompare(right.name);
		});
		sorted.forEach((voice) => {
			const language = voice.lang ? ` (${voice.lang})` : '';
			select.append(new Option(`${voice.name}${language}`, voice.voiceURI));
		});
		select.value = [...select.options].some((option) => option.value === previous) ? previous : 'auto';
	};
	const selectedVoice = (currentDock) => {
		const value = currentDock.querySelector('.article-audio-voice')?.value;
		const voices = voicesFor(currentDock);
		if (!value || value === 'auto') return voices.find((voice) => /^zh(?:-|$)/i.test(voice.lang)) || voices[0];
		return voices.find((voice) => voice.voiceURI === value);
	};
	const refreshButtons = (currentDock) => {
		const state = stateFor(currentDock);
		const article = document.querySelector('#article-container');
		if (!article) return;
		const playing = state.status === 'playing';
		for (const button of article.querySelectorAll('.article-audio-section-button')) {
			const selected = button.dataset.sectionIndex === String(state.activeSection);
			const active = selected && playing;
			button.classList.toggle('is-playing', active);
			button.setAttribute('aria-pressed', String(active));
			const title = button.dataset.sectionTitle;
			button.setAttribute('aria-label', `${active ? '暂停' : '播放'}${title}`);
			button.title = `${active ? '暂停' : '播放'}${title}`;
			button.innerHTML = icons[active ? 'pause' : 'play'];
		}
		setPlayButton(currentDock, playing);
	};
	const setOpen = (currentDock, open, returnFocus = false) => {
		const trigger = currentDock.querySelector('.article-audio-trigger');
		const panel = currentDock.querySelector('.article-audio-panel');
		panel.hidden = !open;
		trigger.setAttribute('aria-expanded', String(open));
		trigger.setAttribute('aria-label', open ? '关闭朗读设置' : '打开朗读设置');
		if (open) currentDock.querySelector('.article-audio-voice')?.focus();
		if (!open && returnFocus) trigger.focus();
	};
	const stopReading = (currentDock, message = '朗读已停止') => {
		const state = stateFor(currentDock);
		state.token += 1;
		if (supported()) speech().cancel();
		state.activeSection = null;
		state.chunks = [];
		state.chunkIndex = 0;
		state.status = 'idle';
		setStatus(currentDock, message);
		refreshButtons(currentDock);
	};
	const finishReading = (currentDock, token) => {
		const state = stateFor(currentDock);
		if (state.token !== token) return;
		state.status = 'idle';
		state.activeSection = null;
		setStatus(currentDock, '朗读完成');
		refreshButtons(currentDock);
	};
	const speakNext = (currentDock, token) => {
		const state = stateFor(currentDock);
		if (state.token !== token || state.status !== 'playing') return;
		const chunk = state.chunks[state.chunkIndex];
		if (!chunk) {
			finishReading(currentDock, token);
			return;
		}
		state.chunkIndex += 1;
		const utterance = new SpeechSynthesisUtterance(chunk);
		const voice = selectedVoice(currentDock);
		if (voice) {
			utterance.voice = voice;
			utterance.lang = voice.lang;
		} else {
			utterance.lang = 'zh-CN';
		}
		utterance.rate = Number(currentDock.querySelector('.article-audio-rate')?.value || 1);
		utterance.onend = () => speakNext(currentDock, token);
		utterance.onerror = (event) => {
			if (state.token !== token || event.error === 'canceled' || event.error === 'interrupted') return;
			stopReading(currentDock, '朗读失败，请重试');
		};
		setStatus(currentDock, `正在朗读 ${state.chunkIndex}/${state.chunks.length}`);
		speech().speak(utterance);
	};
	const startReading = (currentDock, selection) => {
		if (!supported()) {
			setStatus(currentDock, '当前浏览器不支持实时朗读');
			return;
		}
		const state = stateFor(currentDock);
		const text = selection === 'article'
			? state.sections.fullText
			: state.sections.sections[Number(selection)]?.text;
		const chunks = splitText(text || '');
		if (!chunks.length) {
			setStatus(currentDock, '文章没有可朗读的文字');
			return;
		}
		stopReading(currentDock, '');
		state.token += 1;
		state.activeSection = selection;
		state.chunks = chunks;
		state.chunkIndex = 0;
		state.status = 'playing';
		refreshButtons(currentDock);
		speakNext(currentDock, state.token);
	};
	const toggleReading = (currentDock, selection = 'article') => {
		if (!supported()) {
			setStatus(currentDock, '当前浏览器不支持实时朗读');
			return;
		}
		const state = stateFor(currentDock);
		if (state.status === 'playing' && state.activeSection === selection) {
			speech().pause();
			state.status = 'paused';
			setStatus(currentDock, '朗读已暂停');
			refreshButtons(currentDock);
			return;
		}
		if (state.status === 'paused' && state.activeSection === selection) {
			speech().resume();
			state.status = 'playing';
			setStatus(currentDock, '继续朗读');
			refreshButtons(currentDock);
			return;
		}
		startReading(currentDock, selection);
	};
	const addButton = (heading, index, title) => {
		if (heading.querySelector('.article-audio-section-button')) return;
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'article-audio-section-button';
		button.dataset.sectionIndex = String(index);
		button.dataset.headingId = heading.id;
		button.dataset.sectionTitle = title;
		button.disabled = !supported();
		button.setAttribute('aria-label', `播放${title}`);
		button.setAttribute('aria-pressed', 'false');
		button.title = `播放${title}`;
		button.innerHTML = icons.play;
		heading.append(button);
	};
	const initialize = () => {
		const currentDock = dock();
		const article = document.querySelector('#article-container');
		if (!currentDock || !article) return;
		const state = stateFor(currentDock);
		state.sections = collectSections(article);
		const title = article.querySelector('#CrawlerTitle');
		if (title) addButton(title, 'article', '整篇文章');
		let index = 0;
		for (const heading of article.querySelectorAll(headingSelector)) {
			if (heading.closest('header, script, style, iframe, .aplayer, .mermaid-wrap, .ai-summary, .article-audio-dock, .headerlink, pre, li, p, blockquote, figcaption, td, th, figure.highlight')) continue;
			addButton(heading, index, `「${normalize(heading.textContent || '')}」`);
			index += 1;
		}
		populateVoices(currentDock);
		if (!supported()) setStatus(currentDock, '当前浏览器不支持实时朗读');
		refreshButtons(currentDock);
	};

	document.addEventListener('click', (event) => {
		const currentDock = dock();
		if (!currentDock) return;
		const sectionButton = event.target.closest('.article-audio-section-button');
		if (sectionButton) {
			toggleReading(currentDock, sectionButton.dataset.sectionIndex);
			return;
		}
		if (event.target.closest('.article-audio-play') && currentDock.contains(event.target)) {
			toggleReading(currentDock);
			return;
		}
		if (event.target.closest('.article-audio-stop') && currentDock.contains(event.target)) {
			stopReading(currentDock);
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
		if (currentDock && !currentDock.querySelector('.article-audio-panel').hidden) setOpen(currentDock, false, true);
	});
	document.addEventListener('change', (event) => {
		const currentDock = dock();
		if (!currentDock || !currentDock.contains(event.target)) return;
		const state = stateFor(currentDock);
		if (event.target.matches('.article-audio-voice')) {
			if (state.status !== 'idle') startReading(currentDock, state.activeSection ?? 'article');
			else setStatus(currentDock, '已切换朗读音色');
			return;
		}
		if (event.target.matches('.article-audio-rate') && state.status !== 'idle') {
			startReading(currentDock, state.activeSection ?? 'article');
		}
	});
	if (window.speechSynthesis) window.speechSynthesis.onvoiceschanged = () => {
		const currentDock = dock();
		if (currentDock) populateVoices(currentDock);
	};
	document.addEventListener('pjax:send', () => {
		const currentDock = dock();
		if (currentDock) stopReading(currentDock, '');
	});
	document.addEventListener('pjax:complete', initialize);
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize);
	else initialize();
})();
