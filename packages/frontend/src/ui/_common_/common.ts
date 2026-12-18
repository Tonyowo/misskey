/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { prefer } from '@/preferences.js';
import { host } from '@@/js/config.js';
import type { MenuItem } from '@/types/menu.js';
import * as os from '@/os.js';
import { instance } from '@/instance.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';

function toolsMenuItems(advanced = true): MenuItem[] {
	const items: MenuItem[] = advanced ? [{
		type: 'link',
		to: '/scratchpad',
		text: i18n.ts.scratchpad,
		icon: 'ti ti-terminal-2',
	}, {
		type: 'link',
		to: '/api-console',
		text: 'API Console',
		icon: 'ti ti-terminal-2',
	}] : [];

	if ($i && ($i.isAdmin || $i.policies.canManageCustomEmojis)) {
		items.push({
			type: 'link',
			to: '/custom-emojis-manager',
			text: i18n.ts.manageCustomEmojis,
			icon: 'ti ti-icons',
		});
	}

	if ($i && ($i.isAdmin || $i.policies.canManageAvatarDecorations)) {
		items.push({
			type: 'link' as const,
			to: '/avatar-decorations',
			text: i18n.ts.manageAvatarDecorations,
			icon: 'ti ti-sparkles',
		});
	}

	return items;
}

export function openInstanceMenu(ev: PointerEvent) {
	const menuItems: MenuItem[] = [];

	menuItems.push({
		text: instance.name ?? host,
		type: 'label',
	}, {
		type: 'link',
		text: i18n.ts._communityLayout.about,
		icon: 'ti ti-info-circle',
		to: '/about',
	}, {
		type: 'link',
		text: i18n.ts.customEmojis,
		icon: 'ti ti-icons',
		to: '/about#emojis',
	});

	menuItems.push({
		type: 'link',
		text: i18n.ts._communityGuide.news,
		icon: 'ti ti-speakerphone',
		to: '/announcements',
	}, {
		type: 'link',
		text: i18n.ts._communityGuide.help,
		icon: 'ti ti-help-circle',
		to: '/contact',
	});

	if ($i && (!instance.disableRegistration || $i.policies?.canInvite)) {
		menuItems.push({
			type: 'link',
			to: '/invite',
			text: i18n.ts._toolbox.inviteFriends,
			icon: 'ti ti-user-plus',
		});
	}

	const tools = toolsMenuItems(Boolean($i?.isAdmin || prefer.s.devMode));
	if (tools.length > 0) {
		menuItems.push({ type: 'parent', text: i18n.ts.tools, icon: 'ti ti-tool', children: tools });
	}

	if ($i) {
		menuItems.push({
			text: i18n.ts._initialTutorial.launchTutorial,
			icon: 'ti ti-presentation',
			action: async () => {
				const { dispose } = await os.popupAsyncWithDialog(import('@/components/MkTutorialDialog.vue').then(x => x.default), {}, {
					closed: () => dispose(),
				});
			},
		});
	}

	os.popupMenu(menuItems, ev.currentTarget ?? ev.target, {
		align: 'left',
	});
}

export function openToolsMenu(ev: PointerEvent) {
	os.popupMenu(toolsMenuItems(), ev.currentTarget ?? ev.target, {
		align: 'left',
	});
}
