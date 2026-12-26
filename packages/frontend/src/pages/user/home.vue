<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<component :is="prefer.s.enablePullToRefresh ? MkPullToRefresh : 'div'" :refresher="() => reload()">
	<div :class="feed.feed">
		<div ref="rootEl" class="ftskorzw" :class="{ wide: !narrow }" style="container-type: inline-size;">
			<div class="main _gaps">
				<div class="profile _gaps">
					<MkAccountMoved v-if="user.movedTo" :movedTo="user.movedTo"/>
					<MkRemoteCaution v-if="user.host != null" :limited="user.canFederate" :href="user.url ?? user.uri!"/>
					<MkInfo v-if="user.host == null && user.username.includes('.')">{{ i18n.ts.isSystemAccount }}</MkInfo>

					<div :key="user.id" class="main _panel" :class="card.card">
						<div ref="bannerEl" class="banner-container" :class="[card.cover, { [card.emptyCover]: !user.bannerUrl }]">
							<div class="banner" :style="style"></div>
						</div>
						<div :class="card.top">
							<div :class="card.portrait"><MkAvatar :class="card.avatar" :user="user" indicator/></div>
							<div :class="card.actions">
								<button class="_button" :class="card.action" :aria-label="i18n.ts.more" @click="menu"><i class="ti ti-dots" aria-hidden="true"></i></button>
								<template v-if="$i?.id === user.id">
									<button v-if="mobile" class="_button" :class="card.action" :aria-label="i18n.ts.share" @click="shareUrl(userPage(user, undefined, true))"><i class="ti ti-share" aria-hidden="true"></i></button>
									<MkA to="/settings/profile">{{ i18n.ts._community.editProfile }}</MkA>
								</template>
								<template v-else>
									<button v-if="user.host && user.canFederate && !user.isBlocking && !user.isBlocked" class="_button" :class="[card.action, card.home]" :title="i18n.ts._communityViewing.contact" :aria-label="i18n.ts._communityViewing.contact" @click="os.post({ specified: user, initialText: '@' + user.username + '@' + user.host + ' ' })">
										<i class="ti ti-mail" aria-hidden="true"></i> {{ i18n.ts._communityRelations.contact }}
									</button>
									<MkA v-else-if="canChat" :to="`/chat/user/${user.id}`" :aria-label="i18n.ts._chat.chatWithThisUser"><i class="ti ti-message-circle" aria-hidden="true"></i></MkA>
									<MkFollowButton v-if="!user.isBlocking && !user.isBlocked" v-model:user="user" inline full suggested relation class="follow" :class="{ invite: !user.isFollowing && !user.hasPendingFollowRequestFromYou }" @changed="onRelationshipChange"/>
								</template>
							</div>
						</div>
						<div :class="card.name">
							<MkUserName :user="user" :nowrap="false"/>
							<small v-if="$i && $i.id !== user.id && user.isFollowed && !user.isFollowing">{{ i18n.ts.followsYou }}</small>
							<MkAcct dir="ltr" :class="card.acct" :user="user"/>
						</div>
						<div v-if="user.host == null && user.isStaff" :class="$style.verification">
							<strong>{{ i18n.ts._team.title }}</strong>
						</div>
						<div v-if="user.host == null && user.verification" :class="$style.verification">
							<strong>{{ i18n.ts._accountVerification[user.verification.kind] }}</strong>
							<span>·</span>
							<span :class="$style.identityText">{{ displayVerification(user.verification.kind, user.verification.description) }}</span>
						</div>
						<div v-if="user.followedMessage != null" class="followedMessage">
							<MkFukidashi class="fukidashi" :tail="narrow ? 'none' : 'left'" negativeMargin>
								<div class="messageHeader">{{ i18n.ts.messageToFollower }}</div>
								<div><MkSparkle><Mfm :plain="true" :text="user.followedMessage" :author="user" class="_selectable"/></MkSparkle></div>
							</MkFukidashi>
						</div>
						<div v-if="iAmModerator && $i?.id !== user.id" class="moderationNote">
							<MkTextarea v-if="editModerationNote || (moderationNote != null && moderationNote !== '')" v-model="moderationNote" manualSave @savingStateChange="(changed) => { isModerationNoteDirty = changed; }">
								<template #label>{{ i18n.ts.moderationNote }}</template>
								<template #caption>{{ i18n.ts.moderationNoteDescription }}</template>
							</MkTextarea>
							<div v-else>
								<MkButton small @click="editModerationNote = true">{{ i18n.ts.addModerationNote }}</MkButton>
							</div>
						</div>
						<div v-if="isEditingMemo || memoDraft" class="memo" :class="{'no-memo': !memoDraft}">
							<div class="heading">{{ i18n.ts.memo }}</div>
							<textarea
								ref="memoTextareaEl"
								v-model="memoDraft"
								rows="1"
								@focus="isEditingMemo = true"
								@blur="updateMemo"
								@input="adjustMemoTextarea"
							></textarea>
						</div>
						<div v-if="user.isLocked || user.isBot" :class="$style.status">
							<span v-if="user.isLocked">{{ i18n.ts._honors.approval }}</span>
							<span v-if="user.isBot">{{ i18n.ts._honors.bot }}</span>
						</div>
						<div v-if="user.description" :class="card.bio">
							<MkOmit>
								<Mfm :text="user.description" :isNote="false" :author="user" class="_selectable"/>
							</MkOmit>
						</div>
						<div v-if="showcase.length" :class="$style.showcase">
							<button v-for="item in showcase" :key="item.name" class="_button" @click="showAchievement(item)">
								<img :src="ACHIEVEMENT_BADGES[item.name].img" alt=""/>
								<span class="_nowrap">{{ titles[`_${item.name}`].title }}</span>
							</button>
						</div>
						<div :class="card.stats">
							<MkA :to="userPage(user, instance.federation === 'none' && user.host == null ? undefined : 'notes')">
								<b>{{ number(user.notesCount) }}</b>
								<span>{{ i18n.ts.notes }}</span>
							</MkA>
							<MkA v-if="isFollowingVisibleForMe(user)" :to="userPage(user, 'following')">
								<b>{{ number(user.followingCount) }}</b>
								<span>{{ i18n.ts._communityProfile.following }}</span>
							</MkA>
							<MkA v-if="isFollowersVisibleForMe(user)" :to="userPage(user, 'followers')">
								<b>{{ number(user.followersCount) }}</b>
								<span>{{ i18n.ts._communityProfile.followers }}</span>
							</MkA>
						</div>
						<MyShortcuts v-if="$i?.id === user.id" :user="user"/>
					</div>
				</div>

				<slot name="tabs"/>
				<slot/>
				<div v-if="aboutOnly" class="_panel _gaps" :class="$style.details">
					<button v-if="$i && $i.id !== user.id && !isEditingMemo && !memoDraft" class="_textButton" @click="showMemoTextarea">
						<i class="ti ti-edit"></i> {{ i18n.ts.addMemo }}
					</button>
					<div class="fields system">
						<dl v-if="user.location" class="field">
							<dt class="name"><i class="ti ti-map-pin ti-fw"></i> {{ i18n.ts.location }}</dt>
							<dd class="value">{{ user.location }}</dd>
						</dl>
						<dl v-if="user.birthday" class="field">
							<dt class="name"><i class="ti ti-cake ti-fw"></i> {{ i18n.ts.birthday }}</dt>
							<dd class="value">{{ user.birthday.replace('-', '/').replace('-', '/') }} ({{ i18n.tsx.yearsOld({ age }) }})</dd>
						</dl>
						<dl class="field">
							<dt class="name"><i class="ti ti-calendar ti-fw"></i> {{ i18n.ts.registeredDate }}</dt>
							<dd class="value">{{ dateString(user.createdAt) }} (<MkTime :time="user.createdAt"/>)</dd>
						</dl>
					</div>
					<div v-if="user.fields.length > 0" class="fields">
						<dl v-for="(field, i) in user.fields" :key="i" class="field">
							<dt class="name">
								<Mfm :text="field.name" :author="user" :plain="true" :colored="false" class="_selectable"/>
							</dt>
							<dd class="value">
								<Mfm :text="field.value" :author="user" :colored="false" class="_selectable"/>
								<i v-if="user.verifiedLinks.includes(field.value)" v-tooltip:dialog="i18n.ts.verifiedLink" class="ti ti-circle-check" :class="$style.verifiedLink"></i>
							</dd>
						</dl>
					</div>
				</div>
				<div v-if="showTimeline && !aboutOnly" class="contents _gaps">
					<XPortfolio v-if="!user.host && !disableNotes" :key="'portfolio-' + user.id" :user="user"/>
					<XShowcase v-if="!user.host && !disableNotes" :key="user.id" :userId="user.id"/>
					<div v-if="user.pinnedNotes.length > 0" class="_gaps">
						<MkNote v-for="note in user.pinnedNotes" :key="note.id" class="note _panel" :note="note" :pinned="true"/>
					</div>
					<div v-if="!disableNotes">
						<MkLazy>
							<XTimeline ref="timelineEl" :withControl="timelineControls" :user="user"/>
						</MkLazy>
					</div>
				</div>
				<XActivity v-else-if="aboutOnly && narrow" :key="user.id" :user="user"/>
			</div>
			<div v-if="!narrow && (aboutOnly || showTimeline)" class="sub _gaps" style="container-type: inline-size;">
				<XFiles :key="user.id" :user="user" @showMore="emit('showMoreFiles')" @loaded="emit('mediaLoaded', $event)"/>
				<XActivity v-if="aboutOnly" :key="user.id" :user="user"/>
			</div>
		</div>
	</div>
