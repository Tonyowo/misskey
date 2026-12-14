<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div class="_spacer _gaps" style="--MI_SPACER-w: 720px;">
		<section class="_panel" :class="$style.identity">
			<div :class="$style.cover">
				<img v-if="banner && failedBanner !== banner" :key="banner" :src="banner" alt="" @error="failedBanner = banner"/>
			</div>
			<div :class="$style.profile">
				<div :class="$style.top">
					<MkA :class="[$style.portrait, { [$style.decorated]: me.avatarDecorations.length && prefer.s.showAvatarDecorations }]" :to="userPage(me)" :aria-label="i18n.ts._community.myPage">
						<MkAvatar :class="$style.avatar" :user="me"/>
					</MkA>
					<div :class="$style.actions">
						<MkA to="/settings/profile">
							<i class="ti ti-pencil" aria-hidden="true"></i>{{ i18n.ts._community.editProfile }}
						</MkA>
						<MkA :to="userPage(me)" :class="$style.home">
							{{ i18n.ts._community.myPage }}<i class="ti ti-chevron-right" aria-hidden="true"></i>
						</MkA>
					</div>
				</div>
				<div :class="$style.name">
					<MkA :to="userPage(me)" class="_nowrap"><MkUserName :user="me"/></MkA>
					<img v-for="(badge, index) in badges" :key="index" :src="badge.iconUrl!" :alt="badge.name" :title="badge.name"/>
					<MkAcct :user="me" :class="$style.acct" class="_nowrap"/>
				</div>
				<div v-if="me.description" :class="$style.bio" class="_selectable">
					<Mfm :text="me.description" :author="me" :plain="true" :isNote="false"/>
				</div>
			</div>
			<div :class="$style.stats">
				<MkA :to="userPage(me)"><b>{{ number(me.notesCount) }}</b>{{ i18n.ts.notes }}</MkA>
				<MkA :to="userPage(me, 'following')"><b>{{ number(me.followingCount) }}</b>{{ i18n.ts.following }}</MkA>
				<MkA :to="userPage(me, 'followers')"><b>{{ number(me.followersCount) }}</b>{{ i18n.ts.followers }}</MkA>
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
			<h2>{{ i18n.ts._community.myTools }}</h2>
			<div :class="$style.tools">
				<MkA v-for="item in tools" :key="item.to" :to="item.to"><i :class="item.icon" aria-hidden="true"></i>{{ item.title }}</MkA>
				<button v-if="openWidgets" class="_button" @click="openWidgets"><i class="ti ti-apps" aria-hidden="true"></i>{{ i18n.ts.widgets }}</button>
			</div>
		</section>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, inject, ref } from 'vue';
import { userPage } from '@@/js/user.js';
import { ensureSignin, iAmModerator } from '@/i.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { prefer } from '@/preferences.js';
import { getStaticImageUrl } from '@/utility/media-proxy.js';
import number from '@/filters/number.js';

const me = ensureSignin();
const failedBanner = ref<string | null>(null);
const banner = computed(() => {
	if (!me.bannerUrl) return null;
	return prefer.s.disableShowingAnimatedImages ? getStaticImageUrl(me.bannerUrl) : me.bannerUrl;
});
const badges = computed(() => me.badgeRoles?.filter(role => role.iconUrl).slice(0, 3));

const openWidgets = inject<(() => void) | null>('openCommunityWidgets', null);
const activity = [
	{ tab: 'likes', icon: 'ti ti-heart', title: i18n.ts._communitySearch.likes },
	{ tab: 'comments', icon: 'ti ti-message-circle', title: i18n.ts._communitySearch.comments },
	{ tab: 'history', icon: 'ti ti-history', title: i18n.ts._communitySearch.history },
];
const content = [
	{ title: i18n.ts.favorites, hint: i18n.ts._community.privateSaves, icon: 'ti ti-star', to: '/my/favorites' },
	{ title: i18n.ts._community.collections, hint: i18n.ts._community.collectionsInfo, icon: 'ti ti-paperclip', to: '/my/clips' },
	{ title: i18n.ts._community.myTopics, hint: i18n.ts._community.topicLinks, icon: 'ti ti-hash', to: '/explore#subscriptions' },
	{ title: i18n.ts.draftsAndScheduledNotes, hint: [i18n.ts._community.localDrafts, i18n.ts._community.cloudDrafts].join(' · '), icon: 'ti ti-file-text', to: '/my/drafts' },
];

const tools = [
	{ title: i18n.ts._communityGrowth.reports, icon: 'ti ti-shield-check', to: '/my/reports' },
	...(iAmModerator ? [{ title: i18n.ts._communityModeration.panel, icon: 'ti ti-shield', to: '/admin/abuses' }] : []),
	{ title: i18n.ts.drive, icon: 'ti ti-cloud', to: '/my/drive' },
	{ title: i18n.ts.lists, icon: 'ti ti-list', to: '/my/lists' },
	{ title: i18n.ts.antennas, icon: 'ti ti-antenna', to: '/my/antennas' },
	{ title: i18n.ts.channel, icon: 'ti ti-device-tv', to: '/channels' },
	{ title: i18n.ts.followRequests, icon: 'ti ti-user-plus', to: '/my/follow-requests' },
	{ title: i18n.ts.settings, icon: 'ti ti-settings', to: '/settings' },
];

definePage(() => ({
	title: i18n.ts._community.myProfile,
	icon: 'ti ti-user',
}));
</script>

<style lang="scss" module>
.identity {
	container-type: inline-size;
}

