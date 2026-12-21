'use strict';

const cheerio = require('cheerio');
const urlFor = require('hexo-util').url_for.bind(hexo);

const MIN_POST_BYTES = 48 * 1024;
const TARGET_CHUNK_BYTES = 24 * 1024;
const progressivePosts = new Map();

const byteLength = value => Buffer.byteLength(value, 'utf8');

const escapeAttribute = value => String(value)
	.replace(/&/g, '&amp;')
	.replace(/"/g, '&quot;')
	.replace(/</g, '&lt;')
	.replace(/>/g, '&gt;');

const getChunkTargets = html => {
	const targets = [];
	const pattern = /\sid=["']([^"']+)["']/g;
	let match;

	while ((match = pattern.exec(html))) targets.push(match[1]);
	return targets;
};

const splitContent = content => {
	if (byteLength(content) < MIN_POST_BYTES) return [content];

	const $ = cheerio.load(`<div id="progressive-root">${content}</div>`, null, false);
	const sections = [];
	let current = [];
	let currentBytes = 0;

	$('#progressive-root').contents().each((_, node) => {
		const html = $.html(node);
		const isHeading = node.type === 'tag' && /^h[23]$/.test(node.name);

		if (isHeading && current.length && currentBytes >= TARGET_CHUNK_BYTES) {
			sections.push(current.join(''));
			current = [];
			currentBytes = 0;
		}

		current.push(html);
		currentBytes += byteLength(html);
	});

	if (current.length) sections.push(current.join(''));
	return sections.length > 1 ? sections : [content];
};

const getChunkPath = (postPath, index) => {
	const basePath = postPath.replace(/\.html?$/, '').replace(/\/$/, '');
	return `${basePath}/__content-${index}.html`;
};

const preparePost = post => {
	if (!post.content) {
		return;
	}

	const chunks = splitContent(post.content);
	if (chunks.length === 1) return;

	const progressiveChunks = chunks.slice(1).map((content, index) => {
		const path = getChunkPath(post.path, index + 1);
		const targets = getChunkTargets(content).join(',');
		const source = urlFor(path);
		const targetAttribute = targets ? ` data-progressive-targets="${escapeAttribute(targets)}"` : '';

		return {
			path,
			content,
			placeholder: `<div class="progressive-post-chunk" data-progressive-src="${escapeAttribute(source)}"${targetAttribute} aria-busy="true"><span>继续阅读时自动加载</span></div>`
		};
	});
	progressivePosts.set(post.path, {
		initialContent: chunks[0] + progressiveChunks.map(chunk => chunk.placeholder).join(''),
		chunks: progressiveChunks
	});
};

hexo.extend.filter.register('before_generate', () => {
	progressivePosts.clear();
	const posts = hexo.locals.get('posts');
	if (!posts) return;

	posts.toArray().forEach(preparePost);
});

hexo.extend.filter.register('template_locals', locals => {
	const progressive = progressivePosts.get(locals.page?.path);
	if (!progressive) return locals;

	locals.page.progressive_enabled = true;
	locals.page.progressive_initial_content = progressive.initialContent;
	return locals;
});

hexo.extend.generator.register('progressive-post-content', locals => {
	return Array.from(progressivePosts.values()).flatMap(progressive => {
		return progressive.chunks.map(chunk => ({
			path: chunk.path,
			data: chunk.content
		}));
	});
});
