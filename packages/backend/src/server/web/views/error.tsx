/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { comment } from '@/server/web/views/_.js';

export function ErrorPage(props: {
	title?: string;
	css?: string;
	js?: string;
	code: string;
	id: string;
}) {
	return (
		<>
			{'<!DOCTYPE html>'}
			{comment}
			<html>
				<head>
					<meta charset="UTF-8" />
					<meta name="application-name" content="Misskey" />
					<meta name="viewport" content="width=device-width, initial-scale=1.0" />
					<meta name="referrer" content="origin" />
					<title safe>{props.title ?? 'An error has occurred... | Misskey'}</title>
					{props.css ? <style safe>{props.css}</style> : <link rel="stylesheet" href="/static-assets/misc/error.css" />}
					{props.js ? <script>{props.js}</script> : <script src="/static-assets/misc/error.js"></script>}
				</head>
				<body class="wc-failure">
					<main>
						<div class="symbol">
							<svg
								width="36" height="36" aria-hidden="true"
								xmlns="http://www.w3.org/2000/svg"
								viewBox="0 0 24 24"
								stroke-width="2"
								stroke="currentColor"
								fill="none"
								stroke-linecap="round"
								stroke-linejoin="round"
							>
								<path stroke="none" d="M0 0h24v24H0z" fill="none" />
								<path d="M12 9v2m0 4v.01" />
								<path d="M5 19h14a2 2 0 0 0 1.84 -2.75l-7.1 -12.25a2 2 0 0 0 -3.5 0l-7.1 12.25a2 2 0 0 0 1.75 2.75" />
							</svg>
						</div>
						<h1 data-i18n="title">Service temporarily unavailable</h1>
						<p data-i18n="serverError">Please try again in a moment.</p>
						<button onclick="location.reload()" data-i18n="reload">Retry</button>
						<details>
							<summary data-i18n="otherOption">Details and recovery</summary>
							<code safe>{props.code}{"\n"}ID: {props.id}</code>
							<a href="/cli" data-i18n="otherOption2">Simple client</a>
							<a href="/bios" data-i18n="otherOption3">Repair tool</a>
							<a href="/flush" data-i18n="otherOption1">Clear preferences and cache</a>
						</details>
					</main>
				</body>
			</html>
		</>
	);
}
