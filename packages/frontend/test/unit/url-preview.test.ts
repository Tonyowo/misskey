/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as mfm from 'mfm-js';
import { describe, test, assert, afterEach } from 'vitest';
import { render, cleanup, type RenderResult } from '@testing-library/vue';
import type { SummalyResult } from '@misskey-dev/summaly';
import { components } from '@/components/index.js';
import { directives } from '@/directives/index.js';
import { editorialSources, editorialFooter, extractUrlFromMfm, hasInlinePreview, withoutPreviewLines } from '@/utility/extract-url-from-mfm.js';
import MkUrlPreview from '@/components/MkUrlPreview.vue';

describe('standalone note links', () => {
	const link = 'https://example.org/a';
	const ready = new Set([link]);

	test('keeps external destinations in place before and after a card loads', () => {
		for (const text of [link, '正文\n\n#电影 #游戏\n' + link + '\n' + link, '前文\n' + link + '\n后文']) {
			const nodes = mfm.parse(text);
			assert.strictEqual(withoutPreviewLines(nodes, new Set()), nodes);
			assert.strictEqual(withoutPreviewLines(nodes, ready), nodes);
			assert.deepEqual(extractUrlFromMfm(nodes), [link]);
		}
	});

	test('only replaces standalone local work links after their cards load', () => {
		const work = window.location.origin + '/works/9f6258a9-0750-41e5-81e8-bf3963513f83';
		const nodes = mfm.parse('前文\n' + work + '\n后文');
		assert.strictEqual(withoutPreviewLines(nodes, new Set()), nodes);
		assert.equal(mfm.toString(withoutPreviewLines(nodes, new Set([work]))), '前文\n后文');
		const named = mfm.parse('正文\n来源：' + work);
		assert.strictEqual(withoutPreviewLines(named, new Set([work])), named);
	});

	test.each(['来源：', '来源: ', '來源： '])('keeps a standalone %s line in the original post', label => {
		const nodes = mfm.parse('正文\n\n' + label + link + '\n\n#电影');
		assert.strictEqual(withoutPreviewLines(nodes, ready), nodes);
	});

	test.each(['原始来源：' + link, '来源：' + link + ' 说明', '来源：' + link + '#chapter', '#电影 来源：' + link, '来源 ' + link, link + ' 说明', '#电影 ' + link, link + ' #电影', '[电影](' + link + ')', '> ' + link, link + '#chapter', link + '?review=2', '`' + link + '`'])('keeps context in %s', text => {
		const nodes = mfm.parse(text);
		assert.strictEqual(withoutPreviewLines(nodes, ready), nodes);
	});

	test('keeps named sources and topics outside folded text independent of card state', () => {
		const other = 'https://example.org/b';
		const text = '正文\n开发者专访：' + link + '\n上线公告：' + other + '\n\n#游戏资讯 #游戏';
		const nodes = mfm.parse(text);
		const captions = editorialSources(nodes);
		assert.equal(captions.get(link), '开发者专访');
		assert.equal(captions.get(other), '上线公告');
		for (const urls of [[], [link], [link, other]]) {
			const view = editorialFooter(withoutPreviewLines(nodes, new Set(urls)));
			assert.equal(mfm.toString(view.body), '正文');
			assert.equal(mfm.toString(view.topics), '#游戏资讯 #游戏');
			assert.deepEqual(view.sources, [
				{ label: '开发者专访', url: link, host: 'example.org' },
				{ label: '上线公告', url: other, host: 'example.org' },
			]);
		}
		assert.equal(mfm.toString(nodes), text);
	});

	test('never drops captions with repeated destinations, paragraphs or inline hashtags', () => {
		const nodes = mfm.parse('原文：' + link + '\n专访：' + link + '\n正文 #游戏');
		assert.equal(editorialSources(nodes).size, 0);
		assert.deepEqual(editorialFooter(nodes).topics, []);
		assert.deepEqual(editorialFooter(nodes).sources, []);
		assert.deepEqual(editorialFooter(mfm.parse('原文：' + link + '\n专访：' + link)).sources, []);
		assert.equal(editorialSources(mfm.parse('公告：' + link + ' 详情')).size, 0);
	});

	test('groups fragments for preview requests but keeps separate query destinations', () => {
		const nodes = mfm.parse([link, link + '#part', link + '?review=1', link + '?review=2'].join('\n'));
		assert.deepEqual(extractUrlFromMfm(nodes), [link, link + '?review=1', link + '?review=2']);
		assert.include(mfm.toString(withoutPreviewLines(nodes, ready)), '#part');
	});
});

