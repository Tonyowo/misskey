/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { acct } from '@@/js/user.js';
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

export function getHideMenu(note: entities.Note): MenuItem {
	const labels = i18n.ts._communitySafety;
	const tags = [...new Set(note.tags ?? [])];
	return {
		type: 'parent',
		text: labels.less,
		icon: 'ti ti-eye-off',
		children: [
			{ type: 'label', text: labels.scope },
			{ icon: 'ti ti-eye-off', text: labels.post, action: () => hideTemporarily({ kind: 'post', value: note.id }) },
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
		],
	};
}
