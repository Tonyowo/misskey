/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

'use strict';

// ブロックの中に入れないと、定義した変数がブラウザのグローバルスコープに登録されてしまい邪魔なので
(async () => {
	window.onerror = (e) => {
		console.error(e);
		renderError('SOMETHING_HAPPENED', e);
	};
	window.onunhandledrejection = (e) => {
		console.error(e);
		renderError('SOMETHING_HAPPENED_IN_PROMISE', e.reason || e);
	};

	let forceError = localStorage.getItem('forceError');
	if (forceError != null) {
		renderError('FORCED_ERROR', 'This error is forced by having forceError in local storage.');
		return;
	}

	//#region Detect language
	const supportedLangs = LANGS;
	/** @type { string } */
	let lang = localStorage.getItem('lang');
	if (lang == null || !supportedLangs.includes(lang)) {
		if (supportedLangs.includes(navigator.language)) {
			lang = navigator.language;
		} else {
			lang = /^zh-(TW|HK|MO|Hant)/i.test(navigator.language) ? 'zh-TW' : supportedLangs.find(x => x.split('-')[0] === navigator.language.split('-')[0]);

			// Fallback
			if (lang == null) lang = 'en-US';
		}
	}

	// for https://github.com/misskey-dev/misskey/issues/10202
	if (lang == null || lang.toString == null || lang.toString() === 'null') {
		console.error('invalid lang value detected!!!', typeof lang, lang);
		lang = 'en-US';
	}

	localStorage.setItem('lang', lang);
	//#endregion

	// First-time anonymous readers can read simple public text while the app downloads.
	// Reuse only the server-packed guest payload. Leave all filtering and MFM to Vue.
	function showPublicNote() {
		if (!/^\/notes\/[a-zA-Z0-9]+$/.test(location.pathname) || location.search || location.hash) return;
		if (Object.keys(localStorage).some(key => key !== 'lang')) return;
		const splash = document.getElementById('splash');
		const context = document.getElementById('misskey_clientCtx');
		if (!splash || !context) return;
		let note;
		try {
			note = JSON.parse(context.textContent).note;
		} catch {
			return;
		}
		if (!note || location.pathname !== '/notes/' + note.id || note.visibility !== 'public' || note.user?.host !== null ||
			note.cw != null || note.isHidden || note.deletedAt || note.replyId || note.renoteId || note.channelId ||
			note.hasReplyVisibleContent || note.files?.some(file => file.isSensitive) || note.tags?.some(tag => /_ep\d+$/i.test(tag)) ||
			!note.text || note.text.length > 500 || /[<>[\]`$*~]|https?:|:\w+:/.test(note.text)) return;

		const panel = document.createElement('div');
		panel.id = 'splashNote';
		const author = document.createElement('strong');
		author.textContent = note.user.name || note.user.username;
		const body = document.createElement('div');
		body.dataset.visitorNoteBody = note.id;
		body.textContent = note.text;
		panel.append(author, body);
		splash.classList.add('withNote');
		splash.prepend(panel);
	}

	//#region Script
	async function importAppScript() {
		try {
			showPublicNote();
		} catch {
			// An unexpected payload or disabled storage must not prevent app startup.
		}
		await import(CLIENT_ENTRY ? `/vite/${CLIENT_ENTRY.replace('scripts', lang)}` : '/vite/src/_boot_.ts')
			.catch(async e => {
				console.error(e);
				renderError('APP_IMPORT', e);
			});
	}

	// タイミングによっては、この時点でDOMの構築が済んでいる場合とそうでない場合とがある
	if (document.readyState !== 'loading') {
		importAppScript();
	} else {
		window.addEventListener('DOMContentLoaded', () => {
			importAppScript();
		});
	}
	//#endregion

	let isSafeMode = (localStorage.getItem('isSafeMode') === 'true');

	if (!isSafeMode) {
		const urlParams = new URLSearchParams(window.location.search);

		if (urlParams.has('safemode') && urlParams.get('safemode') === 'true') {
			localStorage.setItem('isSafeMode', 'true');
			isSafeMode = true;
		}
	}

	//#region Theme
	if (!isSafeMode) {
		const theme = localStorage.getItem('theme');
		if (theme) {
			for (const [k, v] of Object.entries(JSON.parse(theme))) {
				document.documentElement.style.setProperty(`--MI_THEME-${k}`, v.toString());

				// HTMLの theme-color 適用
				if (k === 'htmlThemeColor') {
					for (const tag of document.head.children) {
						if (tag.tagName === 'META' && tag.getAttribute('name') === 'theme-color') {
							tag.setAttribute('content', v);
							break;
						}
					}
				}
			}
		}
	}

	const colorScheme = localStorage.getItem('colorScheme');
	if (colorScheme) {
		document.documentElement.style.setProperty('color-scheme', colorScheme);
	}
	//#endregion

	const fontSize = localStorage.getItem('fontSize');
	if (fontSize) {
		document.documentElement.classList.add('f-' + fontSize);
	}

	const useSystemFont = localStorage.getItem('useSystemFont');
	if (useSystemFont) {
		document.documentElement.classList.add('useSystemFont');
	}

	if (!isSafeMode) {
		const customCss = localStorage.getItem('customCss');
		if (customCss && customCss.length > 0) {
			const style = document.createElement('style');
			style.innerHTML = customCss;
			document.head.appendChild(style);
		}
	}

	async function renderError(code, details) {
		if (document.readyState === 'loading') {
			await new Promise(resolve => window.addEventListener('DOMContentLoaded', resolve, { once: true }));
		}

		let errors = document.getElementById('wc-error-log');
		if (!errors) {
			let language = navigator.language;
			let messages = {};
			try {
				language = localStorage.getItem('lang') || language;
				const legacy = JSON.parse(localStorage.getItem('locale') || '{}');
				messages = JSON.parse(localStorage.getItem('bootloaderLocales') || 'null') || {
					...legacy?._bootErrors, reload: legacy?.reload,
				};
			} catch {
				// A damaged locale cache must not break recovery.
			}
			const dictionaries = /*__RECOVERY__*/{};
			const codeLang = /^zh-(TW|HK|MO|Hant)/i.test(language) ? 'zh-TW' : language.startsWith('zh') ? 'zh-CN' : language.startsWith('ja') ? 'ja-JP' : language.startsWith('en') ? 'en-US' : '';
			const recovery = dictionaries[codeLang];
			messages = recovery ?? messages;
			const offline = !navigator.onLine;
			const title = (offline ? recovery?.offline : recovery?.failed) || messages.title || 'Could not load this page';
			const hint = (offline ? recovery?.connection : recovery?.hint) ||
				(offline ? 'Check your connection and try again.' : 'Try reloading the page or starting in safe mode.');
			document.documentElement.lang = language;

			document.title = title;
			document.body.classList.add('wc-failure');
			document.body.innerHTML = `
				<main>
					<div class="symbol">
						<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">
							<path d="M20 11a8 8 0 1 0 -2 6.4M20 5v6h-6"/>
							<path d="M12 9v3m0 3h.01"/>
						</svg>
					</div>
					<h1></h1>
					<p></p>
					<button type="button"></button>
					<details>
						<summary></summary>
						<div id="wc-error-log"></div>
					</details>
				</main>`;
			const main = document.querySelector('main');
			main.querySelector('h1').textContent = title;
			main.querySelector('p').textContent = hint;
			const retry = main.querySelector('button');
			retry.textContent = messages.reload || 'Reload';
			retry.onclick = () => location.reload();
			main.querySelector('summary').textContent = messages.otherOption || 'Details and recovery';
			errors = document.getElementById('wc-error-log');
			const safeMode = new URL(location.href);
			safeMode.searchParams.set('safemode', 'true');
			for (const [url, label] of [
				[safeMode.href, messages.otherOption4 || 'Safe mode'],
				['/cli', messages.otherOption2 || 'Simple client'],
				['/bios', messages.otherOption3 || 'Repair tool'],
				['/flush', messages.otherOption1 || 'Clear preferences and cache'],
			]) {
				const link = document.createElement('a');
				link.href = url;
				link.textContent = label;
				main.querySelector('details').appendChild(link);
			}
		}

		const entry = document.createElement('code');
		entry.textContent = code;
		try {
			entry.textContent += '\n' + (typeof details === 'object' && !(details instanceof Error) ? JSON.stringify(details) : String(details));
		} catch {
			// Circular error objects still have a useful error code.
		}
		errors.appendChild(entry);
	}
})();
