/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { toASCII } from 'punycode.js';
import type { entities } from 'misskey-js';
import type { MfmNode } from 'mfm-js';
import { host } from '@@/js/config.js';
import { misskeyApi } from '@/utility/misskey-api.js';

type Account = Pick<entities.UserLite, 'id' | 'username' | 'host' | 'name'>;

export function accountKey(username: string, domain: string | null) {
	return username.toLowerCase() + '@' + toASCII((domain ?? host).toLowerCase());
}

export function withoutReplyMention(nodes: MfmNode[], authorHost: string | null, target: Pick<Account, 'username' | 'host'>) {
	const [first, next, ...rest] = nodes;
	if (first?.type !== 'mention' || accountKey(first.props.username, first.props.host ?? authorHost) !== accountKey(target.username, target.host)) return nodes;
	if (next?.type !== 'text') return nodes.slice(1);
	const text = next.props.text.replace(/^\s*[:：]?\s*/, '');
	return text ? [{ ...next, props: { text } }, ...rest] : rest;
}

// Coalesce concurrent comment renders. Never resolve arbitrary handles over federation.
const pending = new Map<string, Promise<Account | undefined>>();
const queue = new Map<string, (user?: Account) => void>();

async function flush() {
	const requests = new Map(queue);
	const ids = [...queue.keys()];
	queue.clear();
	while (ids.length) {
		const userIds = ids.splice(0, 50);
		const users = await misskeyApi('users/show', { userIds }).catch(() => []);
		for (const id of userIds) {
			const user = users.find(u => u.id === id);
			requests.get(id)?.(user && { id, name: user.name, username: user.username, host: user.host });
			pending.delete(id);
		}
	}
}

export function lookupMention(id: string) {
	const existing = pending.get(id);
	if (existing) return existing;
	if (!queue.size) window.setTimeout(flush, 0);
	const promise = new Promise<Account | undefined>(resolve => queue.set(id, resolve));
	pending.set(id, promise);
	return promise;
}
