<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<MkProfileHeader :class="layout.bar" :title="current.title" fallback="/my">
			<button v-if="!art && records.length" class="_button" :aria-label="full ? library.compact : library.full" :title="full ? library.compact : library.full" @click="full = !full">
				<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
					<path v-if="full" d="M4 5h2m4 0h10M4 12h2m4 0h10M4 19h2m4 0h10"/>
					<g v-else><rect x="3" y="3" width="18" height="11" rx="2"/><path d="M4 18h16M4 22h10"/></g>
				</svg>
			</button>
		</MkProfileHeader>
	</template>
	<div :class="layout.body">
		<XSavedTabs v-if="tab === 'saved'" :active="art ? 'art' : 'posts'"/>
		<nav v-else-if="tab !== 'history'" :class="$style.tabs" :aria-label="i18n.ts._community.manageContent">
			<button v-for="item in tabs" :key="item.key" class="_button" :aria-current="tab === item.key ? 'page' : undefined" @click="switchTab(item.key)">{{ item.short }}</button>
		</nav>
		<div v-if="tab === 'posts'" :class="$style.tools">
			<div :class="layout.tabs">
				<button class="_button" :aria-pressed="!media" @click="media = false">{{ i18n.ts.all }}</button>
				<button class="_button" :aria-pressed="media" @click="media = true">{{ i18n.ts.withFiles }}</button>
			</div>
			<MkA to="/my/drafts"><i class="ti ti-file-pencil" aria-hidden="true"></i> {{ i18n.ts._communityProfile.drafts }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		</div>
		<div v-if="tab === 'likes'" :class="$style.tools">
			<div :class="layout.tabs">
				<button class="_button" :aria-pressed="likesOnly" @click="likesOnly = true">{{ i18n.ts._communityContent.onlyLikes }}</button>
				<button class="_button" :aria-pressed="!likesOnly" @click="likesOnly = false">{{ i18n.ts._community.likes }}</button>
			</div>
		</div>
		<template v-if="tab === 'history'">
			<div :class="$style.options">
				<MkSwitch :modelValue="enabled" :ariaLabel="library.localViews" :disabled="failed" @update:modelValue="toggle">
					{{ library.localViews }}
					<template #caption>{{ labels.historyHint }}</template>
				</MkSwitch>
				<MkInfo v-if="failed" warn>{{ labels.storageError }}</MkInfo>
				<div v-if="items.length || failed" :class="$style.manage">
					<button v-if="items.length" class="_textButton" @click="manage = !manage">{{ manage ? i18n.ts.cancel : i18n.ts.manage }}</button>
					<button v-if="manage" class="_textButton" :disabled="!selected.size" @click="removeSelected">{{ library.removeOne }} ({{ selected.size }})</button>
					<button v-if="manage || failed" class="_textButton" @click="clear(labels.clearHistory)">{{ library.clearViews }}</button>
				</div>
			</div>
		</template>
		<div v-if="tab === 'saved'" :class="$style.tools">
			<span><i class="ti ti-lock" aria-hidden="true"></i> {{ i18n.ts._community.privateSaves }}</span>
			<button v-if="!art && records.length > 1" class="_button" :title="i18n.ts.sort" @click="sort">
				<i class="ti ti-arrows-sort" aria-hidden="true"></i> {{ favorites.order.value === 'newest' ? i18n.ts._order.newest : i18n.ts._order.oldest }}
			</button>
		</div>
		<div v-if="!art && (records.length || query)" :class="$style.filter">
			<i class="ti ti-search" aria-hidden="true"></i>
			<input v-model="query" type="search" :aria-label="library.browse" :placeholder="library.browse" maxlength="100"/>
		</div>
		<MkPagination v-if="art" key="art" :paginator="artwork">
			<template #empty><MkResult type="empty" emptyIcon="ti-photo" :text="i18n.ts._kuping.emptyShelf"/></template>
			<template #default="{ items: works }">
				<div :class="$style.art">
					<MkGalleryPostPreview v-for="post in works" :key="post.id" :post="post" compact/>
				</div>
			</template>
		</MkPagination>
		<template v-else-if="tab === 'history'">
			<MkResult v-if="!items.length && !failed && enabled" type="empty" emptyIcon="ti-history" :text="labels.noViews">
				<MkA class="_link" to="/explore">{{ i18n.ts._community.recommended }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
			</MkResult>
			<MkResult v-else-if="items.length && !filtered.length && visible.length === items.length" type="empty" emptyIcon="ti-search" :text="library.noResults">
				<button v-if="query" class="_textButton" @click="query = ''">{{ i18n.ts.clear }}</button>
			</MkResult>
			<template v-for="(entry, index) in filtered" :key="entry.id">
				<h2 v-if="!index || differentDay(entry.time, filtered[index - 1].time)" :class="layout.heading">{{ dayLabel(entry.time) }}</h2>
				<div :class="$style.history">
					<input v-if="manage" v-model="selected" :class="$style.check" type="checkbox" :value="entry.id" :aria-label="library.removeOne + ' ' + dateString(entry.time)"/>
					<div v-if="!loaded.has(entry.id)" :class="layout.row"><MkLoading/></div>
					<template v-else-if="entry.note">
						<div v-if="full">
							<MkTime :time="entry.time" mode="detail"/>
							<MkNote :note="entry.note" withHardMute homeCard/>
						</div>
						<XEntry v-else :note="entry.note" :time="entry.time">
							<button v-if="!manage" class="_button" :class="$style.action" :aria-label="library.removeOne" :title="library.removeOne" @click="remove(entry.id)"><i class="ti ti-x" aria-hidden="true"></i></button>
						</XEntry>
					</template>
					<div v-else :class="layout.row">
						<span>{{ labels.unavailable }}</span>
						<button class="_textButton" :disabled="historyBusy" @click="load(entry.id)">{{ i18n.ts.retry }}</button>
						<button v-if="!manage" class="_textButton" @click="remove(entry.id)">{{ library.removeOne }}</button>
					</div>
				</div>
			</template>
			<MkButton v-if="visible.length < items.length" :disabled="historyBusy" rounded center @click="limit += 10">{{ query.trim() ? library.moreMatches : i18n.ts.loadMore }}</MkButton>
		</template>
		<MkPagination v-else :key="tab + likesOnly + media" :paginator="paginator" :forceDisableInfiniteScroll="!!query.trim()">
			<template #empty>
				<MkResult type="empty" :emptyIcon="current.icon" :text="current.empty">
					<MkA v-if="tab === 'saved'" class="_link" to="/explore">{{ i18n.ts._community.recommended }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
				</MkResult>
			</template>
			<template #default>
				<div>
					<MkResult v-if="!filtered.length && !morePages" type="empty" emptyIcon="ti-search" :text="library.noResults">
						<button v-if="query" class="_textButton" @click="query = ''">{{ i18n.ts.clear }}</button>
					</MkResult>
					<template v-for="(entry, index) in filtered" :key="entry.id">
						<h2 v-if="!index || differentDay(entry.time, filtered[index - 1].time)" :class="layout.heading">{{ dayLabel(entry.time) }}</h2>
						<template v-if="entry.note">
							<MkNote v-if="full" :note="entry.note" withHardMute homeCard :initiallySaved="tab === 'saved'"/>
							<XEntry v-else :note="entry.note" :time="entry.time" :comment="tab === 'comments'" :own="tab === 'posts'">
								<template v-if="tab === 'saved'">
									<button class="_button" :class="$style.action" :title="i18n.ts._communityContent.addCollection" :aria-label="i18n.ts._communityContent.addCollection" @click="collect(entry.note, $event)"><i class="ti ti-folder-plus" aria-hidden="true"></i></button>
									<button class="_button" :class="[$style.action, $style.saved]" :title="i18n.ts.unfavorite" :aria-label="i18n.ts.unfavorite" @click="unsave(entry.note.id)"><MkFavoriteIcon :saved="true"/></button>
								</template>
								<button v-else-if="tab === 'likes' && entry.note.myReaction" class="_button" :class="[$style.action, $style.liked]" :aria-label="reactionLabel(entry.note)" :title="reactionLabel(entry.note)" @click="undo(entry.note)">
									<i v-if="isHeart(entry.note)" class="ti ti-heart-filled" aria-hidden="true"></i>
									<MkReactionIcon v-else :reaction="entry.note.myReaction"/>
								</button>
								<button v-else-if="tab === 'comments' || tab === 'posts'" class="_button" :class="$style.action" :aria-label="i18n.ts.more" @click="actions(entry.note, $event)"><i class="ti ti-dots" aria-hidden="true"></i></button>
							</XEntry>
						</template>
					</template>
				</div>
			</template>
		</MkPagination>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, markRaw, onActivated, onDeactivated, onBeforeUnmount, ref, shallowReactive, watch } from 'vue';
import type { entities } from 'misskey-js';
import layout from './library/library.module.scss';
import XSavedTabs from './library/saved-tabs.vue';
import XEntry from './library/entry.vue';
import { dayLabel, differentDay } from './library/dates.js';
import { matchesEntry } from './library/preview.js';
import MkProfileHeader from '@/components/MkProfileHeader.vue';
import MkPagination from '@/components/MkPagination.vue';
import MkGalleryPostPreview from '@/components/MkGalleryPostPreview.vue';
import MkNote from '@/components/MkNote.vue';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkFavoriteIcon from '@/components/MkFavoriteIcon.vue';
import MkReactionIcon from '@/components/MkReactionIcon.vue';
import { dateString } from '@/filters/date.js';
import { useGlobalEvent } from '@/events.js';
import { isLikeReaction } from '@/utility/like-reaction.js';
import { ensureSignin } from '@/i.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { useRouter } from '@/router.js';
import { removeActivityNote } from '@/utility/community-content.js';
import { Paginator } from '@/utility/paginator.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { canRemember } from '@/utility/community-history.js';
import { useCommunityHistory } from '@/composables/use-community-history.js';
import { changeFavorite } from '@/composables/use-note-favorite.js';
import { useNoteReaction } from '@/composables/use-note-reaction.js';
import { getNoteMenu, getNoteClipMenu } from '@/utility/get-note-menu.js';
import * as os from '@/os.js';

const props = defineProps<{ initialTab?: string; art?: boolean }>();
const me = ensureSignin();
const router = useRouter();
const labels = i18n.ts._communitySearch;
const library = i18n.ts._communityLibrary;
const likesOnly = ref(true);
const media = ref(false);
const tabs = computed(() => [
	{ key: 'saved', title: i18n.ts._communityProfile.saved, short: i18n.ts.favorites, icon: 'ti-bookmark', empty: i18n.ts._viewFeedback.saved },
	{ key: 'likes', title: likesOnly.value ? i18n.ts._communityProfile.liked : i18n.ts._community.likes, short: library.likes, icon: 'ti-heart', empty: likesOnly.value ? labels.noLikes : i18n.ts._communityContent.noReactions },
	{ key: 'comments', title: i18n.ts._communityProfile.commented, short: library.comments, icon: 'ti-message-circle', empty: labels.noComments },
	{ key: 'history', title: labels.history, short: library.views, icon: 'ti-history', empty: labels.noViews },
	{ key: 'posts', title: i18n.ts._community.topicMine, short: library.posts, icon: 'ti-notes', empty: i18n.ts.noNotes },
] as const);
const current = computed(() => tabs.value.find(t => t.key === props.initialTab) ?? tabs.value[1]);
const tab = computed(() => current.value.key);
const query = ref('');
const full = ref(false);
const manage = ref(false);
const selected = ref(new Set<string>());
const { items, failed, enabled, toggle, remove, removeEntries, clear } = useCommunityHistory(me.id, 'views');
const likes = computed(() => markRaw(new Paginator('users/reactions', { limit: 15, params: { userId: me.id, likesOnly: likesOnly.value } })));
const favorites = markRaw(new Paginator('i/favorites', { limit: 15, canFetchDetection: 'limit' }));
const posts = computed(() => markRaw(new Paginator('users/notes', { limit: 15, params: { userId: me.id, profileView: 'posts', withRenotes: false, withFiles: media.value } })));
const comments = markRaw(new Paginator('users/notes', { limit: 15, params: { userId: me.id, repliesOnly: true, withChannelNotes: true } }));
const paginator = computed(() => tab.value === 'saved' ? favorites : tab.value === 'likes' ? likes.value : tab.value === 'posts' ? posts.value : comments);
const active = ref(true);
const artwork = markRaw(new Paginator('i/gallery/posts', { limit: 12, params: { saved: true } }));
const morePages = computed(() => paginator.value.order.value === 'oldest' ? paginator.value.canFetchNewer.value : paginator.value.canFetchOlder.value);
const limit = ref(10);
const visible = computed(() => active.value && tab.value === 'history' ? items.value.slice(0, limit.value) : []);
const loaded = shallowReactive(new Map<string, entities.Note | null>());
const loading = new Map<string, AbortController>();
const historyBusy = computed(() => visible.value.some(item => !loaded.has(item.value)));
const records = computed(() => {
	if (tab.value === 'history') return visible.value.map(item => ({ id: item.value, time: new Date(item.time).toISOString(), note: loaded.get(item.value) }));
	if (tab.value === 'saved' || tab.value === 'likes') return (tab.value === 'saved' ? favorites : likes.value).items.value.map(item => ({ id: item.id, time: item.createdAt, note: item.note }));
	return (tab.value === 'posts' ? posts.value : comments).items.value.map(note => ({ id: note.id, time: note.createdAt, note }));
});
const filtered = computed(() => {
	if (!query.value.trim()) return records.value;
	return records.value.filter(item => item.note ? matchesEntry(item.note, query.value, tab.value === 'comments') : !loaded.has(item.id));
});

function sort() {
	const oldest = favorites.order.value === 'newest';
	favorites.order.value = oldest ? 'oldest' : 'newest';
	favorites.initialDirection = oldest ? 'newer' : 'older';
	void favorites.reload();
}

function switchTab(key: string) {
	if (tab.value === key) return;
	if (key === 'saved') router.replace('/my/favorites');
	else router.replace('/my/activity', { query: { tab: key } });
}

watch([tab, media, likesOnly], () => {
	query.value = '';
	manage.value = false;
});
watch([manage, query, items], () => {
	selected.value.clear();
	if (!items.value.length) manage.value = false;
});

async function removeSelected() {
	const entries = visible.value.filter(item => selected.value.has(item.value));
	if (!entries.length || (await os.confirm({ type: 'warning', danger: true, text: i18n.tsx._communityLibrary.removeViews({ n: entries.length }), okText: library.removeOne })).canceled) return;
	removeEntries(entries);
	if (!failed.value) manage.value = false;
}

async function load(id: string) {
	if (loading.has(id) || loading.size >= 5) return;
	const controller = new AbortController();
	loading.set(id, controller);
	loaded.delete(id);
	try {
		const note = await misskeyApi('notes/show', { noteId: id }, undefined, controller.signal);
		if (!controller.signal.aborted) loaded.set(id, canRemember(note) ? note : null);
	} catch {
		if (!controller.signal.aborted) loaded.set(id, null);
	} finally {
		if (loading.get(id) === controller) {
			loading.delete(id);
			const next = visible.value.find(entry => !loaded.has(entry.value) && !loading.has(entry.value));
			if (next) void load(next.value);
		}
	}
}

function stop(id: string) {
	loading.get(id)?.abort();
	loading.delete(id);
	loaded.delete(id);
}

watch(visible, entries => {
	const ids = new Set(entries.map(entry => entry.value));
	for (const id of [...loaded.keys(), ...loading.keys()]) {
		if (!ids.has(id)) stop(id);
	}
	for (const id of ids) {
		if (!loaded.has(id)) void load(id);
	}
}, { immediate: true });

async function collect(note: entities.Note, ev: PointerEvent) {
	const anchor = ev.currentTarget as HTMLElement;
	try {
		const menu = await getNoteClipMenu({ note });
		if (anchor.isConnected) await os.popupMenu(menu, anchor, { menuTitle: i18n.ts._communityContent.addCollection });
	} catch {
		os.toast(i18n.ts.somethingHappened);
	}
}

async function unsave(id: string) {
	await changeFavorite(id, false);
}

function isHeart(note: entities.Note) {
	return note.reactionAcceptance === 'likeOnly' || isLikeReaction(note.myReaction);
}

function reactionLabel(note: entities.Note) {
	return isHeart(note) ? i18n.ts._community.unlike : library.undoEmoji;
}

async function undo(note: entities.Note) {
	const reaction = note.myReaction;
	if (!reaction || (await os.confirm({ type: 'question', text: isHeart(note) ? i18n.ts.unlikeConfirm : i18n.ts.cancelReactionConfirm, okText: reactionLabel(note) })).canceled) return;
	if (note.myReaction === reaction) await useNoteReaction(note.id, () => note.myReaction).submit(null);
}

function actions(note: entities.Note, ev: PointerEvent) {
	const menu = getNoteMenu({ note, hideTranslation: true, translating: ref(false), translation: ref(null) });
	os.popupMenu(menu, ev.currentTarget ?? ev.target, { menuTitle: i18n.ts.more });
}

let timer: number | undefined;

function refreshSoon() {
	window.clearTimeout(timer);
	timer = window.setTimeout(() => void paginator.value.reload(), 120);
}

useGlobalEvent('noteDeleted', id => {
	for (const list of [comments, posts.value]) {
		list.removeItem(id);
		if (active.value && paginator.value === list && !list.items.value.length && list.canFetchOlder.value) void list.reload();
	}
	removeActivityNote(likes.value, id);
	removeActivityNote(favorites, id);
	if (comments.items.value.some(note => note.replyId === id) && active.value && tab.value === 'comments') refreshSoon();
	if (loaded.has(id) || loading.has(id)) {
		stop(id);
		loaded.set(id, null);
	}
});
useGlobalEvent('noteUpdated', note => {
	if (loaded.has(note.id) || loading.has(note.id)) {
		stop(note.id);
		loaded.set(note.id, canRemember(note) ? note : null);
	}
	if (active.value && !props.art && tab.value !== 'history' && records.value.some(item => item.note?.id === note.id || item.note?.replyId === note.id)) refreshSoon();
});
useGlobalEvent('galleryBookmarkChanged', () => {
	if (active.value && props.art) void artwork.reload();
});
useGlobalEvent('favoriteChanged', (id, saved) => {
	if (!active.value || props.art || tab.value !== 'saved') return;
	if (saved) refreshSoon();
	else removeActivityNote(favorites, id);
});
useGlobalEvent('myReactionChanged', (id, reaction) => {
	if (!active.value || tab.value !== 'likes') return;
	if (!reaction) removeActivityNote(likes.value, id);
	else refreshSoon();
});
onActivated(() => {
	if (!active.value && tab.value !== 'history') void (props.art ? artwork : paginator.value).reload();
	active.value = true;
});
onDeactivated(() => {
	active.value = false;
	manage.value = false;
	selected.value.clear();
	window.clearTimeout(timer);
});
onBeforeUnmount(() => {
	window.clearTimeout(timer);
	for (const controller of loading.values()) controller.abort();
});
definePage(() => ({ title: current.value.title, icon: 'ti ' + current.value.icon }));
</script>

<style lang="scss" module>
.tabs {
	display: flex;
	justify-content: space-between;
	gap: 6px;
	overflow-x: auto;
	scrollbar-width: none;
	border-bottom: 1px solid var(--MI_THEME-divider);
	button {
		flex: 1 0 auto;
		min-height: 46px;
		min-width: 44px;
		position: relative;
		&[aria-current] {
			color: var(--MI_THEME-accent);
			font-weight: 600;
			&::after {
				content: '';
				position: absolute;
				bottom: 0;
				left: 50%;
				transform: translateX(-50%);
				width: 32px;
				height: 3px;
				background: var(--MI_THEME-brand, var(--MI_THEME-accent));
				border-radius: 8px;
			}
		}
	}
}
.tools, .manage {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 8px;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	font-size: .93rem;
	> a, > span { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; }
	> a { color: var(--MI_THEME-accent); font-weight: 600; }
}
.tools { margin-top: 12px; }
.manage button { min-height: 36px; }
.art { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(145px, 46%), 1fr)); gap: 12px; margin-top: 12px; }
.options {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 8px;
	> :first-child { flex: 1; min-width: 210px; }
}
.tools button { min-height: 40px; }
.manage { color: var(--MI_THEME-accent); }