describe('MkUrlPreview', () => {
	test('only suppresses hover for matching cards within the same note', () => {
		const note = document.createElement('div');
		note.setAttribute('data-preview-scope', '');
		note.innerHTML = '<a></a><div data-inline-previews><div data-preview-url="https://example.org/a#1"></div></div><div data-preview-scope><a></a></div>';
		const [link, quote] = note.querySelectorAll('a');
		assert.isTrue(hasInlinePreview(link, 'https://example.org/a#2'));
		assert.isFalse(hasInlinePreview(link, 'https://example.org/b'));
		assert.isFalse(hasInlinePreview(quote, 'https://example.org/a'));
		note.querySelector('[data-inline-previews]')?.remove();
		assert.isFalse(hasInlinePreview(link, 'https://example.org/a'));
	});

	const renderPreviewBy = async (summary: Partial<SummalyResult>, status = 200, compact = false, leadImage = false): Promise<RenderResult> => {
		if (!summary.player) {
			summary.player = {
				url: null,
				width: null,
				height: null,
				allow: [],
			};
		}

		fetchMock.mockOnceIf((req) => {
			const url = new URL(req.url);
			return url.pathname === '/url';
		}, () => {
			return {
				status,
				body: JSON.stringify(summary),
			};
		});

		const result = render(MkUrlPreview, {
			props: { url: summary.url!, compact, leadImage },
			global: { directives, components },
		});

		await new Promise<void>(resolve => {
			const observer = new MutationObserver(() => {
				resolve();
				observer.disconnect();
			});
			observer.observe(result.container, { childList: true, subtree: true });
		});

		return result;
	};

	const renderAndOpenPreview = async (summary: Partial<SummalyResult>): Promise<HTMLIFrameElement | null> => {
		const mkUrlPreview = await renderPreviewBy(summary);
		const buttons = mkUrlPreview.getAllByRole('button');
		buttons[0].click();
		// Wait for the click event to be fired
		await Promise.resolve();

		return mkUrlPreview.container.querySelector('iframe');
	};

	afterEach(() => {
		fetchMock.resetMocks();
		cleanup();
	});

	test('keeps a clickable host without repeating the raw URL or exposing its query on failure', async () => {
		const url = 'https://example.org/story?token=private#section';
		for (const preview of [
			await renderPreviewBy({ url }, 503),
			await renderPreviewBy({ url }),
			await renderPreviewBy({ url, title: url, icon: '/icon' }),
		]) {
			assert.equal(preview.container.textContent?.trim(), 'example.org');
			assert.equal(preview.container.querySelector('[data-preview-url] a')?.getAttribute('href'), url);
		}
	});

	test.each(['未获取到详情 · 链接路径：story', '未获取到详情，请打开原链接查看', '未获取到正文，请打开原链接查看', '未获取到该词条的摘要'])('shows site and domain for %s', async description => {
		const { container } = await renderPreviewBy({
			url: 'https://example.org/story', title: 'Example · 新闻', description, sitename: 'Example', icon: '/icon',
		});
		assert.equal(container.querySelector('h1')?.textContent, 'Example');
		assert.equal(container.querySelector('footer')?.textContent, 'example.org');
		assert.notInclude(container.textContent, '未获取到');
		assert.exists(container.querySelector('img[src="/icon"]'));
	});

	test('shows a real title with the site icon and no invented summary', async () => {
		const { container } = await renderPreviewBy({ url: 'https://example.org/news', title: 'Story', sitename: 'Example', icon: '/logo' });
		assert.equal(container.querySelector('h1')?.textContent, 'Story');
		assert.equal(container.querySelector('footer')?.textContent, 'Example');
		assert.notExists(container.querySelector('article > p'));
		assert.exists(container.querySelector('img[src="/logo"]'));
	});

	test('does not present a verification challenge as an article', async () => {
		const view = await renderPreviewBy({ url: 'https://example.org/', title: '验证码_哔哩哔哩' });
		assert.equal(view.container.querySelector('h1')?.textContent, 'example.org');
		assert.isUndefined(view.emitted('available'));
	});

	test('keeps the original host and destination on compact preview failure', async () => {
		const url = 'https://example.org/page?detail=1';
		const view = await renderPreviewBy({ url }, 503, true);
		assert.equal(view.container.textContent?.trim(), 'example.org');
		assert.equal(view.container.querySelector('a')?.getAttribute('href'), url);
		assert.isUndefined(view.emitted('available'));
	});

	test('reports a usable title only for a ready preview', async () => {
		const view = await renderPreviewBy({ url: 'https://example.org/page', title: 'Example story' }, 200, true);
		assert.deepEqual(view.emitted('available'), [[true]]);
	});

	test('respects disabled previews without fetching a fallback icon', async () => {
		const { container } = await renderPreviewBy({ url: 'https://example.org' }, 403);
		assert.notExists(container.querySelector('[data-preview-url], img'));
	});

	test('keeps X controls alongside the basic card when the preview fails', async () => {
		const { container } = await renderPreviewBy({ url: 'https://x.com/example/status/123' }, 500);
		assert.exists(container.querySelector('[data-preview-url]'));
		assert.exists(container.querySelector('button'));
	});

	test('upgrades the editorial lead only and retries the original thumbnail after failure', async () => {
		const thumbnail = 'https://media.example/proxy/preview.webp?url=https%3A%2F%2Fexample.org%2Fphoto&preview=1';
		const summary = { title: 'News', thumbnail, url: 'https://example.org/news' };
		const { container } = await renderPreviewBy(summary, 200, true, true);
		const image = () => container.querySelector('img')!;
		assert.include(image().src, '/static.webp?');
		assert.equal(new URL(image().src).searchParams.get('static'), '1');
		image().dispatchEvent(new Event('error'));
		await Promise.resolve();
		assert.equal(image().src, thumbnail);
		const ordinary = await renderPreviewBy({ ...summary, url: 'https://example.org/post' }, 200, true);
		assert.equal(ordinary.container.querySelector('img')?.src, thumbnail);
		const hidden = await renderPreviewBy({ ...summary, url: 'https://example.org/private', sensitive: true }, 200, true, true);
		assert.notExists(hidden.container.querySelector('img[src*="static.webp"]'));
	});

	test('keeps editorial covers aligned with compact video previews after image load', async () => {
		const thumbnail = '/proxy/preview.webp?url=https%3A%2F%2Fexample.org%2Fposter&preview=1';
		const video = await renderPreviewBy({
			url: 'https://example.org/video', title: 'Trailer', thumbnail,
			player: { url: 'https://example.org/player', width: 1280, height: 720, allow: [] },
		}, 200, true, true);
		const videoLink = video.container.querySelector('a')!;
		assert.equal(videoLink.querySelector('img')?.getAttribute('src'), thumbnail);
		assert.notExists(videoLink.querySelector('button'));
		assert.exists(video.container.querySelector('button'));
		for (const [width, height] of [[240, 400], [1280, 720], [500, 250]]) {
			const { container } = await renderPreviewBy({ title: 'News', thumbnail, url: 'https://example.org/' + width }, 200, true, true);
			const link = container.querySelector('a')!;
			const image = container.querySelector('img')!;
			Object.defineProperties(image, { naturalWidth: { value: width }, naturalHeight: { value: height } });
			image.dispatchEvent(new Event('load'));
			await Promise.resolve();
			assert.equal(link.className, videoLink.className);
			assert.equal(link.style.cssText, videoLink.style.cssText);
			assert.lengthOf(link.querySelectorAll('img'), 1);
			assert.include(link.querySelector('img')!.src, '/static.webp?');
		}
	});

	test.each([[24, 24], [1000, 100], [100, 1000]])('retries the thumbnail for an unusable %d × %d editorial cover', async (width, height) => {
		const thumbnail = '/proxy/preview.webp?url=https%3A%2F%2Fexample.org%2Fposter&preview=1';
		const { container } = await renderPreviewBy({ title: 'News', thumbnail, url: 'https://example.org/news' }, 200, true, true);
		const image = container.querySelector('img')!;
		assert.include(image.src, '/static.webp?');
		Object.defineProperties(image, { naturalWidth: { value: width }, naturalHeight: { value: height } });
		image.dispatchEvent(new Event('load'));
		await Promise.resolve();
		assert.equal(container.querySelector('img')?.getAttribute('src'), thumbnail);
	});

	test('keeps a glyph until the cover has usable pixels', async () => {
		const { container } = await renderPreviewBy({ url: 'https://example.local/article', thumbnail: '/cover.webp' });
		const image = container.querySelector('img')!;
		assert.exists(container.querySelector('.ti-link'));
		Object.defineProperties(image, { naturalWidth: { value: 600 }, naturalHeight: { value: 400 } });
		image.dispatchEvent(new Event('load'));
		await Promise.resolve();
		assert.notExists(container.querySelector('.ti-link'));
	});

	test('shows the original cover, then the site icon and finally a local glyph on errors', async () => {
		const { container } = await renderPreviewBy({
			url: 'https://example.local/article', thumbnail: '/cover.webp', icon: '/logo.webp',
		});
		const image = () => container.querySelector('[aria-hidden="true"] img');
		assert.equal(image()?.getAttribute('src'), '/cover.webp');
		image()?.dispatchEvent(new Event('error'));
		await Promise.resolve();
		assert.equal(image()?.getAttribute('src'), '/logo.webp');
		image()?.dispatchEvent(new Event('error'));
		await Promise.resolve();
		assert.include(image()?.getAttribute('src') ?? '', 'favicon.ico');
		image()?.dispatchEvent(new Event('error'));
		await Promise.resolve();
		assert.exists(container.querySelector('.ti-link'));
	});

	test('uses a site icon once when no cover exists', async () => {
		const { container } = await renderPreviewBy({ url: 'https://example.local', title: 'Example', icon: '/site.png' });
		assert.lengthOf(container.querySelectorAll('img'), 1);
		assert.exists(container.querySelector('[aria-hidden="true"] img[src="/site.png"]'));
	});

	test.each([
		[128, 128, 'full'],
		[64, 64, 'full'],
		[200, 39, 'wide'],
		[32, 32, 'small'],
	] as const)('fits a %d × %d fallback icon using %s mode', async (width, height, fit) => {
		const { container } = await renderPreviewBy({ url: 'https://example.local', title: 'Example', icon: '/icon.png' });
		const image = container.querySelector('img')!;
		Object.defineProperties(image, { naturalWidth: { value: width }, naturalHeight: { value: height } });
		image.dispatchEvent(new Event('load'));
		await Promise.resolve();
		assert.equal(image.dataset.fit, fit);
		assert.lengthOf(container.querySelectorAll('img'), fit === 'full' ? 1 : 2);
		image.dispatchEvent(new Event('error'));
		await Promise.resolve();
		assert.lengthOf(container.querySelectorAll('img'), 1);
		assert.include(container.querySelector('img')!.src, 'favicon.ico');
		assert.isUndefined(container.querySelector('img')!.dataset.fit);
	});

	test('replaces one-pixel covers and never loads sensitive covers', async () => {
		const { container } = await renderPreviewBy({ url: 'https://example.local', thumbnail: '/pixel', icon: '/site.png' });
		const pixel = container.querySelector('img[src="/pixel"]')!;
		Object.defineProperty(pixel, 'naturalWidth', { value: 1 });
		pixel.dispatchEvent(new Event('load'));
		await Promise.resolve();
		assert.notExists(container.querySelector('img[src="/pixel"]'));
		const hidden = await renderPreviewBy({ url: 'https://example.local/other', thumbnail: '/hidden', sensitive: true, icon: '/site.png' });
		assert.notExists(hidden.container.querySelector('img[src="/hidden"]'));
		assert.exists(hidden.container.querySelector('img[src="/site.png"]'));
	});

	test('Should render the description', async () => {
		const mkUrlPreview = await renderPreviewBy({
			url: 'https://example.local',
			description: 'Mocked description',
		});
		mkUrlPreview.getByText('Mocked description');
	});

	test('Having a player should render a button', async () => {
		const mkUrlPreview = await renderPreviewBy({
			url: 'https://example.local',
			player: {
				url: 'https://example.local/player',
				width: null,
				height: null,
				allow: [],
			},
		});
		const buttons = mkUrlPreview.getAllByRole('button');
		assert.strictEqual(buttons.length, 2, 'two buttons');
	});

	test('Having a player should setup the iframe', async () => {
		const iframe = await renderAndOpenPreview({
			url: 'https://example.local',
			player: {
				url: 'https://example.local/player',
				width: null,
				height: null,
				allow: [],
			},
		});
		assert.exists(iframe, 'iframe should exist');
		assert.strictEqual(iframe?.src, 'https://example.local/player?autoplay=1&auto_play=1');
		assert.strictEqual(
			iframe?.sandbox.toString(),
			'allow-popups allow-popups-to-escape-sandbox allow-scripts allow-storage-access-by-user-activation allow-same-origin',
		);
	});

	test('Having a player with `allow` field should set permissions', async () => {
		const iframe = await renderAndOpenPreview({
			url: 'https://example.local',
			player: {
				url: 'https://example.local/player',
				width: null,
				height: null,
				allow: ['fullscreen', 'web-share'],
			},
		});
		assert.exists(iframe, 'iframe should exist');
		assert.strictEqual(iframe?.allow, 'fullscreen;web-share');
	});

	test('A Summaly proxy response without allow falls back to the default', async () => {
		const iframe = await renderAndOpenPreview({
			url: 'https://example.local',
			player: {
				url: 'https://example.local/player',
				width: null,
				height: null,
				allow: undefined as any,
			},
		});
		assert.exists(iframe, 'iframe should exist');
		assert.strictEqual(iframe?.allow, 'autoplay;encrypted-media;fullscreen');
	});

	test('Filtering the allow list from the Summaly proxy', async () => {
		const iframe = await renderAndOpenPreview({
			url: 'https://example.local',
			player: {
				url: 'https://example.local/player',
				width: null,
				height: null,
				allow: ['autoplay', 'camera', 'fullscreen'],
			},
		});
		assert.exists(iframe, 'iframe should exist');
		assert.strictEqual(iframe?.allow, 'autoplay;fullscreen');
	});

	test('Having a player width should keep the fixed aspect ratio', async () => {
		const iframe = await renderAndOpenPreview({
			url: 'https://example.local',
			player: {
				url: 'https://example.local/player',
				width: 400,
				height: 200,
				allow: [],
			},
		});
		assert.exists(iframe, 'iframe should exist');
		assert.strictEqual(iframe?.parentElement?.style.paddingTop, '50%');
	});

	test('Having a player width should keep the fixed height', async () => {
		const iframe = await renderAndOpenPreview({
			url: 'https://example.local',
			player: {
				url: 'https://example.local/player',
				width: null,
				height: 200,
				allow: [],
			},
		});
		assert.exists(iframe, 'iframe should exist');
		assert.strictEqual(iframe?.parentElement?.style.paddingTop, '200px');
	});

	test('Loading a tweet in iframe', async () => {
		const iframe = await renderAndOpenPreview({
			url: 'https://twitter.com/i/web/status/1685072521782325249',
		});
		assert.exists(iframe, 'iframe should exist');
		assert.strictEqual(iframe?.getAttribute('allow'), 'fullscreen;web-share');
		assert.strictEqual(iframe?.getAttribute('sandbox'), 'allow-popups allow-popups-to-escape-sandbox allow-scripts allow-same-origin');
	});

	test('Loading a post in iframe', async () => {
		const iframe = await renderAndOpenPreview({
			url: 'https://x.com/i/web/status/1685072521782325249',
		});
		assert.exists(iframe, 'iframe should exist');
		assert.strictEqual(iframe?.getAttribute('allow'), 'fullscreen;web-share');
		assert.strictEqual(iframe?.getAttribute('sandbox'), 'allow-popups allow-popups-to-escape-sandbox allow-scripts allow-same-origin');
	});
});

