<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader v-if="announcement && event">
	<template #header>
		<MkProfileHeader :class="frame.bar" :title="labels.eventDetails" fallback="/explore">
			<button class="_button" :aria-label="i18n.ts.more" @click="menu"><i class="ti ti-dots" aria-hidden="true"></i></button>
		</MkProfileHeader>
	</template>
	<div :class="[frame.body, ui.body]">
		<div :class="ui.hero">
			<img v-if="announcement.imageUrl && !prefer.s.dataSaver.media" :class="ui.cover" :src="announcement.imageUrl" alt="" referrerpolicy="no-referrer"/>
			<div :class="ui.info">
				<small>
					<i v-if="announcement.icon === 'warning'" class="ti ti-alert-triangle" style="color: var(--MI_THEME-warnText, var(--MI_THEME-warn));"></i>
					<i v-if="announcement.icon === 'error'" class="ti ti-circle-x" style="color: var(--MI_THEME-error);"></i>
					{{ i18n.ts._communityLayout.eventLabel }} ·
					<I18n v-if="active && announcement.eventEndsAt" :src="i18n.ts.eventDeadline" tag="span">
						<template #time><MkTime :time="announcement.eventEndsAt"/></template>
					</I18n>
					<MkTime v-else :time="announcement.createdAt"/>
					<template v-if="announcement.updatedAt"> · {{ i18n.ts.updatedAt }} <MkTime :time="announcement.updatedAt"/></template>
				</small>
				<h2><Mfm :text="announcement.title.slice(4).trim() || i18n.ts._communityGrowth.eventsTitle"/></h2>
				<Mfm v-if="intro" :text="intro" class="_selectable"/>
			</div>
		</div>
		<template v-if="instructions">
			<h2 :class="[frame.heading, ui.heading]">{{ active ? labels.joinInstructions : i18n.ts._communityGrowth.details }}</h2>
			<div :class="ui.description"><Mfm :text="instructions" class="_selectable"/></div>
		</template>
		<MkButton v-if="$i && !announcement.silence && !announcement.isRead" @click="read(announcement)">{{ i18n.ts.gotIt }}</MkButton>
		<MkA v-if="!active || (!topic && !channel)" class="_link" to="/explore#events">{{ i18n.ts._communityGrowth.unavailable }}</MkA>
		<MkA v-if="active && channel" :class="ui.primary" :to="'/channels/' + channel">{{ i18n.ts.channel }}</MkA>
		<template v-if="topic && works">
			<button v-if="active" :disabled="joining" class="_button" :class="ui.primary" @click="join">{{ labels.joinWithTopic }}</button>
			<XEventEpisode v-if="episode && active" :key="topic" :tag="topic" :episode="episode"/>
			<XAlbum v-if="album && active" :key="announcement.id + ':' + albumRefresh" :announcementId="announcement.id" :initialMine="albumRefresh > 0"/>
			<template v-if="!album">
				<h2 :class="[frame.heading, ui.heading, $style.entries]">
					{{ episode ? i18n.ts._watchlist.discuss : labels.entries }}
					<MkA v-if="episode || eventTopic(event.text) !== topic" :to="topicPath(topic)" class="_link">#{{ discussionLabel(topic) }}</MkA>
				</h2>
				<MkPagination :key="topic" :paginator="works">
					<template #default="{ items }">
						<div v-if="discussion" class="_gaps">
							<MkNote v-for="note in items" :key="note.id" :note="note" class="_panel" withHardMute/>
						</div>
						<div v-else :class="ui.works">
							<MkNoteMediaGrid v-for="note in items" :key="note.id" :note="note" square/>
						</div>
					</template>
					<template #empty><small>{{ i18n.ts.nothing }}</small></template>
				</MkPagination>
			</template>
		</template>
	</div>