.filter {
	display: flex;
	align-items: center;
	gap: 9px;
	margin-top: 8px;
	padding-inline: 14px;
	min-height: 42px;
	background: var(--MI_THEME-bg);
	border-radius: 22px;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	&:focus-within { outline: 2px solid var(--MI_THEME-accent); }
	input {
		flex: 1;
		min-width: 0;
		border: none;
		outline: none;
		background: transparent;
		font: inherit;
		color: var(--MI_THEME-fg);
		line-height: 40px;
	}
}
.action {
	flex: none;
	display: grid;
	place-items: center;
	width: 40px;
	height: 44px;
	font-size: 18px;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	&:hover { background: var(--MI_THEME-accentedBg); border-radius: 16px; }
}
.saved { color: var(--MI_THEME-saved, var(--MI_THEME-warn)); font-size: 14px; }
.liked { color: var(--MI_THEME-love, var(--MI_THEME-accent)); }
.history {
	display: flex;
	align-items: center;
	gap: 12px;
	> div { flex: 1; min-width: 0; }
}
.check { width: 20px; height: 20px; margin: 0; accent-color: var(--MI_THEME-accent); }
@media (max-width: 600px) {
	.tabs { margin-top: -12px; }
	.action { width: 34px; }
	.filter input { font-size: 16px; }
}
</style>