test('only a loaded work card replaces the URL on an editorial hashtag line', () => {
	const url = 'https://example.org/works/9f6258a9-0750-41e5-81e8-bf3963513f83';
	const nodes = mfm.parse('正文\n\n#番剧资讯 #胆大党 ' + url);
	const ready = new Set([url]);
	assert.equal(mfm.toString(editorialFooter(nodes, ready).topics), '#番剧资讯 #胆大党');
	assert.equal(mfm.toString(editorialFooter(nodes, ready).body), '正文');
	assert.include(mfm.toString(editorialFooter(nodes).body), url);
	assert.include(mfm.toString(editorialFooter(mfm.parse('正文 #番剧资讯 ' + url), ready).body), url);
	assert.equal(editorialSources(mfm.parse('展映详情（文旅中国）：' + url)).get(url), '展映详情（文旅中国）');
});

test('editorial paragraphs split at a sentence boundary, preserving titles, links and topics', () => {
	const title = '《' + '电影'.repeat(32) + '！》';
	const end = '影院'.repeat(35);
	const first = title + '正式上映。';
	const url = 'https://example.org/news';
	const input = mfm.parse(first + end + '\n' + url + '\n\n#电影资讯');
	const view = editorialFooter(input);
	assert.equal(mfm.toString(view.body), first + '\n\n' + end + '\n' + url);
	assert.equal(mfm.toString(view.topics), '#电影资讯');
	assert.equal(mfm.toString(input).includes(first + end), true);
});
