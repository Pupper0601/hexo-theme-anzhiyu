/**
 * AnZhiYu
 * lazyload
 * replace src to data-lazy-src
 */

"use strict";

const urlFor = require("hexo-util").url_for.bind(hexo);

const thumbnailHosts = new Set(["img.pupper.cn", "top-img.pupper.cn"]);
const thumbnailSuffix = "imageMogr2/thumbnail/480x/format/webp/quality/35";

const getThumbnailUrl = source => {
  try {
    const parsed = new URL(source, hexo.config.url);
    if (!thumbnailHosts.has(parsed.hostname)) return "";
    if (/\.svg$/i.test(parsed.pathname)) return "";
    const normalized = parsed.toString();
    return `${normalized}${normalized.includes("?") ? "&" : "?"}${thumbnailSuffix}`;
  } catch (error) {
    return "";
  }
};

const lazyload = htmlContent => {
  const error_img = hexo.theme.config.error_img.post_page
  const bg = hexo.theme.config.lazyload.placeholder
    ? urlFor(hexo.theme.config.lazyload.placeholder)
    : "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  return htmlContent.replace(/<img\b([^>]*?)\s+src=(['"])([^'"]*)\2([^>]*)>/gi, (match, before, quote, source, after) => {
    const attributes = `${before} ${after}`;
    if (/\bclass\s*=\s*['"][^'"]*\bnolazyload\b[^'"]*['"]/i.test(attributes)) return match;
    if (/\bdata-lazy-src\s*=/i.test(attributes)) return match;

    const thumbnail = getThumbnailUrl(source);
    const placeholder = thumbnail ? ` data-lazy-placeholder=${quote}${thumbnail}${quote}` : "";
    return `<img${before} src=${quote}${bg}${quote} onerror="this.onerror=null,this.src=&quot;${error_img}&quot;" data-lazy-src=${quote}${source}${quote}${placeholder}${after}>`;
  });
}

hexo.extend.filter.register('after_render:html', data => {
  const { enable, field } = hexo.theme.config.lazyload
  if (!enable || field !== 'site') return
  return lazyload(data)
})

hexo.extend.filter.register('after_post_render', data => {
  const { enable, field } = hexo.theme.config.lazyload
  if (!enable || field !== 'post') return
  data.content = lazyload(data.content)
  return data
})
