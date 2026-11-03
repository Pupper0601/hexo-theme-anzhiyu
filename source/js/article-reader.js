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
	const systemSupported = () => Boolean(window.speechSynthesis && window.SpeechSynthesisUtterance);
	const engineFor = (currentDock) => currentDock.querySelector('.article-audio-engine')?.value || 'system';
	const stateFor = (currentDock) => {
		if (!states.has(currentDock)) {
			states.set(currentDock, {
				activeSection: null,
				chunks: [],
				chunkIndex: 0,
				status: 'idle',
				token: 0,
				voices: [],
				sections: { fullText: '', sections: [] },
				worker: null,
				requestId: 0,
				audioContext: null,
				audioQueue: [],
				currentSource: null,
				currentBuffer: null,
				currentOffset: 0,
				startedAt: 0,
				completed: false,
			audioDecodeChain: Promise.resolve()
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
	const formatBytes = (value) => {
		if (!Number.isFinite(value) || value < 0) return '';
		return `${(value / 1024 / 1024).toFixed(value >= 10 * 1024 * 1024 ? 0 : 1)} MB`;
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
			const boundary = Math.max(candidate.lastIndexOf('。'), candidate.lastIndexOf('！'), candidate.lastIndexOf('？'), candidate.lastIndexOf('；'), candidate.lastIndexOf('，'), candidate.lastIndexOf(' '));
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
		const headings = [...article.querySelectorAll(headingSelector)].filter((heading) => !heading.closest('header, script, style, iframe, .aplayer, .mermaid-wrap, .ai-summary, .article-audio-dock, pre, li, p, blockquote, figcaption, td, th, figure.highlight'));
		headings.forEach((heading, index) => {
			const nextHeading = headings[index + 1];
			const range = document.createRange();
			range.setStartAfter(heading);
			if (nextHeading) range.setEndBefore(nextHeading);
			else range.setEndAfter(article);
			sections.push({ id: heading.id, text: normalize(`${heading.textContent || ''} ${textFromFragment(range.cloneContents())}`) });
		});
		return { fullText, sections };
	};
	const voicesFor = (currentDock) => {
		const state = stateFor(currentDock);
		state.voices = systemSupported() ? speech().getVoices() : [];
		return state.voices;
	};
	const populateVoices = (currentDock) => {
		const select = currentDock.querySelector('.article-audio-voice');
		if (!select) return;
		const previous = select.value || 'auto';
		if (engineFor(currentDock) === 'kokoro') {
			select.replaceChildren(new Option('女声', 'female'), new Option('男声', 'male'));
			select.value = ['female', 'male'].includes(previous) ? previous : 'female';
			return;
		}
		select.replaceChildren(new Option('自动选择中文音色', 'auto'));
		voicesFor(currentDock).filter((voice) => voice.lang).sort((left, right) => {
			const leftChinese = /^zh(?:-|$)/i.test(left.lang);
			const rightChinese = /^zh(?:-|$)/i.test(right.lang);
			return Number(rightChinese) - Number(leftChinese) || left.name.localeCompare(right.name);
		}).forEach((voice) => select.append(new Option(`${voice.name} (${voice.lang})`, voice.voiceURI)));
		select.value = [...select.options].some((option) => option.value === previous) ? previous : 'auto';
	};
	const selectedSystemVoice = (currentDock) => {
		const value = currentDock.querySelector('.article-audio-voice')?.value;
		const voices = voicesFor(currentDock);
		if (!value || value === 'auto') return voices.find((voice) => /^zh(?:-|$)/i.test(voice.lang)) || voices[0];
		return voices.find((voice) => voice.voiceURI === value);
	};
	const selectedKokoroVoice = (currentDock) => currentDock.querySelector('.article-audio-voice')?.value === 'male' ? 'zm_009' : 'zf_001';
	const canRead = (currentDock) => engineFor(currentDock) === 'kokoro' || systemSupported();
	const refreshButtons = (currentDock) => {
		const state = stateFor(currentDock);
		const article = document.querySelector('#article-container');
		if (!article) return;
		const playing = state.status === 'playing';
		for (const button of article.querySelectorAll('.article-audio-section-button')) {
			const selected = button.dataset.sectionIndex === String(state.activeSection);
			const active = selected && playing;
			const title = button.dataset.sectionTitle;
			button.classList.toggle('is-playing', active);
			button.setAttribute('aria-pressed', String(active));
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
		if (open) currentDock.querySelector('.article-audio-engine')?.focus();
		if (!open && returnFocus) trigger.focus();
	};
	const rateFor = (currentDock) => Number(currentDock.querySelector('.article-audio-rate')?.value || 1);
	const stopCurrentAudio = (state) => {
		if (!state.currentSource) return;
		const source = state.currentSource;
		state.currentSource = null;
		try { source.stop(); } catch (error) { /* already stopped */ }
		source.disconnect();
	};
	const closeNaturalAudio = (state) => {
		stopCurrentAudio(state);
		state.audioQueue = [];
		state.currentBuffer = null;
		state.currentOffset = 0;
		state.completed = false;
		state.audioDecodeChain = Promise.resolve();
		if (state.worker) state.worker.postMessage({ type: 'cancel' });
	};
	const finishReading = (currentDock, token) => {
		const state = stateFor(currentDock);
		if (state.token !== token) return;
		state.status = 'idle';
		state.activeSection = null;
		setStatus(currentDock, '朗读完成');
		refreshButtons(currentDock);
	};
	const playNaturalQueue = (currentDock, token) => {
		const state = stateFor(currentDock);
		if (state.token !== token || state.status !== 'playing' || state.currentSource) return;
		if (!state.currentBuffer && state.audioQueue.length) state.currentBuffer = state.audioQueue.shift();
		if (!state.currentBuffer) {
			if (state.completed) finishReading(currentDock, token);
			return;
		}
		const source = state.audioContext.createBufferSource();
		source.buffer = state.currentBuffer;
		source.playbackRate.value = rateFor(currentDock);
		source.connect(state.audioContext.destination);
		state.currentSource = source;
		state.startedAt = state.audioContext.currentTime;
		const offset = state.currentOffset;
		state.currentOffset = 0;
		source.onended = () => {
			if (state.currentSource !== source) return;
			state.currentSource = null;
			state.currentBuffer = null;
			playNaturalQueue(currentDock, token);
		};
		source.start(0, offset);
		setStatus(currentDock, '正在播放自然音色');
	};
	const handleWorkerAudio = async (currentDock, data) => {
		const state = stateFor(currentDock);
		if (data.requestId !== state.requestId || !state.audioContext) return;
		state.audioDecodeChain = state.audioDecodeChain.then(async () => {
			if (data.requestId !== state.requestId) return;
			const buffer = await state.audioContext.decodeAudioData(await data.audio.arrayBuffer());
			if (data.requestId !== state.requestId) return;
			state.audioQueue.push(buffer);
			playNaturalQueue(currentDock, state.token);
		}).catch(() => setStatus(currentDock, '自然音色音频解码失败'));
	};
	const fallbackToSystem = (currentDock, reason) => {
		const state = stateFor(currentDock);
		if (state.status === 'idle') return;
		const selection = state.activeSection ?? 'article';
		const engine = currentDock.querySelector('.article-audio-engine');
		if (engine) engine.value = 'system';
		populateVoices(currentDock);
		closeNaturalAudio(state);
		state.status = 'idle';
		startReading(currentDock, selection);
		setStatus(currentDock, `${reason || '自然音色不可用'}，当前使用系统语音`);
	};
	const ensureWorker = (currentDock) => {
		const state = stateFor(currentDock);
		if (state.worker) return state.worker;
		const worker = new Worker(currentDock.dataset.workerSrc, { type: 'module' });
		worker.addEventListener('message', (event) => {
			const data = event.data || {};
			if (data.type === 'audio') handleWorkerAudio(currentDock, data);
			else if (data.type === 'status') setStatus(currentDock, data.message || '正在准备自然音色');
			else if (data.type === 'progress') {
				const file = data.file?.split('/').pop() || '自然音色模型';
				const total = formatBytes(data.total);
				const loaded = formatBytes(data.loaded);
				const numericPercent = Number(data.percent);
				const percentValue = Number.isFinite(numericPercent)
					? numericPercent <= 1 ? numericPercent * 100 : numericPercent
					: null;
				const percent = percentValue === null ? '' : ` ${Math.floor(percentValue)}%`;
				setStatus(currentDock, total && loaded
					? `正在下载 ${file}：${loaded} / ${total}${percent}`
					: `正在加载 ${file}${percent}`);
			}
			else if (data.type === 'complete' && data.requestId === state.requestId) {
				state.completed = true;
				playNaturalQueue(currentDock, state.token);
			} else if (data.type === 'error' && (!data.requestId || data.requestId === state.requestId)) fallbackToSystem(currentDock, data.message);
		});
		worker.addEventListener('error', () => fallbackToSystem(currentDock, '自然音色加载失败'));
		state.worker = worker;
		return worker;
	};
	const speakSystemNext = (currentDock, token) => {
		const state = stateFor(currentDock);
		if (state.token !== token || state.status !== 'playing') return;
		const text = state.chunks[state.chunkIndex];
		if (!text) return finishReading(currentDock, token);
		state.chunkIndex += 1;
		const utterance = new SpeechSynthesisUtterance(text);
		const voice = selectedSystemVoice(currentDock);
		if (voice) {
			utterance.voice = voice;
			utterance.lang = voice.lang;
		} else utterance.lang = 'zh-CN';
		utterance.rate = rateFor(currentDock);
		utterance.onend = () => speakSystemNext(currentDock, token);
		utterance.onerror = (event) => {
			if (state.token !== token || event.error === 'canceled' || event.error === 'interrupted') return;
			finishReading(currentDock, token);
		};
		setStatus(currentDock, `正在朗读 ${state.chunkIndex}/${state.chunks.length}`);
		speech().speak(utterance);
	};
	const startReading = async (currentDock, selection) => {
		if (!canRead(currentDock)) return setStatus(currentDock, '当前浏览器不支持实时朗读');
		const state = stateFor(currentDock);
		const text = selection === 'article' ? state.sections.fullText : state.sections.sections[Number(selection)]?.text;
		const chunks = splitText(text || '');
		if (!chunks.length) return setStatus(currentDock, '文章没有可朗读的文字');
		stopReading(currentDock, '');
		state.token += 1;
		state.activeSection = selection;
		state.chunks = chunks;
		state.chunkIndex = 0;
		state.status = 'playing';
		refreshButtons(currentDock);
		if (engineFor(currentDock) === 'system') return speakSystemNext(currentDock, state.token);
		try {
			state.audioContext ||= new AudioContext();
			await state.audioContext.resume();
			state.requestId += 1;
			state.audioQueue = [];
			state.currentBuffer = null;
			state.completed = false;
			ensureWorker(currentDock).postMessage({ type: 'speak', requestId: state.requestId, text, voice: selectedKokoroVoice(currentDock), speed: rateFor(currentDock) });
			setStatus(currentDock, '首次使用需下载约 127 MB 模型，请保持页面打开');
		} catch (error) {
			fallbackToSystem(currentDock, '自然音色初始化失败');
		}
	};
	const pauseReading = (currentDock) => {
		const state = stateFor(currentDock);
		if (engineFor(currentDock) === 'system') speech().pause();
		else if (state.currentSource) {
			state.currentOffset += (state.audioContext.currentTime - state.startedAt) * rateFor(currentDock);
			stopCurrentAudio(state);
		}
		state.status = 'paused';
		setStatus(currentDock, '朗读已暂停');
		refreshButtons(currentDock);
	};
	const resumeReading = async (currentDock) => {
		const state = stateFor(currentDock);
		try {
			if (engineFor(currentDock) === 'system') speech().resume();
			else {
				await state.audioContext.resume();
				state.status = 'playing';
				playNaturalQueue(currentDock, state.token);
			}
			state.status = 'playing';
			setStatus(currentDock, '继续朗读');
			refreshButtons(currentDock);
		} catch (error) {
			setStatus(currentDock, '无法恢复朗读，请重新播放');
		}
	};
	const stopReading = (currentDock, message = '朗读已停止') => {
		const state = stateFor(currentDock);
		state.token += 1;
		state.requestId += 1;
		if (systemSupported()) speech().cancel();
		if (state.worker) state.worker.postMessage({ type: 'cancel' });
		closeNaturalAudio(state);
		state.activeSection = null;
		state.chunks = [];
		state.chunkIndex = 0;
		state.status = 'idle';
		setStatus(currentDock, message);
		refreshButtons(currentDock);
	};
	const addButton = (heading, index, title, currentDock) => {
		if (heading.querySelector('.article-audio-section-button')) return;
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'article-audio-section-button';
		button.dataset.sectionIndex = String(index);
		button.dataset.headingId = heading.id;
		button.dataset.sectionTitle = title;
		button.disabled = !canRead(currentDock);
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
		if (title) addButton(title, 'article', '整篇文章', currentDock);
		let index = 0;
		for (const heading of article.querySelectorAll(headingSelector)) {
			if (heading.closest('header, script, style, iframe, .aplayer, .mermaid-wrap, .ai-summary, .article-audio-dock, .headerlink, pre, li, p, blockquote, figcaption, td, th, figure.highlight')) continue;
			addButton(heading, index, `「${normalize(heading.textContent || '')}」`, currentDock);
			index += 1;
		}
		populateVoices(currentDock);
		if (!canRead(currentDock)) setStatus(currentDock, '当前浏览器不支持实时朗读');
		refreshButtons(currentDock);
	};

	document.addEventListener('click', (event) => {
		const currentDock = dock();
		if (!currentDock) return;
		const sectionButton = event.target.closest('.article-audio-section-button');
		if (sectionButton) {
			const state = stateFor(currentDock);
			if (state.status === 'playing' && state.activeSection === sectionButton.dataset.sectionIndex) pauseReading(currentDock);
			else if (state.status === 'paused' && state.activeSection === sectionButton.dataset.sectionIndex) resumeReading(currentDock);
			else startReading(currentDock, sectionButton.dataset.sectionIndex);
			return;
		}
		if (event.target.closest('.article-audio-play') && currentDock.contains(event.target)) {
			const state = stateFor(currentDock);
			if (state.status === 'playing') pauseReading(currentDock);
			else if (state.status === 'paused') resumeReading(currentDock);
			else startReading(currentDock, 'article');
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
		if (event.target.matches('.article-audio-engine')) {
			if (state.status !== 'idle') stopReading(currentDock, '');
			populateVoices(currentDock);
			return;
		}
		if (event.target.matches('.article-audio-voice')) {
			if (state.status !== 'idle') startReading(currentDock, state.activeSection ?? 'article');
			else setStatus(currentDock, '已切换朗读音色');
			return;
		}
		if (event.target.matches('.article-audio-rate') && state.status !== 'idle') startReading(currentDock, state.activeSection ?? 'article');
	});
	if (window.speechSynthesis) window.speechSynthesis.addEventListener('voiceschanged', () => {
		const currentDock = dock();
		if (currentDock && engineFor(currentDock) === 'system') populateVoices(currentDock);
	});
	document.addEventListener('pjax:send', () => {
		const currentDock = dock();
		if (currentDock) stopReading(currentDock, '');
	});
	document.addEventListener('pjax:complete', initialize);
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize);
	else initialize();
})();
