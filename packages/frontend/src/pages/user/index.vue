<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader v-model:tab="tab" :tabs="headerTabs" :swipable="true">
	<template #header>
		<MkProfileHeader :class="{ [$style.staff]: own && mobile && iAmModerator }" :title="own ? i18n.ts._community.myProfile : i18n.ts._communityProfile.publicPage">
			<div v-if="own && mobile" :class="$style.actions">
				<MkA v-if="iAmModerator" to="/admin" :aria-label="i18n.ts.controlPanel"><i class="ti ti-dashboard" aria-hidden="true"></i></MkA>
				<MkA to="/settings" :aria-label="i18n.ts.settings"><i class="ti ti-settings" aria-hidden="true"></i></MkA>
			</div>
			<button v-else-if="user" class="_button" :aria-label="i18n.ts.share" @click="shareUrl(userPage(user, undefined, true))"><i class="ti ti-share" aria-hidden="true"></i></button>
		</MkProfileHeader>
	</template>
	<XHome v-if="user" :key="user.id" :user="user" :refreshUser="refreshUser" :timelineControls="timelineControls" :aboutOnly="tab === 'about'" :showTimeline="tab === 'home'" @showMoreFiles="tab = 'files'" @mediaLoaded="hasMedia = $event">
		<template v-if="!prefer.s.showPageTabBarBottom" #tabs>
			<div :class="[feed.tabs, { [$style.local]: local }]">
				<button v-for="item in headerTabs" :key="item.key" class="_button" :aria-pressed="tab === item.key" @click="item.onClick ? item.onClick($event) : tab = item.key">
					{{ item.title }} <i v-if="item.onClick" class="ti ti-chevron-down" aria-hidden="true"></i>
				</button>
			</div>
		</template>
		<XTimeline v-if="local && (tab === 'replies' || tab === 'featured')" ref="subTimeline" :key="tab" :withControl="timelineControls" :user="user" :view="tab"/>
		<XNotes v-else-if="tab === 'notes'" :user="user"/>
		<template v-else-if="tab === 'files' || tab === 'gallery'">
			<div v-if="!local && user.host == null" :class="feed.tabs">
				<button type="button" class="_button" :aria-pressed="tab === 'gallery'" @click="tab = 'gallery'">{{ i18n.ts._portfolio.gallery }}</button>
				<button type="button" class="_button" :aria-pressed="tab === 'files'" @click="tab = 'files'">{{ i18n.ts._portfolio.media }}</button>
			</div>
			<XGallery v-if="tab === 'gallery'" :user="user"/>
			<XFiles v-else :user="user" :withControl="showSort"/>
		</template>
		<XActivity v-else-if="tab === 'activity'" :user="user"/>
		<XAchievements v-else-if="tab === 'achievements'" :user="user"/>
		<XReactions v-else-if="tab === 'reactions'" :user="user"/>
		<XClips v-else-if="tab === 'clips'" :user="user"/>
		<XLists v-else-if="tab === 'lists'" :user="user"/>
		<XPages v-else-if="tab === 'pages'" :user="user"/>
		<XFlashs v-else-if="tab === 'flashs'" :user="user"/>
		<XRaw v-else-if="tab === 'raw'" :user="user"/>
	</XHome>
	<MkError v-else-if="error" @retry="fetchUser()"/>
	<MkLoading v-else/>
</PageWithHeader>
</template>

<script lang="ts" setup>
import type { ShallowRef } from 'vue';
import { defineAsyncComponent, computed, watch, ref, useTemplateRef, inject, watchEffect, onActivated, onDeactivated } from 'vue';
import * as Misskey from 'misskey-js';
import { useRelationshipRefresh } from './relationship-cache.js';
import feed from '../community-feed.module.scss';
import MkProfileHeader from '@/components/MkProfileHeader.vue';
import { instance } from '@/instance.js';
import { prefer } from '@/preferences.js';
import { shareUrl } from '@/utility/share-url.js';
import * as os from '@/os.js';
import { mainRouter, useRouter } from '@/router.js';
import { acct as getAcct, userPage } from '@@/js/user.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';
import { $i, iAmModerator } from '@/i.js';
import { serverContext, assertServerContext } from '@/server-context.js';