</PageWithHeader>
<PageWithHeader v-else :actions="headerActions" :tabs="headerTabs">
	<div class="_spacer" style="--MI_SPACER-w: 800px;">
		<Transition
			:enterActiveClass="prefer.s.animation ? $style.fadeEnterActive : ''"
			:leaveActiveClass="prefer.s.animation ? $style.fadeLeaveActive : ''"
			:enterFromClass="prefer.s.animation ? $style.fadeEnterFrom : ''"
			:leaveToClass="prefer.s.animation ? $style.fadeLeaveTo : ''"
			mode="out-in"
		>
			<div v-if="announcement" :key="announcement.id" class="_panel" :class="$style.announcement">
				<div v-if="announcement.forYou" :class="$style.forYou"><i class="ti ti-pin"></i> {{ i18n.ts.forYou }}</div>
				<div :class="$style.header">
					<span v-if="$i && !announcement.silence && !announcement.isRead" style="margin-right: 0.5em;">🆕</span>
					<span style="margin-right: 0.5em;">
						<i v-if="announcement.icon === 'info'" class="ti ti-info-circle"></i>
						<i v-else-if="announcement.icon === 'warning'" class="ti ti-alert-triangle" style="color: var(--MI_THEME-warnText, var(--MI_THEME-warn));"></i>
						<i v-else-if="announcement.icon === 'error'" class="ti ti-circle-x" style="color: var(--MI_THEME-error);"></i>
						<i v-else-if="announcement.icon === 'success'" class="ti ti-check" style="color: var(--MI_THEME-success);"></i>
					</span>
					<Mfm :text="announcement.title" class="_selectable"/>
				</div>
				<div :class="$style.content">
					<Mfm :text="announcement.text" class="_selectable"/>
					<img v-if="announcement.imageUrl" :src="announcement.imageUrl"/>
					<div style="margin-top: 8px; opacity: 0.7; font-size: 85%;">
						{{ i18n.ts.createdAt }}: <MkTime :time="announcement.createdAt" mode="detail"/>
					</div>
					<div v-if="announcement.updatedAt" style="opacity: 0.7; font-size: 85%;">
						{{ i18n.ts.updatedAt }}: <MkTime :time="announcement.updatedAt" mode="detail"/>
					</div>
				</div>
				<div v-if="$i && !announcement.silence && !announcement.isRead" :class="$style.footer">
					<MkButton primary @click="read(announcement)"><i class="ti ti-check"></i> {{ i18n.ts.gotIt }}</MkButton>
				</div>
			</div>
			<MkError v-else-if="error" @retry="_fetch_()"/>
			<MkLoading v-else/>
		</Transition>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { ref, computed, watch } from 'vue';
import * as Misskey from 'misskey-js';
import XAlbum from './event-album.vue';
import XEventEpisode from './event-episode.vue';
import ui from './discovery.module.scss';
import frame from './library/library.module.scss';
import MkProfileHeader from '@/components/MkProfileHeader.vue';
import MkNoteMediaGrid from '@/components/MkNoteMediaGrid.vue';
import MkPagination from '@/components/MkPagination.vue';
import { Paginator } from '@/utility/paginator.js';
import MkNote from '@/components/MkNote.vue';
import { pleaseLogin } from '@/utility/please-login.js';
import { parseEpisode } from '@/utility/watchlist.js';
import { eventChannel, eventTopic, isCommunityEvent } from '@/utility/community-growth.js';
import { topicPath } from '@/utility/community-topics.js';
import MkButton from '@/components/MkButton.vue';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { discussionLabel, discussionPost } from '@/utility/discussion-post.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { $i } from '@/i.js';
import { useGlobalEvent } from '@/events.js';
import { prefer } from '@/preferences.js';
import { updateCurrentAccount } from '@/accounts.js';

const props = defineProps<{
	announcementId: string;
}>();

const announcement = ref<Misskey.entities.Announcement | null>(null);
const error = ref<any>(null);
const path = computed(() => props.announcementId);

const labels = i18n.ts._communityDiscovery;
const event = computed(() => announcement.value && (isCommunityEvent(announcement.value) || announcement.value.eventTarget != null) ? announcement.value : null);
const channel = computed(() => event.value && eventChannel(event.value.text, event.value.eventTarget));
const topic = computed(() => event.value && !channel.value ? eventTopic(event.value.text, event.value.eventTarget) : null);
const album = computed(() => event.value?.eventTarget?.startsWith('album:'));
const albumRefresh = ref(0);
watch(path, () => { albumRefresh.value = 0; });
const episode = computed(() => parseEpisode(topic.value ?? ''));
const lines = computed(() => event.value?.text.trim().split('\n') ?? []);
const intro = computed(() => lines.value.length > 1 ? lines.value[0] : '');
const instructions = computed(() => lines.value.slice(intro.value ? 1 : 0).join('\n').trim());
const discussion = computed(() => !!episode.value || event.value?.eventTarget?.startsWith('topic:'));
const works = computed(() => topic.value ? new Paginator('notes/search-by-tag', {
	limit: 9,
	params: { tag: topic.value, withFiles: discussion.value ? undefined : true },
}) : null);

