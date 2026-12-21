/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { get } from 'idb-keyval';
import * as Misskey from 'misskey-js';
import { FETCH_TIMEOUT_MS } from '@/const.js';
import type { Locale } from 'i18n';
import type { PushNotificationDataMap } from '@/types.js';
import { createEmptyNotification, createNotification } from '@/scripts/create-notification.js';
import { swLang } from '@/scripts/lang.js';
import * as swos from '@/scripts/operations.js';

async function respondToNavigation(request: Request): Promise<Response> {
	let serverError = false;
	const controller = new AbortController();
	const timeout = globalThis.setTimeout(() => {
		controller.abort('navigation-timeout');
	}, FETCH_TIMEOUT_MS);

	try {
		const response = await fetch(request, { signal: controller.signal });

		if (response?.status && response.status < 500) return response;
		if (response?.type === 'opaqueredirect' || response.headers.has('X-Misskey-Error-Page')) return response;
		serverError = response.status >= 500;
	} catch (error) {
		if (_DEV_) {
			console.warn('navigation fetch failed; showing offline page', error);
		}
	} finally {
		globalThis.clearTimeout(timeout);
	}

	const html = await offlineContentHTML(serverError);
	return new Response(html, {
		status: serverError ? 503 : 200,
		headers: {
			'content-type': 'text/html; charset=utf-8',
			'cache-control': 'no-store',
		},
	});
}

async function offlineContentHTML(serverError: boolean) {
	// Do not start a second network request while offline.
	const lang = await get<string>('lang').catch(() => undefined) || globalThis.navigator.language;
	const code = /^zh-(TW|HK|MO|Hant)/i.test(lang) ? 'zh-TW' : lang.startsWith('zh') ? 'zh-CN' : lang.startsWith('ja') ? 'ja-JP' : 'en-US';
	const local = _RECOVERY_LOCALES_[code];
	const cached = code === 'en-US' && !lang.startsWith('en') ? await caches.match(`/assets/locales/${lang}.${_VERSION_}.json`)
		.then(response => response?.json() as Promise<Locale> | undefined)
		.catch(() => undefined) : undefined;
	const title = serverError ? local.title : cached?._offlineScreen?.header ?? local.connect;
	const hint = serverError ? local.retry : local.connection;
	const retry = cached?.reload ?? local.reload;
	const escapeText = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
	return `<!DOCTYPE html>
<html lang="${/^[a-zA-Z-]+$/.test(lang) ? lang : 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeText(title)}</title>
<style>${_ERROR_PAGE_CSS_}</style>
</head>
<body class="wc-failure">
<main>
	<div class="symbol">
		<svg width="36" height="36" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" fill="none" aria-hidden="true">
			<path d="M8 18H6a4.5 4.5 0 0 1-.2-9 6.5 6.5 0 0 1 12.8 1A4 4 0 0 1 18 18h-2M12 10v4m0 4h.01"/>
		</svg>
	</div>
	<h1>${escapeText(title)}</h1>
	<p>${escapeText(hint)}</p>
	<button onclick="location.reload()">${escapeText(retry)}</button>
</main>
</body>
</html>`;
}

globalThis.addEventListener('install', (ev) => {
	// 次の問題が発生するため、ServiceWorkerAutoPreload をオプトアウトする必要がある
	// ルールを1つでも登録すればオプトアウトされる
	// https://issues.chromium.org/issues/466790291
	if ('addRoutes' in ev) {
		// doc: https://developer.mozilla.org/en-US/docs/Web/API/InstallEvent/addRoutes
		const addRoutes = (rules: unknown) => (ev.addRoutes as (rules: unknown) => Promise<void>).call(ev, rules);

		// doc: https://developer.mozilla.org/ja/docs/Web/API/URLPattern
		const anyUrl = new URLPattern({});
		const urlEndsWithSlash = new URLPattern({ pathname: '*/', search: '' });

		ev.waitUntil(addRoutes([
			{ condition: { requestMode: 'navigate' }, source: 'fetch-event' },
			// fetchハンドラーはURLが/で終わるリクエストもHTMLとして扱う (クエリが付くと/では終わらない)
			{ condition: { urlPattern: urlEndsWithSlash }, source: 'fetch-event' },
			// ルールは先に一致したものが優先されるので、これは上記以外のすべてに当たる
			{ condition: { urlPattern: anyUrl }, source: 'network' },
		]).catch(() => addRoutes({
			// 上記のルールを受け付けないブラウザでも、オプトアウトは維持する
			condition: { urlPattern: anyUrl },
			source: 'fetch-event',
		})).catch(() => {
			// ルールの登録に失敗してもインストールは止めない
		}));
	}
});

globalThis.addEventListener('activate', ev => {
	ev.waitUntil(
		caches.keys()
			.then(cacheNames => Promise.all(
				cacheNames
					.filter((v) => v !== swLang.cacheName)
					.map(name => caches.delete(name)),
			))
			.then(() => globalThis.clients.claim()),
	);
});

globalThis.addEventListener('fetch', ev => {
	if (ev.request.method !== 'GET') return;

	let isHTMLRequest = false;
	if (ev.request.headers.get('sec-fetch-dest') === 'document') {
		isHTMLRequest = true;
	} else if (ev.request.headers.get('accept')?.includes('/html')) {
		isHTMLRequest = true;
	} else if (ev.request.url.endsWith('/')) {
		isHTMLRequest = true;
	}

	if (!isHTMLRequest) return;
	ev.respondWith(respondToNavigation(ev.request));
});