</component>
</template>

<script lang="ts" setup>
import { defineAsyncComponent, inject, computed, onMounted, onUnmounted, onActivated, onDeactivated, nextTick, watch, ref, useTemplateRef } from 'vue';
import MyShortcuts from '../my.vue';
import card from '../profile-card.module.scss';
import feed from '../community-feed.module.scss';
import * as Misskey from 'misskey-js';
import { getScrollContainer } from '@@/js/scroll.js';
import XPortfolio from './portfolio.vue';
import XShowcase from './kuping-showcase.vue';
import MkNote from '@/components/MkNote.vue';
import MkFollowButton from '@/components/MkFollowButton.vue';
import MkAccountMoved from '@/components/MkAccountMoved.vue';
import MkFukidashi from '@/components/MkFukidashi.vue';
import MkRemoteCaution from '@/components/MkRemoteCaution.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import MkOmit from '@/components/MkOmit.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkButton from '@/components/MkButton.vue';
import { getUserMenu } from '@/utility/get-user-menu.js';
import number from '@/filters/number.js';
import { instance } from '@/instance.js';
import { invalidateRelationships } from './relationship-cache.js';
import { canWriteInDirectChat } from '../chat/direct-chat-availability.js';
import { userPage } from '@@/js/user.js';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
import { displayVerification } from '@/utility/verification-description.js';
import { $i, iAmModerator } from '@/i.js';
import { dateString } from '@/filters/date.js';
import { ACHIEVEMENT_BADGES, ACHIEVEMENT_TYPES } from '@/utility/achievements.js';
import { confetti } from '@/utility/confetti.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { isFollowingVisibleForMe, isFollowersVisibleForMe } from '@/utility/isFfVisibleForMe.js';
import { shareUrl } from '@/utility/share-url.js';
import { useRouter } from '@/router.js';
import { getStaticImageUrl } from '@/utility/media-proxy.js';
import MkSparkle from '@/components/MkSparkle.vue';
import { prefer } from '@/preferences.js';
import MkPullToRefresh from '@/components/MkPullToRefresh.vue';
import { isBirthday } from '@/utility/is-birthday.js';
import type XTimeline_TypeReferenceOnly from './index.timeline.vue';