function menu(ev: MouseEvent) {
	os.popupMenu([
		{ type: 'link', text: i18n.ts._communityLayout.eventLabel, to: '/explore#events' },
		topic.value ? { type: 'link', text: '#' + discussionLabel(topic.value), to: topicPath(topic.value) } : null,
	], ev.currentTarget as HTMLElement);
}

const active = ref(false);
const joining = ref(false);
watch(event, (item, _, onCleanup) => {
	let timer: number | undefined;

	function check() {
		const remaining = item?.eventEndsAt ? Date.parse(item.eventEndsAt) - Date.now() : Infinity;
		active.value = !!item?.eventActive && remaining > 0;
		if (active.value && Number.isFinite(remaining)) timer = window.setTimeout(check, Math.min(remaining, 2147483647));
	}

	check();
	onCleanup(() => window.clearTimeout(timer));
}, { immediate: true });

useGlobalEvent('notePosted', note => {
	if (joining.value && album.value && topic.value && note.tags?.includes(topic.value) && note.files?.length) albumRefresh.value++;
});

async function join() {
	const item = event.value;
	if (!item || !active.value || !topic.value || joining.value) return;
	if (!$i) {
		await pleaseLogin();
		return;
	}
	joining.value = true;
	try {
		const latest = await misskeyApi('announcements/show', { announcementId: item.id }, undefined, AbortSignal.timeout(15000)).catch(() => null);
		if (!latest) {
			if (event.value === item) await os.alert({ type: 'error', text: i18n.ts.tryAgain });
			return;
		}
		if (event.value !== item) return;
		if (!latest.eventActive || latest.eventTarget !== item.eventTarget || latest.text !== item.text || latest.title !== item.title) {
			announcement.value = latest;
			return;
		}
		const current = works.value;
		await os.post(discussionPost(topic.value, $i.id, episode.value?.work, episode.value?.number));
		if (!album.value && current === works.value) await current?.reload();
	} finally {
		joining.value = false;
	}
}

function _fetch_() {
	const id = props.announcementId;
	error.value = null;
	announcement.value = null;
	misskeyApi('announcements/show', {
		announcementId: props.announcementId,
	}).then(async _announcement => {
		if (id === props.announcementId) announcement.value = _announcement;
	}).catch(err => {
		if (id === props.announcementId) error.value = err;
	});
}

async function read(target: Misskey.entities.Announcement): Promise<void> {
	if (target.needConfirmationToRead) {
		const confirm = await os.confirm({
			type: 'question',
			title: i18n.ts._announcement.readConfirmTitle,
			text: i18n.tsx._announcement.readConfirmText({ title: target.title }),
		});
		if (confirm.canceled) return;
	}

	target.isRead = true;
	await misskeyApi('i/read-announcement', { announcementId: target.id });
	if ($i) {
		updateCurrentAccount({
			unreadAnnouncements: $i.unreadAnnouncements.filter((a: { id: string; }) => a.id !== target.id),
		});
	}
}

watch(() => path.value, _fetch_, { immediate: true });

const headerActions = computed(() => []);

const headerTabs = computed(() => []);

definePage(() => ({
	needWideArea: !!event.value,
	title: announcement.value ? announcement.value.title : i18n.ts.announcements,
	icon: 'ti ti-speakerphone',
}));
</script>

<style lang="scss" module>
.entries {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	flex-wrap: wrap;
	a { font-size: 13px; font-weight: normal; overflow-wrap: anywhere; }
}
.fadeEnterActive,
.fadeLeaveActive {
	transition: opacity 0.125s ease;
}
.fadeEnterFrom,
.fadeLeaveTo {
	opacity: 0;
}

.announcement {
	padding: 16px;
}

.forYou {
	display: flex;
	align-items: center;
	line-height: 24px;
	font-size: 90%;
	white-space: pre;
	color: var(--MI_THEME-warnText, var(--MI_THEME-warn));
}

.header {
	margin-bottom: 16px;
	font-weight: bold;
	font-size: 120%;
}

.content {
	> img {
		display: block;
		max-height: 300px;
		max-width: 100%;
	}
}

.footer {
	margin-top: 16px;
}
</style>