const XHome = defineAsyncComponent(() => import('./home.vue'));
const XTimeline = defineAsyncComponent(() => import('./index.timeline.vue'));
const subTimeline = useTemplateRef<InstanceType<typeof XTimeline>>('subTimeline');
const XNotes = defineAsyncComponent(() => import('./notes.vue'));
const XFiles = defineAsyncComponent(() => import('./files.vue'));
const XActivity = defineAsyncComponent(() => import('./activity.vue'));
const XAchievements = defineAsyncComponent(() => import('./achievements.vue'));
const XReactions = defineAsyncComponent(() => import('./reactions.vue'));
const XClips = defineAsyncComponent(() => import('./clips.vue'));
const XLists = defineAsyncComponent(() => import('./lists.vue'));
const XPages = defineAsyncComponent(() => import('./pages.vue'));
const XFlashs = defineAsyncComponent(() => import('./flashs.vue'));
const XGallery = defineAsyncComponent(() => import('./gallery.vue'));
const XRaw = defineAsyncComponent(() => import('./raw.vue'));

// contextは非ログイン状態の情報しかないためログイン時は利用できない
const CTX_USER = !$i && assertServerContext(serverContext, 'user') ? serverContext.user : null;

const props = withDefaults(defineProps<{
	acct?: string;
	userId?: string;
	page?: string;
}>(), {
	page: 'home',
});

const router = useRouter();
const labels = i18n.ts._communityLayout;
const showSort = ref(false);
const timelineControls = ref(false);
const hasMedia = ref<boolean | null>(null);
const user = ref<null | Misskey.entities.UserDetailed>(CTX_USER);
const mobile = inject('communityMobileLayout', ref(false));
const own = computed(() => !!$i && user.value?.id === $i.id);
const profileOwner = inject<ShallowRef<Misskey.entities.User | null> | null>('profileOwner', null);
const active = ref(true);
onActivated(() => {
	if (!active.value && own.value) void refreshUser().catch(() => undefined);
	active.value = true;
});
onDeactivated(() => { active.value = false; });
watchEffect(onCleanup => {
	if (!profileOwner || router !== mainRouter || !active.value || !user.value) return;
	const current = user.value;
	profileOwner.value = current;
	onCleanup(() => {
		if (profileOwner.value === current) profileOwner.value = null;
	});
});
const local = computed(() => instance.federation === 'none' && user.value?.host == null);
const tab = computed({
	get: () => allTabs.value.some(t => t.key === props.page) ? props.page : 'home',
	set: (page: string) => {
		if (!user.value || !page) return;
		router.replaceByPath(userPage(user.value, page === 'home' ? undefined : page));
	},
});

const error = ref<any>(null);

// 初回読込時専用（使える場合はサーバーコンテキストから取得する）
function fetchUser(): void {
	if (props.userId) {
		const id = props.userId;
		void misskeyApi('users/show', { userId: id }).then(account => {
			if (props.userId === id) router.replaceByPath(userPage(account));
		}).catch(err => {
			if (props.userId === id) error.value = err;
		});
		return;
	}
	if (props.acct == null) return;

	hasMedia.value = null;
	showSort.value = false;
	timelineControls.value = false;
	error.value = null;
	const account = props.acct;
	const { username, host } = Misskey.acct.parse(account);

	if (CTX_USER && CTX_USER.username === username && CTX_USER.host === host) {
		user.value = CTX_USER;
		return;
	}

	user.value = null;
	misskeyApi('users/show', {
		username,
		host,
	}).then(u => {
		if (account === props.acct) user.value = u;
	}).catch(err => {
		if (account === props.acct) error.value = err;
	});
}

watch([() => props.acct, () => props.userId], fetchUser, {
	immediate: true,
});

// 再読込時専用（強制fetch）
async function refreshUser(): Promise<void> {
	if (props.acct == null) return;

	const account = props.acct;
	const { username, host } = Misskey.acct.parse(account);
	const [updated] = await Promise.all([
		misskeyApi('users/show', { username, host }),
		subTimeline.value?.reload().catch(() => undefined),
	]);
	if (props.acct === account) user.value = updated;
}

const me = $i;
if (me) watch(() => [me.name, me.description, me.avatarUrl, me.bannerUrl, me.location, me.birthday, me.fields], () => {
	if (user.value?.id === me.id) void refreshUser().catch(() => undefined);
});

if ($i) useRelationshipRefresh(() => {
	if (user.value) void refreshUser().catch(() => undefined);
});