function calcAge(birthdate: string): number {
	const date = new Date(birthdate);
	const now = new Date();

	let yearDiff = now.getFullYear() - date.getFullYear();
	const monthDiff = now.getMonth() - date.getMonth();
	const pastDate = now.getDate() < date.getDate();

	if (monthDiff < 0 || (monthDiff === 0 && pastDate)) {
		yearDiff--;
	}

	return yearDiff;
}

const XFiles = defineAsyncComponent(() => import('./index.files.vue'));
const XActivity = defineAsyncComponent(() => import('./index.activity.vue'));
const XTimeline = defineAsyncComponent(() => import('./index.timeline.vue'));

const props = withDefaults(defineProps<{
	user: Misskey.entities.UserDetailed;
	/** Refetches the user in place. Supplied by the parent page. */
	refreshUser?: () => Promise<void>;
	/** Test only; MkNotesTimeline currently causes problems in vitest */
	disableNotes?: boolean;
	aboutOnly?: boolean;
	showTimeline?: boolean;
	timelineControls?: boolean;
}>(), {
	refreshUser: undefined,
	disableNotes: false,
	showTimeline: true,
});

const emit = defineEmits<{
	(ev: 'showMoreFiles'): void;
	(ev: 'mediaLoaded', hasMedia: boolean): void;
}>();

