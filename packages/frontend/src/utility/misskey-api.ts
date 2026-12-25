/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as Misskey from 'misskey-js';
import { apiUrl, lang } from '@@/js/config.js';
import { $i } from '@/i.js';

// Implements Misskey.api.ApiClient.request
export function misskeyApi<
	ResT = void,
	E extends keyof Misskey.Endpoints = keyof Misskey.Endpoints,
	P extends Misskey.Endpoints[E]['req'] = Misskey.Endpoints[E]['req'],
	_ResT = ResT extends void ? Misskey.api.SwitchCaseResponseType<E, P> : ResT,
>(
	endpoint: E,
	data: P & { i?: string | null; } = {} as any,
	token?: string | null | undefined,
	signal?: AbortSignal,
): Promise<_ResT> {
	if (endpoint.includes('://')) throw new Error('invalid endpoint');
	return new Promise<_ResT>((resolve, reject) => {
		// Keep credentials out of reactive state, drafts and reused request objects.
		const credential = token === undefined ? $i?.token : token;
		const payload = credential === undefined ? data : { ...data, i: credential };

		// Bound stalled requests without retrying writes or overriding callers' deadlines.
		const deadline = signal == null && (
			endpoint.startsWith('notes/drafts/') || endpoint.startsWith('notes/favorites/') || endpoint === 'notes/state'
		) ? new AbortController() : undefined;
		const timer = deadline && window.setTimeout(() => deadline.abort(), 30000);
		window.fetch(`${apiUrl}/${endpoint}`, {
			method: 'POST',
			body: JSON.stringify(payload),
			// Only same-origin authentication flows use the browser recognition cookie.
			credentials: ['signin-flow', 'signin-with-passkey', 'signup-pending'].includes(endpoint) ? 'same-origin' : 'omit',
			cache: 'no-cache',
			headers: {
				'Content-Type': 'application/json',
				...(['signup-pending', 'i/update-email', 'verify-email', 'i/change-password', 'reset-password'].includes(endpoint) ? { 'Accept-Language': lang } : {}),
			},
			signal: signal ?? deadline?.signal,
		}).then(async (res) => {
			const body = res.status === 204 ? null : await res.json();

			if (res.ok && (endpoint === 'notes/drafts/create' || endpoint === 'notes/drafts/update')) {
				const draft = endpoint === 'notes/drafts/create' ? body?.createdDraft : body?.updatedDraft;
				if (!draft?.id || !Number.isSafeInteger(draft.revision) ||
					('isActuallyScheduled' in data && data.isActuallyScheduled === true && draft.isActuallyScheduled !== true)) {
					throw new Error('Invalid draft response');
				}
			}

			if (res.status === 200) {
				resolve(body);
			} else if (res.status === 204) {
				resolve(undefined as _ResT); // void -> undefined
			} else {
				reject(body?.error ?? new Error(`HTTP ${res.status}`));
			}
		}).catch(reject).finally(() => window.clearTimeout(timer));
	});
}

// Implements Misskey.api.ApiClient.request
export function misskeyApiGet<
	ResT = void,
	E extends keyof Misskey.Endpoints = keyof Misskey.Endpoints,
	P extends Misskey.Endpoints[E]['req'] = Misskey.Endpoints[E]['req'],
	_ResT = ResT extends void ? Misskey.api.SwitchCaseResponseType<E, P> : ResT,
>(
	endpoint: E,
	data: P = {} as any,
	signal?: AbortSignal,
): Promise<_ResT> {
	if (endpoint.includes('://')) throw new Error('invalid endpoint');
	const query = new URLSearchParams(data as any);
	query.delete('i');

	return new Promise<_ResT>((resolve, reject) => {
		// Send request
		window.fetch(`${apiUrl}/${endpoint}?${query}`, {
			method: 'GET',
			signal,
			credentials: 'omit',
			headers: $i ? { Authorization: `Bearer ${$i.token}` } : {},
			cache: $i ? 'no-store' : 'default',
		}).then(async (res) => {
			const body = res.status === 204 ? null : await res.json();

			if (res.status === 200) {
				resolve(body);
			} else if (res.status === 204) {
				resolve(undefined as _ResT); // void -> undefined
			} else {
				reject(body?.error ?? new Error(`HTTP ${res.status}`));
			}
		}).catch(reject);
	});
}
