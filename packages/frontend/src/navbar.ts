/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, reactive } from 'vue';
import { ui } from '@@/js/config.js';
import { clearCache } from './utility/clear-cache.js';
import type { ComputedRef } from 'vue';
import { $i } from '@/i.js';
import { miLocalStorage } from '@/local-storage.js';
import { openToolsMenu } from '@/ui/_common_/common.js';
import { lookup } from '@/utility/lookup.js';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
import { unisonReload } from '@/utility/unison-reload.js';

export const navbarItemDef = reactive<{
	[key: string]: {
		title: string;
		icon: string;
		show?: ComputedRef<boolean>;
		indicated?: ComputedRef<boolean>;
		indicateValue?: ComputedRef<string>;
		to?: string;
		action?: (ev: PointerEvent) => void;
	};
}>({
	messages: {
		title: i18n.ts._community.messages, icon: 'ti ti-messages', to: '/my/messages',
		show: computed(() => $i != null),
		indicated: computed(() => Boolean($i?.hasUnreadNotification || ($i?.policies.chatAvailability !== 'unavailable' && $i?.hasUnreadChatMessages))),
	},
	publish: { title: i18n.ts._community.publish, icon: 'ti ti-pencil', action: () => { os.post(); } },
	profile: {
		title: i18n.ts._community.myProfile, icon: 'ti ti-user',
		to: '/my',
		show: computed(() => $i != null),
	},
	notifications: {
		title: i18n.ts.notifications,
		icon: 'ti ti-bell',
		show: computed(() => $i != null),
		indicated: computed(() => $i != null && $i.hasUnreadNotification),
		indicateValue: computed(() => {
			if (!$i || $i.unreadNotificationsCount === 0) return '';

			if ($i.unreadNotificationsCount > 99) {
				return '99+';
			} else {
				return $i.unreadNotificationsCount.toString();
			}
		}),
		to: '/my/notifications',
	},
	drive: {
		title: i18n.ts.drive,
		icon: 'ti ti-cloud',
		show: computed(() => !!$i?.isAdmin),
		to: '/my/drive',
	},
	followRequests: {
		title: i18n.ts.followRequests,
		icon: 'ti ti-user-plus',
		indicated: computed(() => $i != null && $i.hasPendingReceivedFollowRequest),
		to: '/my/follow-requests',
	},
	hot: {
		title: i18n.ts._community.recommended,
		icon: 'ti ti-sparkles',
		to: '/explore',
	},
	topics: {
		title: i18n.ts._community.topic,
		icon: 'ti ti-hash',
		to: '/explore#topics',
	},
	explore: {
		title: i18n.ts._community.discover,
		icon: 'ti ti-compass',
		to: '/explore',
	},
	kuping: {
		title: i18n.ts._kuping.name,
		icon: 'ti ti-star',
		to: '/works',
	},
	announcements: {
		title: i18n.ts._communityGuide.news,
		icon: 'ti ti-speakerphone',
		indicated: computed(() => $i != null && $i.hasUnreadAnnouncement),
		to: '/announcements',
	},
	search: {
		title: i18n.ts.search,
		icon: 'ti ti-search',
		to: '/search',
	},
	lookup: {
		title: i18n.ts.lookup,
		icon: 'ti ti-world-search',
		action: (ev) => {
			lookup();
		},
	},
	qr: {
		title: i18n.ts.qr,
		icon: 'ti ti-qrcode',
		show: computed(() => $i != null),
		to: '/qr',
	},
	lists: {
		title: i18n.ts.lists,
		icon: 'ti ti-list',
		show: computed(() => $i != null),
		to: '/my/lists',
	},
	antennas: {
		title: i18n.ts.antennas,
		icon: 'ti ti-antenna',
		show: computed(() => $i != null),
		to: '/my/antennas',
	},
	favorites: {
		title: i18n.ts.favorites,
		icon: 'ti ti-bookmark',
		show: computed(() => $i != null),
		to: '/my/favorites',
	},
	pages: {
		title: i18n.ts._communityTools.pages,
		icon: 'ti ti-news',
		to: '/pages',
	},
	play: {
		title: i18n.ts._communityTools.play,
		icon: 'ti ti-player-play',
		to: '/play',
	},
	gallery: {
		title: i18n.ts._communityTools.gallery,
		icon: 'ti ti-icons',
		to: '/gallery',
	},
	clips: {
		title: i18n.ts.clip,
		icon: 'ti ti-folder-heart',
		show: computed(() => $i != null),
		to: '/my/clips',
	},
	chat: {
		title: i18n.ts._community.messages,
		icon: 'ti ti-messages',
		to: '/my/messages',
		show: computed(() => $i != null),
		indicated: computed(() => $i != null && $i.hasUnreadChatMessages),
	},
	achievements: {
		title: i18n.ts._honors.title,
		icon: 'ti ti-medal',
		show: computed(() => $i != null),
		to: '/my/achievements',
	},
	games: {
		title: i18n.ts._communityTools.games,
		icon: 'ti ti-device-gamepad',
		to: '/games',
	},
	ui: {
		title: i18n.ts.switchUi,
		icon: 'ti ti-devices',
		action: (ev) => {
			os.popupMenu([{
				text: i18n.ts.default,
				active: ui === 'default' || ui === null,
				action: () => {
					miLocalStorage.setItem('ui', 'default');
					unisonReload();
				},
			}, {
				text: i18n.ts.deck,
				active: ui === 'deck',
				action: () => {
					miLocalStorage.setItem('ui', 'deck');
					unisonReload();
				},
			}], ev.currentTarget ?? ev.target);
		},
	},
	events: {
		title: i18n.ts._communityLayout.eventLabel,
		icon: 'ti ti-calendar-event',
		to: '/explore#events',
	},
	help: {
		title: i18n.ts._communityGuide.help,
		icon: 'ti ti-help-circle',
		to: '/contact',
	},
	about: {
		title: i18n.ts._communityLayout.about,
		icon: 'ti ti-info-circle',
		to: '/about',
	},
	tools: {
		title: i18n.ts.tools,
		icon: 'ti ti-tool',
		action: (ev) => {
			openToolsMenu(ev);
		},
	},
	reload: {
		title: i18n.ts.reload,
		icon: 'ti ti-refresh',
		action: (ev) => {
			window.location.reload();
		},
	},
	cacheClear: {
		title: i18n.ts.clearCache,
		icon: 'ti ti-trash',
		action: (ev) => {
			clearCache();
		},
	},
});
