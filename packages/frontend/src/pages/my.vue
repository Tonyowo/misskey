<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<MkProfileHeader :title="i18n.ts._community.myProfile" :class="$style.frame">
			<MkA class="_button" to="/settings" :aria-label="i18n.ts.settings"><i class="ti ti-settings" aria-hidden="true"></i></MkA>
		</MkProfileHeader>
	</template>
	<div :class="[feed.feed, $style.frame]">
		<section class="_panel" :class="card.card">
			<div v-if="banner && failedBanner !== banner" :class="card.cover">
				<img :key="banner" :src="banner" alt="" @error="failedBanner = banner"/>
			</div>
			<div>
				<div :class="[card.top, { [$style.compact]: !banner || failedBanner === banner }]">
					<MkA :class="card.portrait" :to="userPage(me)" :aria-label="i18n.ts._community.myPage">
						<MkAvatar :class="card.avatar" :user="me" :link="false"/>
					</MkA>
					<div :class="card.actions">
						<MkA to="/settings/profile">
							<i class="ti ti-pencil" aria-hidden="true"></i>{{ i18n.ts._community.editProfile }}
						</MkA>
						<MkA :to="userPage(me)" :class="card.home">
							{{ i18n.ts._community.myPage }}<i class="ti ti-chevron-right" aria-hidden="true"></i>
						</MkA>
					</div>
				</div>
				<div :class="card.name">
					<MkA :to="userPage(me)" class="_nowrap"><MkUserName :user="me"/></MkA>
					<MkAcct :user="me" :class="card.acct" class="_nowrap"/>
				</div>
				<div v-if="me.description" :class="card.bio" class="_selectable">
					<Mfm :text="me.description" :author="me" :plain="true" :isNote="false"/>
				</div>
			</div>
			<div :class="card.stats">
				<MkA :to="userPage(me)"><b>{{ number(me.notesCount) }}</b>{{ i18n.ts.notes }}</MkA>
				<MkA :to="userPage(me, 'following')"><b>{{ number(me.followingCount) }}</b>{{ i18n.ts._communityProfile.following }}</MkA>
				<MkA :to="userPage(me, 'followers')"><b>{{ number(me.followersCount) }}</b>{{ i18n.ts._communityProfile.followers }}</MkA>
			</div>
		</section>
		<section class="_panel" :class="$style.section">
			<h2>{{ i18n.ts._community.manageContent }}</h2>
			<div :class="[$style.tools, $style.activity]">
				<MkA v-for="link in activity" :key="link.tab" :to="'/my/activity?tab=' + link.tab">
					<i :class="link.icon" aria-hidden="true"></i>{{ link.title }}
				</MkA>
			</div>
			<MkA v-for="item in content" :key="item.to" :class="$style.row" :to="item.to">
				<i :class="item.icon" aria-hidden="true"></i>
				<div>{{ item.title }}<small>{{ item.hint }}</small></div>
				<i class="ti ti-chevron-right" aria-hidden="true"></i>
			</MkA>
		</section>
		<section class="_panel" :class="$style.section">
			<MkA v-if="me.hasPendingReceivedFollowRequest" :class="$style.row" to="/my/follow-requests">
				<i class="ti ti-user-check" aria-hidden="true"></i>
				<div>{{ i18n.ts.followRequests }}</div>
				<i class="ti ti-chevron-right" aria-hidden="true"></i>
			</MkA>
			<h2>{{ i18n.ts._community.myTools }}</h2>
			<div :class="[$style.tools, { [$style.four]: tools.length === 4, [$style.five]: tools.length === 5 }]">
				<MkA v-for="item in tools" :key="item.to" :to="item.to"><i :class="item.icon" aria-hidden="true"></i>{{ item.title }}</MkA>
			</div>
		</section>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import card from './profile-card.module.scss';
import feed from './community-feed.module.scss';
import MkProfileHeader from '@/components/MkProfileHeader.vue';
import { computed, ref, onMounted, onActivated, onDeactivated, onUnmounted } from 'vue';
import { userPage } from '@@/js/user.js';
import { $i, ensureSignin, iAmAdmin, iAmModerator } from '@/i.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { prefer } from '@/preferences.js';
import { getStaticImageUrl } from '@/utility/media-proxy.js';
import number from '@/filters/number.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { updateCurrentAccount } from '@/accounts.js';
import { instance } from '@/instance.js';

const me = ensureSignin();
let active = false;
let visit = 0;