const router = useRouter();
const mobile = inject('communityMobileLayout', ref(false));

const user = ref(props.user);
const canChat = computed(() => $i && canWriteInDirectChat({
	user: user.value,
	myChatAvailability: $i.policies.chatAvailability,
	hasApprovalFromOtherUser: false,
}));

function onRelationshipChange() {
	invalidateRelationships();
	void props.refreshUser?.().catch(() => undefined);
}

watch(() => [user.value, user.value.isBlocking, user.value.isFollowed] as const, ([current], [previous]) => {
	if (current === previous) {
		void props.refreshUser?.().catch(() => undefined);
	}
});

const titles = i18n.ts._achievements._types;
const showcase = computed(() => {
	const profile = $i?.id === user.value.id ? $i : user.value;
	return profile.displayedAchievements?.filter(item => ACHIEVEMENT_TYPES.includes(item.name)).slice(0, 3) ?? [];
});

function showAchievement(item: Misskey.entities.Achievement) {
	const info = titles[`_${item.name}`];
	void os.alert({
		type: 'info',
		title: info.title,
		text: info.description + '\n' + i18n.ts._honors.unlocked + ' · ' + new Date(item.unlockedAt).toLocaleString(),
	});
}

const narrow = ref(true);
const rootEl = useTemplateRef('rootEl');
const bannerEl = useTemplateRef('bannerEl');
const memoTextareaEl = useTemplateRef('memoTextareaEl');
const timelineEl = useTemplateRef<InstanceType<typeof XTimeline_TypeReferenceOnly>>('timelineEl');
const memoDraft = ref(props.user.memo);
const isEditingMemo = ref(false);
const moderationNote = ref(props.user.moderationNote ?? '');
const editModerationNote = ref(false);
const isModerationNoteDirty = ref(false);

watch(moderationNote, async (newValue) => {
	// 再取得した値を同期しただけの場合は保存しない
	if (newValue === (user.value.moderationNote ?? '')) return;
	await misskeyApi('admin/update-user-note', { userId: user.value.id, text: newValue });
	user.value = { ...user.value, moderationNote: newValue };
});

const style = computed(() => {
	if (props.user.bannerUrl == null) return {};
	if (prefer.s.disableShowingAnimatedImages) {
		return {
			backgroundImage: `url(${ getStaticImageUrl(props.user.bannerUrl) })`,
		};
	} else {
		return {
			backgroundImage: `url(${ props.user.bannerUrl })`,
		};
	};
});

