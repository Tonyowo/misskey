<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section class="_panel" :class="$style.panel">
	<div v-if="!work" :class="$style.heading">
		<button class="_button" :aria-expanded="open" @click="toggle">
			<i class="ti ti-file-description" aria-hidden="true"></i> {{ kp.essays }}
			<i class="ti" :class="open ? 'ti-chevron-up' : 'ti-chevron-down'" aria-hidden="true"></i>
		</button>
	</div>
	<small v-if="!work">{{ kp.essayLead }}</small>
	<div v-if="open" :class="$style.actions">
		<button v-if="work" class="_button" :class="feed.pill" :disabled="writing" @click="write"><i class="ti ti-pencil" aria-hidden="true"></i> {{ discussion ? i18n.ts._community.topicPost : kp.writeEssay }}</button>
		<button v-for="mode in modes" :key="mode" class="_button" :class="$style.sort" :aria-pressed="sort === mode" @click="changeSort(mode)">{{ mode === 'latest' ? kp.recentReviews : kp.popularReviews }}</button>
	</div>
	<MkA v-if="discussion && work" :to="topicPath(work.tag)" class="_link" :class="$style.topic">#{{ work.tag }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
	<div v-if="open && !busy && !failed && !more && !notes.length" :class="$style.empty">{{ discussion ? i18n.ts.noNotes : kp.essayEmpty }}</div>
</section>
<template v-if="open">
	<MkNote v-for="note in notes" :key="note.id" class="_panel" :data-scroll-anchor="note.id" :note="note" :workEssayFooter="footer" homeCard withHardMute/>
	<MkLoading v-if="busy"/>
	<MkError v-else-if="failed" @retry="load"/>
	<button v-else-if="more" class="_button" :class="feed.pill" @click="load">{{ i18n.ts.loadMore }}</button>
</template>
</template>

<script lang="ts" setup>
import { computed, onUnmounted, ref, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import { url } from '@@/js/config.js';
import MkNote from '@/components/MkNote.vue';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { discussionPost } from '@/utility/discussion-post.js';
import { topicPath } from '@/utility/community-topics.js';
import { pleaseLogin } from '@/utility/please-login.js';
import { useGlobalEvent } from '@/events.js';
import { essayFooter, essayQuery, discussionQuery, isEssay } from '@/utility/work-essay.js';
import feed from './community-feed.module.scss';

const props = defineProps<{ work?: entities.WorksShowResponse; discussion?: boolean }>();
const kp = i18n.ts._kuping;
const modes = ['latest', 'popular'] as const;
const sort = ref<typeof modes[number]>(props.work ? 'latest' : 'popular');
const footer = computed(() => props.work && !props.discussion ? essayFooter(props.work.tag, url + '/works/' + props.work.id) : undefined);
const open = ref(!!props.work);
const notes = shallowRef<entities.Note[]>([]);
const busy = ref(false);
const writing = ref(false);
const failed = ref(false);
const more = ref(false);
const limit = 8;
let cursor: entities.Note | undefined;
let request: AbortController | undefined;
let disposed = false;

onUnmounted(() => {
	disposed = true;
	request?.abort();
});

if (props.work) void load();
useGlobalEvent('notePosted', note => {
	if (props.discussion && props.work && note.tags?.includes(props.work.tag.normalize('NFKC').toLowerCase()) && note.visibility === 'public') changeSort('latest');
});

function toggle() {
	open.value = !open.value;
	if (open.value && !cursor && !busy.value) void load();
}

function changeSort(mode: typeof modes[number]) {
	sort.value = mode;
	cursor = undefined;
	more.value = false;
	notes.value = [];
	void load();
}

async function load() {
	request?.abort();
	const current = request = new AbortController();
	const timer = window.setTimeout(() => current.abort(), 15000);
	busy.value = true;
	failed.value = false;
	try {
		const seen = new Set(notes.value.map(note => note.id));
		// Advance past pages containing only essays, bounding each user action.
		for (let page = 0; page < 3; page++) {
			const rows = await misskeyApi('notes/search-by-tag', {
				...(props.discussion && props.work ? discussionQuery(props.work.tag) : essayQuery(props.work?.tag)),
				searchMode: sort.value, limit: limit + 1,
				untilId: cursor?.id,
				untilScore: sort.value === 'popular' ? cursor?.searchScore : undefined,
			}, undefined, current.signal);
			if (current !== request || disposed) return;
			more.value = rows.length > limit;
			const batch = rows.slice(0, limit);
			const visible = batch.filter(note => !seen.has(note.id) && (!props.discussion || !isEssay(note.tags)));
			cursor = batch.at(-1);
			if (visible.length) notes.value = [...notes.value, ...visible];
			if (visible.length || !more.value) break;
		}
	} catch {
		if (current === request) failed.value = true;
	} finally {
		window.clearTimeout(timer);
		if (current === request) busy.value = false;
	}
}

async function write() {
	const work = props.work;
	if (!work || writing.value) return;
	writing.value = true;
	try {
		if (!await pleaseLogin() || !$i) return;
		if (props.discussion) {
			await os.post(discussionPost(work.tag, $i.id));
			return;
		}
		if (!footer.value) return;
		let published = false;
		await os.post({
			localDraftKey: 'essay:' + work.id + ':' + $i?.id,
			workEssay: {
				title: work.title,
				footer: footer.value,
				onPublished: () => { published = true; },
			},
		});
		if (!disposed && published) {
			open.value = true;
			changeSort('latest');
		}
	} finally {
		writing.value = false;
	}
}
</script>

<style lang="scss" module>
.panel {
	padding: 10px 18px;

	small {
		display: block;
		padding-bottom: 6px;
		line-height: 1.6;
	}
}

.heading {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	flex-wrap: wrap;

	button {
		min-height: 44px;

		&:first-child {
			display: flex;
			align-items: center;
			gap: 8px;
			font-size: 1.06rem;
			font-weight: bold;

			i:first-child { color: var(--MI_THEME-accent); }
		}
	}
}

.actions {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
	button { min-height: 38px; }
	button:first-child { margin-inline-end: auto; }
}
.sort {
	border-radius: 20px;
	padding-inline: 9px;
	font-size: 14px;
	&[aria-pressed=true] { color: var(--MI_THEME-accent); background: var(--MI_THEME-accentedBg); }
}
.topic { display: inline-flex; align-items: center; min-height: 36px; font-size: 14px; overflow-wrap: anywhere; }
.empty {
	text-align: center;
	padding: 20px 0;
}
</style>