globalThis.addEventListener('push', ev => {
	// クライアント取得
	ev.waitUntil(globalThis.clients.matchAll({
		includeUncontrolled: true,
		type: 'window',
	}).then(async () => {
		const data: PushNotificationDataMap[keyof PushNotificationDataMap] = ev.data?.json();

		switch (data.type) {
			// case 'driveFileCreated':
			case 'notification':
			case 'unreadAntennaNote':
			case 'newChatMessage':
				// 1日以上経過している場合は無視
				if (Date.now() - data.dateTime > 1000 * 60 * 60 * 24) break;

				return createNotification(data);
			case 'readAllNotifications':
				await globalThis.registration.getNotifications()
					.then(notifications => notifications.forEach(n => n.data?.type === 'notification' && n.data.userId === data.userId && n.close()));
				break;
		}

		await createEmptyNotification(data.userId);
		return;
	}));
});

globalThis.addEventListener('notificationclick', (ev: ServiceWorkerGlobalScopeEventMap['notificationclick']) => {
	ev.waitUntil((async (): Promise<void> => {
		if (_DEV_) {
			console.log('notificationclick', ev.action, ev.notification.data);
		}

		const { action, notification } = ev;
		const data: PushNotificationDataMap[keyof PushNotificationDataMap] = notification.data ?? {};
		const { userId: loginId } = data;
		let client: WindowClient | null = null;

		switch (data.type) {
			case 'notification':
				switch (action) {
					case 'follow':
						if ('userId' in data.body) await swos.api('following/create', loginId, { userId: data.body.userId });
						break;
					case 'showUser':
						if ('user' in data.body) client = await swos.openUser(Misskey.acct.toString(data.body.user), loginId);
						break;
					case 'reply':
						if ('note' in data.body) client = await swos.openPost({ reply: data.body.note }, loginId);
						break;
					case 'renote':
						if ('note' in data.body) await swos.api('notes/create', loginId, { renoteId: data.body.note.id });
						break;
					case 'accept':
						switch (data.body.type) {
							case 'receiveFollowRequest':
								await swos.api('following/requests/accept', loginId, { userId: data.body.userId });
								break;
						}
						break;
					case 'reject':
						switch (data.body.type) {
							case 'receiveFollowRequest':
								await swos.api('following/requests/reject', loginId, { userId: data.body.userId });
								break;
						}
						break;
					case 'showFollowRequests':
						client = await swos.openClient('push', '/my/follow-requests', loginId);
						break;
					default:
						switch (data.body.type) {
							case 'receiveFollowRequest':
								client = await swos.openClient('push', '/my/follow-requests', loginId);
								break;
							case 'workLike':
							case 'workReply':
								client = await swos.openClient('push', data.body.workPath, loginId);
								break;
							case 'reaction':
							case 'mention':
							case 'reply':
							case 'quote':
							case 'renote': {
								const note = data.body.type === 'renote' ? data.body.note.renote ?? data.body.note : data.body.note;
								client = note.replyId
									? await swos.openClient('push', `/notes/${encodeURIComponent(note.replyId)}/replies?comment=${encodeURIComponent(note.id)}`, loginId)
									: await swos.openNote(note.id, loginId);
								break;
							}
							default:
								if ('note' in data.body) {
									client = await swos.openNote(data.body.note.id, loginId);
								} else if ('user' in data.body) {
									client = await swos.openUser(Misskey.acct.toString(data.body.user), loginId);
								}
								break;
						}
				}
				break;
			case 'unreadAntennaNote':
				client = await swos.openAntenna(data.body.antenna.id, loginId);
				break;
			case 'newChatMessage':
				client = await swos.openChat(data.body, loginId);
				break;
			default:
				switch (action) {
					case 'markAllAsRead':
						if (!loginId) break;
						await swos.sendMarkAllAsRead(loginId);
						await globalThis.registration.getNotifications()
							.then(notifications => notifications.forEach(n => n.data?.type === 'notification' && n.data.userId === loginId && n.close()));
						break;
					case 'settings':
						client = await swos.openClient('push', '/settings/notifications', loginId);
						break;
				}
		}

		if (client) {
			client.focus();
		}
		if (data.type === 'notification' && loginId && data.body.id) {
			await swos.api('notifications/read', loginId, { notificationIds: [data.body.id] }).catch(() => undefined);
		}

		notification.close();
	})());
});

globalThis.addEventListener('message', (ev: ServiceWorkerGlobalScopeEventMap['message']) => {
	ev.waitUntil((async (): Promise<void> => {
		switch (ev.data) {
			case 'clear':
				// Cache Storage全削除
				await caches.keys()
					.then(cacheNames => Promise.all(
						cacheNames.map(name => caches.delete(name)),
					));
				return; // TODO
		}

		if (typeof ev.data === 'object') {
			// E.g. '[object Array]' → 'array'
			const otype = Object.prototype.toString.call(ev.data).slice(8, -1).toLowerCase();

			if (otype === 'object') {
				if (ev.data.msg === 'initialize') {
					swLang.setLang(ev.data.lang);
				}
			}
		}
	})());
});