const age = computed(() => {
	return props.user.birthday ? calcAge(props.user.birthday) : NaN;
});

function menu(ev: PointerEvent) {
	const { menu, cleanup } = getUserMenu(user.value, router, 'profile');
	os.popupMenu(menu, ev.currentTarget ?? ev.target).finally(cleanup);
}

function showMemoTextarea() {
	isEditingMemo.value = true;
	nextTick(() => {
		memoTextareaEl.value?.focus();
	});
}

function adjustMemoTextarea() {
	if (!memoTextareaEl.value) return;
	memoTextareaEl.value.style.height = '0px';
	memoTextareaEl.value.style.height = `${memoTextareaEl.value.scrollHeight}px`;
}

async function updateMemo() {
	await misskeyApi('users/update-memo', {
		memo: memoDraft.value,
		userId: props.user.id,
	});
	isEditingMemo.value = false;
}

watch(() => props.user, () => {
	user.value = props.user;
	// 編集中は上書きしない (入力中の内容を消してしまう)
	if (!isModerationNoteDirty.value) moderationNote.value = props.user.moderationNote ?? '';
	if (isEditingMemo.value) return;
	memoDraft.value = props.user.memo;
});

// ここでは失敗は握りつぶす（Pull to Refreshがもどらなくなるので）
async function reload() {
	await Promise.allSettled([
		props.refreshUser?.(),
		timelineEl.value?.reload(),
	]);
}

let bannerParallaxResizeObserver: ResizeObserver | null = null;

function calcBannerParallax() {
	if (!bannerEl.value || !CSS.supports('view-timeline-inset', 'auto 100px')) return;
	const elRect = bannerEl.value.getBoundingClientRect();
	const scrollEl = getScrollContainer(bannerEl.value);
	const scrollPosition = scrollEl?.scrollTop ?? window.scrollY;
	const scrollContainerHeight = scrollEl?.clientHeight ?? window.innerHeight;
	const scrollContainerTop = scrollEl?.getBoundingClientRect().top ?? 0;
	const top = scrollPosition + elRect.top - scrollContainerTop;
	const bottom = scrollContainerHeight - top;
	bannerEl.value.style.setProperty('--bannerParallaxInset', `auto ${bottom}px`);
}

function initCalcBannerParallax() {
	if (bannerParallaxResizeObserver) return;
	const scrollEl = bannerEl.value ? getScrollContainer(bannerEl.value) : null;
	if (scrollEl != null && CSS.supports('view-timeline-inset', 'auto 100px')) {
		bannerParallaxResizeObserver = new ResizeObserver(() => {
			calcBannerParallax();
		});
		bannerParallaxResizeObserver.observe(scrollEl);
	}
}

function disposeBannerParallaxResizeObserver() {
	if (bannerParallaxResizeObserver) {
		bannerParallaxResizeObserver.disconnect();
		bannerParallaxResizeObserver = null;
	}
}

const layout = new ResizeObserver(([entry]) => {
	if (entry.contentRect.width > 0) narrow.value = entry.contentRect.width < 1000;
});
onUnmounted(() => layout.disconnect());

onMounted(() => {
	narrow.value = rootEl.value!.clientWidth < 1000;
	layout.observe(rootEl.value!);

	if (isBirthday(user.value)) {
		confetti({
			duration: 1000 * 4,
		});
	}

	nextTick(() => {
		calcBannerParallax();
		adjustMemoTextarea();
	});

	initCalcBannerParallax();
});

onActivated(() => {
	if (bannerEl.value) {
		calcBannerParallax();
		initCalcBannerParallax();
	}
});

onUnmounted(disposeBannerParallaxResizeObserver);
onDeactivated(disposeBannerParallaxResizeObserver);
</script>

<style lang="scss" scoped>
.banner {
	width: 100%;
	height: 100%;
	background: center / cover repeat-y;
}