const allTabs = computed(() => user.value ? [{
	key: 'home',
	title: labels.posts,
	icon: 'ti ti-home',
}, local.value ? { key: 'replies', title: i18n.ts.replies, icon: 'ti ti-message-circle' }
		: { key: 'notes', title: i18n.ts.notes, icon: 'ti ti-pencil' }, {
	key: 'files',
	title: local.value ? i18n.ts._portfolio.media : labels.works,
	icon: 'ti ti-photo',
}, ...(local.value ? [{
	key: 'featured',
	title: i18n.ts.featured,
	icon: 'ti ti-flame',
}] : []), {
	key: 'about',
	title: labels.profile,
	icon: 'ti ti-user',
}, {
	key: 'activity',
	title: i18n.ts.activity,
	icon: 'ti ti-chart-line',
}, ...(user.value.host == null ? [{
	key: 'achievements',
	title: i18n.ts._honors.short,
	icon: 'ti ti-medal',
}] : []), ...($i && ($i.id === user.value.id || $i.isAdmin || $i.isModerator)) || user.value.publicReactions ? [{
	key: 'reactions',
	title: i18n.ts.reaction,
	icon: 'ti ti-mood-happy',
}] : [], {
	key: 'clips',
	title: i18n.ts.clips,
	icon: 'ti ti-folder-heart',
}, {
	key: 'lists',
	title: i18n.ts.lists,
	icon: 'ti ti-list',
}, {
	key: 'pages',
	title: i18n.ts._communityTools.pages,
	icon: 'ti ti-news',
}, {
	key: 'flashs',
	title: i18n.ts._communityTools.play,
	icon: 'ti ti-player-play',
}, {
	key: 'gallery',
	title: local.value ? labels.works : i18n.ts._communityTools.gallery,
	icon: 'ti ti-icons',
}, {
	key: 'raw',
	title: labels.raw,
	icon: 'ti ti-code',
}] : []);

const headerTabs = computed(() => {
	const localTabs = ['home', 'replies', 'files'];
	const primary = local.value ? allTabs.value.filter(item => localTabs.includes(item.key)) : allTabs.value.filter(item => item.key === 'home' || item.key === 'about' ||
		(item.key === 'files' && (user.value?.host == null || hasMedia.value !== false || $i?.id === user.value?.id || tab.value === 'files')))
		.map(item => item.key === 'files' && user.value?.host == null && tab.value !== 'files' ? { ...item, key: 'gallery' } : item);
	const more = allTabs.value.filter(item => !(local.value ? localTabs : ['home', 'about', 'files', 'gallery']).includes(item.key) && (item.key !== 'raw' || prefer.s.devMode));
	const selected = more.find(item => item.key === tab.value);
	return [...primary.map(({ key, title }) => ({ key, title, onClick: undefined })), {
		key: selected?.key ?? '',
		title: local.value ? i18n.ts.more : selected?.title ?? i18n.ts.more,
		onClick: (ev: PointerEvent) => {
			if (!user.value) return;
			const account = user.value;
			os.popupMenu([...(tab.value === 'files' || (local.value && ['home', 'replies', 'featured'].includes(tab.value)) ? [{
				type: 'switch' as const,
				icon: 'ti ti-arrows-sort',
				text: i18n.ts.sort,
				ref: tab.value === 'files' ? showSort : timelineControls,
			}] : []), ...more.map(item => ({
				type: 'link' as const,
				icon: item.icon,
				text: item.title,
				to: userPage(account, item.key),
			}))], ev.currentTarget ?? ev.target);
		},
	}];
});

definePage(() => ({
	title: i18n.ts.user,
	icon: 'ti ti-user',
	...user.value ? {
		title: user.value.name ? `${user.value.name} (@${getAcct(user.value)})` : `@${getAcct(user.value)}`,
		subtitle: `@${getAcct(user.value)}`,
		userName: user.value,
		avatar: user.value,
		path: userPage(user.value),
		share: {
			title: user.value.name,
		},
	} : {},
}));
</script>

<style lang="scss" module>
div.staff {
	grid-template-columns: 94px minmax(0, 1fr) 94px;
	> button { width: 54px; }
}

.actions {
	display: flex;
	justify-content: center;

	> a {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		font-size: 18px;
		&:hover { color: var(--MI_THEME-accent); text-decoration: none; }
	}
}

.local button {
	flex: 1 0 auto;
	padding-inline: clamp(4px, 1.5vw, 14px);
	min-height: 44px;
}
</style>