.cover {
	height: clamp(112px, 34cqi, 204px);
	background:
		radial-gradient(circle at 73% 45%, color-mix(in srgb, var(--MI_THEME-panel) 75%, transparent) 0 6%, transparent 6.3%),
		radial-gradient(ellipse 65% 80% at 92% 133%, color-mix(in srgb, var(--MI_THEME-accent) 28%, var(--MI_THEME-panel)) 99%, transparent 100%),
		radial-gradient(ellipse 65% 90% at 25% 135%, color-mix(in srgb, var(--MI_THEME-accent) 16%, var(--MI_THEME-panel)) 99%, transparent 100%),
		linear-gradient(155deg, color-mix(in srgb, var(--MI_THEME-accent) 38%, var(--MI_THEME-panel)), var(--MI_THEME-panel));

	img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
}

.profile {
	--gutter: clamp(16px, 5cqi, 28px);
	padding: 0 var(--gutter);
}

.top {
	display: flex;
	justify-content: space-between;
	align-items: flex-start;
	gap: 12px;
}

.portrait {
	--size: clamp(72px, 22cqi, 100px);
	margin-top: calc(var(--size) * -.5);
	position: relative;
	margin-inline-start: 4px;
}

// MkAvatar uses a decoration canvas twice the size of the portrait.
.decorated {
	--size: clamp(64px, 20cqi, 88px);
	margin-top: calc(var(--size) * -.62);
	margin-inline-start: calc(var(--size) * .5 - var(--gutter) + 2px);
	margin-inline-end: calc(var(--size) * .5 - 12px);
	margin-bottom: calc(var(--size) * .5);
}

@container (width < 560px) {
	.top:has(.decorated) + .name {
		margin-top: 4px;
	}
}

.avatar {
	width: var(--size);
	height: var(--size);
	background: var(--MI_THEME-panel);
	box-shadow: 0 0 0 4px var(--MI_THEME-panel);
}

.actions {
	display: flex;
	flex-wrap: wrap;
	justify-content: flex-end;
	gap: 8px;
	padding-top: 12px;

	a {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 5px;
		min-height: 36px;
		padding: 0 13px;
		border-radius: 999px;
		background: var(--MI_THEME-buttonBg);
		font-size: .92em;
		font-weight: bold;
		overflow-wrap: anywhere;
		text-align: center;

		&.home {
			background: var(--MI_THEME-accentedBg);
		}

		&:hover {
			text-decoration: none;
			background: var(--MI_THEME-buttonHoverBg);
		}
	}
}

.name {
	display: flex;
	align-items: center;
	gap: 6px;
	margin-top: 14px;

	a {
		font-size: 1.35em;
		font-weight: bold;
	}

	> img {
		width: 1.25em;
		height: 1.25em;
		object-fit: contain;
	}
}

.acct {
	flex-shrink: 0;
	opacity: .72;
	max-width: 36%;
	font-size: .94em;
}

.bio {
	margin-top: 7px;
	overflow-wrap: anywhere;
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	overflow: hidden;
	line-height: 1.6;
}

@container (min-width: 560px) {
	.profile {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		column-gap: 12px;
		align-items: start;
	}

	.top {
		display: contents;
	}

	.portrait {
		grid-area: 1 / 1 / 3 / 2;
	}

	.name {
		grid-area: 1 / 2;
		margin-top: 16px;
	}

	.bio {
		grid-area: 2 / 2 / 3 / 4;
	}

	.actions {
		grid-area: 1 / 3;
		max-width: 250px;
	}
}

@container (max-width: 400px) {
	.actions a {
		padding: 0 8px;
	}
}

@container (max-width: 355px) {
	.actions {
		gap: 5px;

		i {
			display: none;
		}
	}
}

.stats, .tools {
	display: grid;
	text-align: center;
	font-size: .9em;

	a, button {
		display: grid;
		align-content: start;
		justify-items: center;
		gap: 6px;
		padding: 8px 2px;
		border-radius: 10px;
		overflow-wrap: anywhere;

		&:hover {
			background: var(--MI_THEME-panelHighlight);
			text-decoration: none;
		}
	}
}

.stats {
	grid-template-columns: repeat(3, minmax(0, 1fr));
	margin: 12px 14px 10px;

	a + a {
		position: relative;

		&::before {
			content: "";
			position: absolute;
			inset-inline-start: 0;
			top: 25%;
			height: 50%;
			border-inline-start: 1px solid var(--MI_THEME-divider);
		}
	}

	b {
		font-size: 1.25em;
	}
}

.section {
	padding: 14px;

	h2 {
		margin: 4px 6px 10px;
		font-size: 1em;
	}
}

.row {
	display: flex;
	align-items: center;
	gap: 14px;
	border-radius: 12px;
	padding: 12px 6px;

	&:hover {
		text-decoration: none;
		background: var(--MI_THEME-panelHighlight);
	}

	> i:last-child {
		margin-inline-start: auto;
		opacity: .6;
	}

	> i:first-child {
		background: color-mix(in srgb, var(--MI_THEME-accent) 12%, transparent);
		color: var(--MI_THEME-accent);
		font-size: 1.2em;
		padding: 10px;
		border-radius: 12px;
	}

	small {
		display: block;
		margin-top: 4px;
		opacity: .7;
	}
}

.tools {
	grid-template-columns: repeat(4, minmax(0, 1fr));
	row-gap: 8px;

	i {
		font-size: 1.5em;
	}
}

.tools.activity {
	grid-template-columns: repeat(3, minmax(0, 1fr));
	padding-bottom: 8px;
	border-bottom: 1px solid var(--MI_THEME-divider);
}
</style>