function refreshCounts() {
	if (active || instance.federation !== 'none') return;
	active = true;
	const current = ++visit;
	misskeyApi('users/show', { userId: me.id }).then(user => {
		if (!active || visit !== current || $i?.id !== me.id || user.id !== me.id) return;
		const { notesCount, followersCount, followingCount } = user;
		if (me.notesCount !== notesCount || me.followersCount !== followersCount || me.followingCount !== followingCount) {
			updateCurrentAccount({ notesCount, followersCount, followingCount });
		}
	}).catch(() => { /* Keep cached counts while offline. */ });
}

onMounted(refreshCounts);
onActivated(refreshCounts);
onDeactivated(() => { active = false; });
onUnmounted(() => { active = false; });

const failedBanner = ref<string | null>(null);
const banner = computed(() => {
	if (!me.bannerUrl) return null;
	return prefer.s.disableShowingAnimatedImages ? getStaticImageUrl(me.bannerUrl) : me.bannerUrl;
});

const labels = i18n.ts._communityProfile;
const activity = [
	{ tab: 'posts', icon: 'ti ti-notes', title: i18n.ts._community.topicMine },
	{ tab: 'likes', icon: 'ti ti-heart', title: labels.liked },
	{ tab: 'comments', icon: 'ti ti-message-circle', title: labels.commented },
	{ tab: 'history', icon: 'ti ti-history', title: i18n.ts._communitySearch.history },
];
const content = [
	{ title: i18n.ts._kuping.library, hint: i18n.ts._kuping.name, icon: 'ti ti-books', to: '/works/library' },
	{ title: labels.saved, hint: i18n.ts._community.collections, icon: 'ti ti-bookmark', to: '/my/favorites' },
	{ title: i18n.ts._communityLayout.mySubscriptions, hint: i18n.ts._community.topic, icon: 'ti ti-hash', to: '/explore#subscriptions' },
	{ title: labels.drafts, hint: labels.devices, icon: 'ti ti-file-pencil', to: '/my/drafts' },
];

const tools = computed(() => [
	{ title: i18n.ts._honors.title, icon: 'ti ti-medal', to: '/my/achievements' },
	{ title: i18n.ts._discipline.title, icon: 'ti ti-checklist', to: '/my/discipline' },
	{ title: i18n.ts._communityGrowth.reports, icon: 'ti ti-shield-check', to: '/my/reports' },
	...(iAmModerator ? [{ title: i18n.ts.controlPanel, icon: 'ti ti-dashboard', to: '/admin' }] : []),
	iAmAdmin ? { title: i18n.ts.drive, icon: 'ti ti-cloud', to: '/my/drive' } : { title: i18n.ts._mediaManager.media, icon: 'ti ti-photo', to: '/settings/drive/cleaner' },
	...(!instance.disableRegistration || me.policies.canInvite ? [{ title: i18n.ts._toolbox.inviteFriends, icon: 'ti ti-user-plus', to: '/invite' }] : []),
]);

definePage(() => ({
	title: i18n.ts._community.myProfile,
	icon: 'ti ti-user',
}));
</script>

<style lang="scss" module>
div.compact {
	margin-top: 0;
	padding-top: var(--inset);
	align-items: center;
	> div { padding-top: 0; }
}

.frame { --home-width: var(--home-library-width, 730px); }

.section {
	padding: 8px 22px;
	box-shadow: var(--home-shadow);
	color: var(--home-ink, var(--MI_THEME-fg));

	h2 {
		margin: 12px 0 8px;
		font-size: 1.08rem;
		color: var(--MI_THEME-fg);
	}

	@media (max-width: 600px) { padding-inline: 16px; }
}

.tools {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));

	> * {
		display: grid;
		place-items: center;
		align-content: center;
		gap: 6px;
		min-height: 76px;
		font-size: .93rem;
		overflow-wrap: anywhere;
		text-align: center;
	}

	i { color: var(--MI_THEME-accent); font-size: 17px; }
}

.five {
	@media (min-width: 600px) { grid-template-columns: repeat(5, minmax(0, 1fr)); }
}

.four, .activity {
	grid-template-columns: repeat(4, minmax(0, 1fr));
	> * { font-size: clamp(12px, 3.4vw, .93rem); }
}

.activity {
	padding: 12px 0 18px;
	> * { min-height: 46px; }
	> * + * { border-left: 1px solid var(--MI_THEME-divider); }
}

.row, .tools > a {
	&:hover, &:focus-visible {
		color: var(--MI_THEME-accent);
		text-decoration: none;
	}
}

.row {
	display: flex;
	align-items: center;
	min-height: 53px;
	gap: 14px;
	overflow-wrap: anywhere;

	&:not(:first-child) { border-top: 1px solid var(--MI_THEME-divider); }
	> div { flex: 1; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
	i, small { color: var(--MI_THEME-muted, var(--MI_THEME-fg)); }
	i:first-child { font-size: 18px; }
	small { text-align: right; font-size: .86rem; }
}
</style>
