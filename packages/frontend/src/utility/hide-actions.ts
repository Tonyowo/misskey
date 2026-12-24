/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { misskeyApi } from '@/utility/misskey-api.js';
import { acct, userPage } from '@@/js/user.js';
import type { entities } from 'misskey-js';
import type { MenuItem } from '@/types/menu.js';
import type { HideRule, HideTarget } from '@/utility/temporary-hide.js';
import { hideList } from '@/utility/temporary-hide.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';

export function undoHide(rule: HideRule) {
	try {
		hideList()?.remove(rule);
	} catch {
		os.toast(i18n.ts._communitySafety.storeFailed);
	}
}

export function hideTemporarily(target: HideTarget) {
	const labels = i18n.ts._communitySafety;
	try {
		const rule = hideList()?.add(target);
		if (!rule) return false;
		os.toast(labels.savedHere, { label: labels.undo, run: () => undoHide(rule) });
		return true;
	} catch {
		os.toast(labels.storeFailed);
		return false;
	}
}

export function getHideMenu(note: entities.Note, extra: MenuItem[] = []): MenuItem {
	const labels = i18n.ts._communitySafety;
	const tags = [...new Set(note.tags ?? [])];
	return {
		text: i18n.ts._postTools.filters,
		icon: 'ti ti-shield',
		action: async () => {
			const { getProtectionMenu } = await import('@/utility/get-user-menu.js');
			const result = await misskeyApi('users/relation', { userId: note.userId }).catch(() => null);
			const relation = Array.isArray(result) ? result[0] : result;
			const controls: MenuItem[] = relation && relation.id === note.userId
				? getProtectionMenu({ ...relation, username: note.user.username, host: note.user.host })
				: [{ type: 'link', icon: 'ti ti-user', text: i18n.ts._messageCenter.viewProfile, to: userPage(note.user) }];
			await os.popupMenu([
				...extra,
				...controls,
				{ type: 'divider' },
				{ type: 'label', text: labels.scope },
				...tags.map(tag => ({
					icon: 'ti ti-hash',
					text: i18n.tsx._communitySafety.topic({ tag }),
					caption: labels.topicHint,
					action: () => hideTemporarily({ kind: 'topic', value: tag }),
				})),
				{
					icon: 'ti ti-clock',
					text: labels.phrase,
					action: async () => {
						const input = await os.inputText({
							title: labels.phrase, text: labels.phraseHint, default: tags[0] ?? '', minLength: 1, maxLength: 128,
						});
						if (input.canceled) return;
						if (!input.result.trim()) return os.toast(labels.phraseBlank);
						hideTemporarily({ kind: 'phrase', value: input.result });
					},
				},
				{
					icon: 'ti ti-user-off', text: labels.author, caption: labels.authorHint,
					action: () => hideTemporarily({ kind: 'author', value: note.userId, author: acct(note.user) }),
				},
				{ type: 'divider' },
				{ type: 'link', icon: 'ti ti-adjustments', text: labels.manage, to: '/settings/mute-block' },
			], null, { menuTitle: '@' + acct(note.user), width: 320 });
		},
	};
}