.ftskorzw .profile .main .follow {
	&.invite {
		background: var(--MI_THEME-primaryButton, var(--MI_THEME-accent));
		color: var(--MI_THEME-primaryButtonFg, var(--MI_THEME-fgOnAccent));
	}
	min-width: 66px;
	max-width: none;
	min-height: var(--MI-actionHeight);
	height: auto;
	padding: 0 11px;
	font-size: .9rem;
}

.profile > .main {
	> .followedMessage {
		padding: 12px 16px 0;

		> .fukidashi {
			display: block;
			--fukidashi-bg: color-mix(in srgb, var(--MI_THEME-accent), var(--MI_THEME-panel) 85%);
			--fukidashi-radius: 16px;
			font-size: 0.9em;

			.messageHeader {
				opacity: 0.7;
				font-size: 0.85em;
			}
		}
	}

	> .moderationNote {
		margin: 12px 16px 0;
	}

	> .memo {
		margin: 12px 16px 0;
		background: transparent;
		color: var(--MI_THEME-fg);
		border: 1px solid var(--MI_THEME-divider);
		border-radius: 8px;
		padding: 8px;
		line-height: 0;

		> .heading {
			text-align: left;
			color: color(from var(--MI_THEME-fg) srgb r g b / 0.5);
			line-height: 1.5;
			font-size: 85%;
		}

		textarea {
			margin: 0;
			padding: 0;
			resize: none;
			border: none;
			outline: none;
			width: 100%;
			height: auto;
			min-height: 0;
			line-height: 1.5;
			color: var(--MI_THEME-fg);
			overflow: hidden;
			background: transparent;
			font-family: inherit;
		}
	}

}

.field {
	display: grid;
	grid-template-columns: 30% minmax(0, 1fr);
	overflow-wrap: anywhere;
	margin: 8px 0;
	.name { font-weight: bold; }
	.value { margin: 0; }
}

@media (prefers-reduced-motion: no-preference) {
	@supports (view-timeline-name: --name) {
		.banner-container {
			view-timeline-name: --bannerParallax;
			view-timeline-inset: var(--bannerParallaxInset, auto);

			> .banner {
				animation: bannerParallaxKeyframes linear both;
				animation-timeline: --bannerParallax;
				animation-range: cover;
			}
		}
	}
}

@keyframes bannerParallaxKeyframes {
	from {
		background-position-y: 50%;
	}
	to {
		background-position-y: calc(50% + 7cqw);
	}
}
</style>

<style lang="scss" module>
.status, .showcase {
	display: flex;
	flex-wrap: wrap;
	padding: 10px 16px 0;
	gap: 8px;
	font-size: .88rem;
}

.showcase { flex-wrap: nowrap; }

.showcase button {
	min-width: 0;
	display: inline-flex;
	align-items: center;
	gap: 6px;
	max-width: 100%;
	min-height: 42px;
	padding: 4px 12px;
	box-sizing: border-box;
	border-radius: 14px;
	background: var(--MI_THEME-bg);
	&:hover, &:focus-visible { background: var(--MI_THEME-accentedBg); }
	img { flex: none; width: 25px; height: 25px; object-fit: contain; }
	span { min-width: 0; }
}

@media (max-width: 410px) {
	.showcase { gap: 5px; padding-inline: 12px; }
	.showcase button {
		padding-inline: 7px;
		gap: 4px;
		img { width: 21px; height: 21px; }
	}
}

.verification {
	display: flex;
	gap: 0 .35em;
	padding: 10px 18px 0;
	font-size: .94rem;
	line-height: 1.6;
	overflow-wrap: anywhere;
	strong { color: var(--MI_THEME-accent); flex: none; }
}
.identityText { white-space: pre-line; min-width: 0; }
.details {
	padding: 16px;
}

.verifiedLink {
	margin-left: 4px;
	color: var(--MI_THEME-success);
}
</style>
