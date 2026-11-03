const PACKAGE_URL = 'https://cdn.jsdelivr.net/npm/@uzen/kokoro-js@1.2.4/dist/kokoro.web.js';
const MODEL_ID = 'onnx-community/Kokoro-82M-v1.1-zh-ONNX';
const VOICE_PATH = 'https://huggingface.co/onnx-community/Kokoro-82M-v1.1-zh-ONNX/resolve/main/voices';

let tts;
let loading;
let activeRequest = 0;

const loadModel = async () => {
	if (tts) return tts;
	if (loading) return loading;
	loading = (async () => {
		postMessage({ type: 'status', status: 'loading', message: '正在加载自然音色模型' });
		const { KokoroTTS } = await import(PACKAGE_URL);
		const devices = typeof navigator !== 'undefined' && navigator.gpu ? ['webgpu', 'wasm'] : ['wasm'];
		let lastError;
		for (const device of devices) {
			try {
				const model = await KokoroTTS.from_pretrained(MODEL_ID, {
					dtype: 'q8',
					device,
					voicePath: VOICE_PATH,
					progress_callback: (progress) => postMessage({
						type: 'progress',
						file: progress.file,
						status: progress.status,
						loaded: progress.loaded,
						total: progress.total,
						percent: progress.progress
					})
				});
				postMessage({ type: 'status', status: 'ready', device, message: `自然音色模型已就绪（${device}）` });
				return model;
			} catch (error) {
				lastError = error;
			}
		}
		throw lastError;
	})();
	try {
		tts = await loading;
		return tts;
	} finally {
		loading = null;
	}
};

self.addEventListener('message', async ({ data }) => {
	if (!data || !data.type) return;
	if (data.type === 'load') {
		try {
			await loadModel();
		} catch (error) {
			postMessage({ type: 'error', message: error instanceof Error ? error.message : '自然音色模型加载失败' });
		}
		return;
	}
	if (data.type === 'cancel') {
		activeRequest += 1;
		return;
	}
	if (data.type !== 'speak') return;
	activeRequest = data.requestId;
	try {
		const model = await loadModel();
		const stream = model.stream(data.text, {
			voice: data.voice || 'zf_001',
			speed: Number(data.speed) || 1,
			maxChunkLength: 180
		});
		for await (const chunk of stream) {
			if (activeRequest !== data.requestId) return;
			postMessage({ type: 'audio', requestId: data.requestId, text: chunk.text, audio: chunk.audio.toBlob() });
		}
		if (activeRequest !== data.requestId) return;
		postMessage({ type: 'complete', requestId: data.requestId });
	} catch (error) {
		postMessage({ type: 'error', requestId: data.requestId, message: error instanceof Error ? error.message : '自然音色生成失败' });
	}
});
