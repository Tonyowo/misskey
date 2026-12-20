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
		<MkButton v-if="$i && !announcement.silence && !isAnnouncementRead(announcement)" :disabled="pendingAnnouncementReads.has(announcement.id)" @click="read(announcement)">{{ i18n.ts._communityGuide.markRead }}</MkButton>
		<MkA v-if="!active || !topic" class="_link" to="/explore#events">{{ i18n.ts._communityGrowth.unavailable }}</MkA>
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
<PageWithHeader v-else>
	<template #header>
		<MkProfileHeader :title="i18n.ts._communityGuide.news" fallback="/announcements">
			<MkA to="/announcements" :aria-label="i18n.ts.announcements" :title="i18n.ts.announcements"><i class="ti ti-list-details" aria-hidden="true"></i></MkA>
		</MkProfileHeader>
	</template>
	<div :class="feed.feed">
		<article v-if="announcement" :key="announcement.id" class="_panel" :class="$style.article">
			<header>
				<div :class="$style.meta">
					<span v-if="announcement.forYou"><i class="ti ti-pin" aria-hidden="true"></i> {{ i18n.ts.forYou }}</span>
					<span v-else-if="announcement.icon === 'warning' || announcement.icon === 'error'" :class="$style.warning"><i class="ti ti-alert-triangle" aria-hidden="true"></i> {{ i18n.ts.announcements }}</span>
					<span v-else><i class="ti ti-speakerphone" aria-hidden="true"></i> {{ i18n.ts.announcements }}</span>
					<MkTime :time="announcement.createdAt" mode="absolute"/>
				</div>
				<h1 class="_selectable"><Mfm :text="announcement.title" plain/></h1>
			</header>
			<img v-if="announcement.imageUrl && !prefer.s.dataSaver.media" :src="announcement.imageUrl" alt="" referrerpolicy="no-referrer"/>
			<div class="_selectable" :class="$style.copy"><Mfm :text="announcement.text"/></div>
			<small v-if="announcement.updatedAt">{{ i18n.ts.updatedAt }} · <MkTime :time="announcement.updatedAt" mode="absolute"/></small>
			<footer>
				<MkA to="/announcements#past"><i class="ti ti-archive" aria-hidden="true"></i> {{ i18n.ts.pastAnnouncements }}</MkA>
				<MkButton v-if="$i && !announcement.silence && !isAnnouncementRead(announcement)" primary rounded :disabled="pendingAnnouncementReads.has(announcement.id)" @click="read(announcement)"><i class="ti ti-check" aria-hidden="true"></i> {{ i18n.ts._communityGuide.markRead }}</MkButton>
			</footer>
		</article>
		<MkError v-else-if="error" @retry="_fetch_()"/>
		<MkLoading v-else/>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { ref, computed, watch } from 'vue';
import * as Misskey from 'misskey-js';
import XAlbum from './event-album.vue';
import XEventEpisode from './event-episode.vue';
import ui from './discovery.module.scss';
import feed from './community-feed.module.scss';
import frame from './library/library.module.scss';
import MkProfileHeader from '@/components/MkProfileHeader.vue';
import MkNoteMediaGrid from '@/components/MkNoteMediaGrid.vue';
import MkPagination from '@/components/MkPagination.vue';
import { Paginator } from '@/utility/paginator.js';
import MkNote from '@/components/MkNote.vue';
import { pleaseLogin } from '@/utility/please-login.js';
import { parseEpisode } from '@/utility/watchlist.js';
import { eventTopic, isCommunityEvent } from '@/utility/community-growth.js';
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
import { acknowledgeAnnouncement, isAnnouncementRead, pendingAnnouncementReads } from '@/utility/announcement-read.js';

const props = defineProps<{
	announcementId: string;
}>();

const announcement = ref<Misskey.entities.Announcement | null>(null);
const error = ref<any>(null);
const path = computed(() => props.announcementId);

const labels = i18n.ts._communityDiscovery;
const event = computed(() => announcement.value && (isCommunityEvent(announcement.value) || announcement.value.eventTarget != null) ? announcement.value : null);
const topic = computed(() => event.value ? eventTopic(event.value.text, event.value.eventTarget) : null);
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

async function read(target: Misskey.entities.Announcement) {
	if (!await acknowledgeAnnouncement(target)) return;
	target.isRead = true;
}

watch(() => path.value, _fetch_, { immediate: true });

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
.article {
	--inset: clamp(18px, 4vw, 36px);
	padding: var(--inset);
	box-shadow: var(--home-shadow);
	overflow-wrap: anywhere;

	h1 {
		font-size: clamp(1.35rem, 3vw, 1.75rem);
		letter-spacing: .01em;
		line-height: 1.42;
		margin: 16px 0 0;
		color: var(--home-ink, var(--MI_THEME-fg));
	}

	> img {
		display: block;
		max-width: 100%;
		max-height: 40dvh;
		margin: 24px auto 0;
		border-radius: var(--MI-radius);
	}

	> small { display: block; margin-top: 20px; opacity: .75; }

	footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 10px;
		margin-top: 20px;
		padding-top: 18px;
		border-top: 1px solid var(--MI_THEME-divider);
		a { display: inline-flex; gap: 7px; align-items: center; min-height: 44px; font-size: .93rem; }
		a:hover { color: var(--MI_THEME-accent); }
	}
}

.meta {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 12px;
	font-size: .86rem;
	color: var(--home-muted, var(--MI_THEME-fg));
	> span {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		color: var(--MI_THEME-accent);
		background: var(--MI_THEME-accentedBg);
		padding: 5px 10px;
		border-radius: 999px;
	}
	> .warning { color: var(--MI_THEME-warnText, var(--MI_THEME-warn)); background: var(--MI_THEME-warnBg); }
}

.copy {
	margin-top: 22px;
	line-height: 1.8;
	font-size: 1.02rem;
}
</style>
