<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section v-if="works.length" class="_panel" :class="$style.panel" data-art-discovery>
	<header>
		<strong><i class="ti ti-palette" aria-hidden="true"></i>{{ topic ? labels.creations : period ? labels.popularArt : labels.discoverArt }}</strong>
		<button v-if="topic" class="_textButton" @click="emit('all')">{{ labels.viewAll }} <i class="ti ti-chevron-right" aria-hidden="true"></i></button>
		<MkA v-else class="_link" to="/gallery">{{ i18n.ts._communityTools.gallery }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
	</header>
	<div ref="grid" :class="$style.grid">
		<MkGalleryPostPreview v-for="post in works" :key="post.id" :post="post" compact/>
	</div>
</section>
</template>

<script lang="ts" setup>
import { topicGallery } from './portfolio.js';
import { url } from '@@/js/config.js';
import { computed, onUnmounted, shallowRef, useTemplateRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import MkGalleryPostPreview from '@/components/MkGalleryPostPreview.vue';
import { useTopicSubscriptions } from '@/composables/use-topic-subscriptions.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { artKeys, artPicks, recentArt } from '@/utility/art-picks.js';
import type { Exposure } from '@/utility/art-picks.js';
import { discussionPreferences } from '@/utility/discussion-selection.js';
import { checkWordMute } from '@/utility/check-word-mute.js';
import { hideList, matchHiddenNote } from '@/utility/temporary-hide.js';
import { useGlobalEvent } from '@/events.js';

const props = defineProps<{ topic?: string; period?: 'day' | 'week'; notes?: readonly entities.Note[]; interests?: string[] }>();
const emit = defineEmits<{ all: [] }>();
const grid = useTemplateRef('grid');
const labels = i18n.ts._portfolio;
const prefs = discussionPreferences();
const account = $i;
const storageKey = 'wowcool:art:1:' + account?.id;
const list = hideList();
const candidates = shallowRef<entities.GalleryPost[]>([]);
const recorded = new Set<string>();
const { topics } = useTopicSubscriptions(() => !props.topic && !props.period && !props.interests && prefs.personalize);

function history(): Exposure[] {
	try {
		return recentArt(JSON.parse(sessionStorage.getItem(storageKey) ?? '[]'), Date.now());
	} catch {
		return [];
	}
}

const works = computed(() => {
	if (!account) return [];
	const hiddenKinds = prefs.hidden.map(topicGallery).flatMap(filter => 'kind' in filter ? [filter.kind] : []);
	const eligible = candidates.value.filter(post => {
		const c = post.creation;
		const tags = [c?.work ?? '', c?.character ?? ''].filter(Boolean);
		const text = [post.title, post.description, c?.series, ...tags].join(' ');
		const summary = { id: post.id, userId: post.userId, tags, text, cw: null, renote: null };
		return c && !hiddenKinds.includes(c.kind) && post.files?.length && !post.isSensitive && !post.files.some(file => file.isSensitive) && !c?.spoiler &&
			!tags.some(tag => prefs.hidden.includes(tag.normalize('NFKC').toLowerCase())) &&
			!matchHiddenNote(summary, account.id, list?.rules.value ?? []) &&
			!checkWordMute(summary, account, account.mutedWords) && !checkWordMute(summary, account, account.hardMutedWords);
	});
	const seen = history().map(row => row.key).filter(key => !recorded.has(key));
	return artPicks(eligible, seen, props.interests ?? topics.value, props.notes ?? [], url);
});

watch(works, (items, _, cleanup) => {
	const retained = new Set(items.flatMap(artKeys));
	for (const key of recorded) if (!retained.has(key)) recorded.delete(key);
	if (!items.length || !grid.value || typeof IntersectionObserver === 'undefined') return;
	const elements = Array.from(grid.value.children);
	const observer = new IntersectionObserver(entries => {
		const keys = entries.filter(entry => entry.isIntersecting && entry.intersectionRatio >= .4)
			.flatMap(entry => {
				const item = items[elements.indexOf(entry.target)];
				if (!item) return [];
				observer.unobserve(entry.target);
				return artKeys(item);
			});
		if (!keys.length) return;
		keys.forEach(key => recorded.add(key));
		const now = Date.now();
		try {
			sessionStorage.setItem(storageKey, JSON.stringify(recentArt([...history().filter(row => !keys.includes(row.key)), ...keys.map(key => ({ key, at: now }))], now)));
		} catch { /* Storage may be disabled. */ }
	}, { threshold: .4 });
	elements.forEach((el, index) => {
		if (items[index] && !recorded.has('post:' + items[index].id)) observer.observe(el);
	});
	cleanup(() => observer.disconnect());
}, { flush: 'post' });

const controller = new AbortController();
if (account) {
	misskeyApi('gallery/posts', { discovery: props.period ?? 'picks', ...(props.topic ? topicGallery(props.topic) : {}), limit: 8 }, undefined, controller.signal)
		.then(items => { candidates.value = items; }).catch(() => { /* Optional content. */ });
}
onUnmounted(() => controller.abort());
useGlobalEvent('galleryDeleted', author => { candidates.value = candidates.value.filter(post => post.userId !== author); });
useGlobalEvent('galleryUpdated', updated => { candidates.value = candidates.value.filter(post => post.id !== updated.id); });
</script>

<style lang="scss" module>
.panel {
	padding: 14px;
	container-type: inline-size;
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 10px;
		strong i { margin-inline-end: 8px; color: var(--MI_THEME-accent); }
		a, button { font-size: .9em; }
	}
}
.grid {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 10px;
	&:has(> :nth-child(2):last-child) {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
	> :only-child {
		grid-column: 1 / -1;
		display: grid !important;
		grid-template-columns: 100px minmax(0, 1fr);
		grid-template-rows: 1fr 1fr;
		> :first-child { grid-row: span 2; }
		> strong { align-self: end; }
		> :last-child { align-self: start; }
	}
	@container (max-width: 500px) {
		grid-template-columns: repeat(2, minmax(0, 1fr));
		> :nth-child(3) { display: none; }
	}
}
</style>
