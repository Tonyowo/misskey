<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="_spacer _gaps" :class="{ [$style.feed]: communityHome && ['featured', 'hot', 'polls'].includes(section ?? '') }" :style="{ '--MI_SPACER-w': communityHome ? 'var(--home-width)' : '740px' }">
	<template v-if="section === 'featured'">
		<XSeason showEvent topicsOnly @topics="groups = $event"/>
		<div class="_panel" :class="$style.filters">
			<div :class="$style.directory" role="group" :aria-label="i18n.ts._interestDirectory.all">
				<button type="button" class="_button" :aria-pressed="!interest" @click="choose()"><i class="ti ti-category" aria-hidden="true"></i>{{ i18n.ts.all }}</button>
				<button v-for="item in expanded ? roots : shortcuts" :key="item.id" class="_button" type="button" :aria-pressed="root?.id === item.id" :title="item.name" @click="choose(item)">
					<img v-if="item.cover && !failedCovers.has(item.cover)" :src="item.cover" alt="" referrerpolicy="no-referrer" loading="lazy" @error="failedCovers.add(item.cover)"/>
					<i v-else :class="directoryIcon(item)" aria-hidden="true"></i>
					<span class="_nowrap">{{ item.name }}</span>
				</button>
				<button v-if="roots.length > shortcuts.length" class="_button" type="button" :aria-expanded="expanded" @click="expanded = !expanded">
					<i :class="expanded ? 'ti ti-chevron-up' : 'ti ti-chevron-down'" aria-hidden="true"></i>{{ expanded ? i18n.ts.close : i18n.ts.more }}
				</button>
			</div>
			<div v-if="root && children.length" :class="$style.children" role="group" :aria-label="root.name">
				<button type="button" class="_button" :aria-pressed="root.id === interest?.id" @click="choose(root)">{{ i18n.ts.all }}</button>
				<button v-for="item in children" :key="item.id" type="button" class="_button _nowrap" :aria-pressed="item.id === interest?.id" :title="item.name" @click="choose(item)">
					{{ item.name }}
				</button>
			</div>
			<section v-if="works.length" :class="$style.works">
				<strong>{{ i18n.ts._community.workTopics }}</strong>
				<div>
					<MkA v-for="work in works" :key="work.tag" :to="topicPath(work.tag)" :title="work.title || work.tag">
						<XCover :work="{ cover: work.cover ?? '' }"/>
						<span class="_nowrap">{{ work.title || work.tag }}</span>
					</MkA>
				</div>
			</section>
			<div v-if="interest && related.length" :class="$style.tags">
				<MkA v-for="tag in related.slice(0, 3)" :key="tag" class="_nowrap" :to="topicPath(tag)" :title="tag">#{{ tag }}</MkA>
			</div>
		</div>
		<MkLoading v-if="loadingTrends || !groups"/>
		<MkResult v-else-if="!recent" type="empty" :text="i18n.ts.noNotes">
			<MkA class="_link" to="/explore#topics">{{ i18n.ts._community.findTopics }}</MkA>
		</MkResult>
		<MkNotesTimeline v-else :key="JSON.stringify(tags)" :homeCard="communityHome" :dateSeparators="false" :paginator="recent" :withControl="false" :pullToRefresh="false">
			<template #empty>
				<MkResult type="empty" :text="i18n.ts.noNotes">
					<MkA class="_link" to="/explore#topics">{{ i18n.ts._community.findTopics }}</MkA>
				</MkResult>
			</template>
		</MkNotesTimeline>
	</template>
	<template v-else-if="section === 'hot'">
		<XSeason showEvent/>
		<XHotWorks v-if="!sidebarSearch" compact/>
		<XHot :refresh="refresh" :homeCard="communityHome" :week="initialSection === 'week'" @busy="emit('busy', $event)" @change="selectSection($event ? 'week' : 'hot')"/>
	</template>
	<MkNotesTimeline v-else-if="section === 'polls'" key="polls" :homeCard="communityHome" :paginator="polls" :withControl="false"/>
	<template v-else-if="section === 'groups' && canBrowseGroups">
		<div :class="$style.search">
			<MkInput v-model="input" type="search" :maxLength="100" :placeholder="i18n.ts._community.searchRooms" :ariaLabel="i18n.ts._community.searchRooms" @enter="search">
				<template #prefix><i class="ti ti-search" aria-hidden="true"></i></template>
			</MkInput>
			<MkButton rounded @click="search">{{ i18n.ts.search }}</MkButton>
		</div>
		<MkPagination :key="query" :paginator="rooms">
			<template #empty><MkResult type="empty" :text="i18n.ts._community.roomsEmpty"/></template>
			<template #default="{ items }">
				<div :class="$style.cards">
					<XRoom v-for="room in items" :key="room.id" :data-scroll-anchor="room.id" :room="room"/>
				</div>
			</template>
		</MkPagination>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, defineAsyncComponent, inject, markRaw, ref, useTemplateRef, watch } from 'vue';
import XCover from './kuping-cover.vue';
import XHotWorks from './explore.hot-works.vue';
import { provideDiscovery } from '@/composables/use-discovery-exposure.js';
import XSeason from './explore.season.vue';
import XRoom from './chat/XRoom.vue';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import MkNotesTimeline from '@/components/MkNotesTimeline.vue';
import MkPagination from '@/components/MkPagination.vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { topicNames, topicPath, topicQuery } from '@/utility/community-topics.js';
import { misskeyApiGet } from '@/utility/misskey-api.js';
import { useRouter } from '@/router.js';
import type { Interest } from '@/utility/community-growth.js';
import type { Category } from '@/utility/interest-directory.js';
import { categoryHash, categoryIcon, categoryTopics, workTags, starterCategories } from '@/utility/interest-directory.js';
import { instance } from '@/instance.js';
import { useReadingPosition } from '@/composables/use-reading-position.js';
import { Paginator } from '@/utility/paginator.js';

const sidebarSearch = inject('communitySidebarSearch', ref(false));
const communityHome = inject('communityHome', ref(false));
const XHot = defineAsyncComponent(() => import('./explore.hot.vue'));
provideDiscovery(() => 'explore');
const emit = defineEmits<{ busy: [loading: boolean] }>();
const props = defineProps<{ refresh?: number; initialSection?: string; interest?: string }>();
const router = useRouter();

function selectSection(key: string) {
	if (router.currentRoute.value.path === '/explore') router.replace('/explore', { hash: key === 'hot' ? undefined : key });
}

const section = computed(() => props.initialSection === 'week' ? 'hot' : props.initialSection);
const canBrowseGroups = computed(() => $i?.policies.chatAvailability === 'available');
const groups = ref<Record<Interest, string[]> | null>(null);
const directory = computed(() => instance.interestCategories ?? starterCategories());
const roots = computed(() => directory.value.filter(item => !item.parent));
const interest = computed(() => directory.value.find(item => categoryHash(item.id) === props.interest));
const root = computed(() => roots.value.find(item => item.id === (interest.value?.parent || interest.value?.id)));
const children = computed(() => root.value ? directory.value.filter(item => item.parent === root.value?.id) : []);
const expanded = ref(false);
const failedCovers = ref(new Set<string>());
const defaults = starterCategories();

function directoryIcon(item: Category) {
	const duplicate = roots.value.some(other => other !== item && other.icon === item.icon);
	if (duplicate && item.id === 'anime') return 'ti ti-sparkles';
	return categoryIcon((duplicate && defaults.find(row => row.id === item.id)?.icon) || item.icon);
}

const shortcuts = computed(() => {
	if (roots.value.length <= 7) return roots.value;
	const items = [...roots.value].sort((a, b) => Number(b.featured) - Number(a.featured)).slice(0, 6);
	if (root.value && !items.includes(root.value)) return [...items.slice(0, 5), root.value];
	return items;
});

function choose(item?: Category) {
	expanded.value = false;
	selectSection(item ? categoryHash(item.id) : 'categories');
}

const trends = ref<string[]>([]);
const loadingTrends = ref(true);
if (section.value === 'featured') misskeyApiGet('hashtags/trend', {}, AbortSignal.timeout?.(10000)).then(items => {
	trends.value = topicNames(items.map(item => item.tag));
}).catch(() => { /* The topic directory remains accessible from the header. */ }).finally(() => {
	loadingTrends.value = false;
});

const tags = computed<string[]>((previous) => {
	const categories = groups.value;
	if (!categories) return [];
	const next = categoryTopics(directory.value, interest.value, categories, trends.value);
	// Keep the initialized paginator when reactivating an unchanged discovery feed.
	return previous?.length === next.length && previous.every((tag, i) => tag === next[i]) ? previous : next;
});
const works = computed(() => interest.value ? directory.value.filter(row => row.id === interest.value?.id || row.parent === interest.value?.id).flatMap(row => row.works ?? []) : directory.value.flatMap(row => row.works?.slice(0, 1) ?? []).slice(0, 8));
const related = computed(() => {
	const hidden = new Set(works.value.flatMap(workTags));
	return tags.value.filter(tag => !hidden.has(tag));
});
const recent = computed(() => tags.value.length && !loadingTrends.value ? new Paginator('notes/search-by-tag', {
	limit: 15,
	params: { query: topicQuery(tags.value), discovery: true },
}) : null);

const polls = markRaw(new Paginator('notes/polls/recommendation', {
	limit: 10,
	offsetMode: true,
	params: { excludeChannels: true },
}));
const input = ref('');
const query = ref('');
const rooms = computed(() => new Paginator('chat/rooms/discover', {
	limit: 12,
	params: { query: query.value || undefined },
}));

useReadingPosition(useTemplateRef('rootEl'), () => interest.value?.id ?? (query.value && section.value === 'groups' ? undefined : section.value), () => {
	const list = section.value === 'groups' ? rooms.value
		: section.value === 'polls' ? polls
		: null;
	if (list?.canFetchOlder.value && !list.fetchingOlder.value && !list.fetchOlderFailed.value) return list.fetchOlder();
	return undefined;
});

function search() {
	query.value = input.value.trim();
}

watch(input, value => {
	if (!value) search();
});
</script>

<style lang="scss" module>
.filters {
	min-width: 0;
	box-shadow: var(--home-shadow);
}

.directory {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(74px, 1fr));
	gap: 6px;
	padding: 12px;
	@media (max-width: 600px) { grid-template-columns: repeat(4, minmax(0, 1fr)); }

	button {
		display: grid;
		justify-items: center;
		align-content: center;
		gap: 4px;
		padding: 6px;
		min-height: 60px;
		border-radius: 12px;
		font-size: .9rem;
		min-width: 0;
	}

	span { max-width: 100%; }
	i { color: var(--MI_THEME-accent); font-size: 21px; }
	img { width: 28px; height: 28px; border-radius: 8px; object-fit: cover; }
}

.children {
	display: flex;
	flex-wrap: wrap;
	padding-inline: 6px;
	border-top: 1px solid var(--MI_THEME-divider);

	button {
		max-width: 100%;
		min-height: 44px;
		min-width: 44px;
		padding-inline: 10px;
		border-radius: 10px;
		font-size: .94rem;
	}
}

.children, .directory {
	button:hover { background: var(--MI_THEME-buttonHoverBg); }
	button[aria-pressed=true] { background: var(--MI_THEME-accentedBg); color: var(--MI_THEME-accent); font-weight: 600; }
}

.works {
	padding: 14px;
	border-top: 1px solid var(--MI_THEME-divider);
	> div {
		display: flex;
		gap: 12px;
		overflow-x: auto;
		padding-block: 12px 2px;
	}
	a {
		flex: 0 0 clamp(76px, 21%, 118px);
		min-width: 0;
		font-size: .92em;
	}
	span { display: block; margin-top: 6px; }
}

.tags {
	display: flex;
	gap: 12px;
	padding-inline: 14px;
	border-top: 1px solid var(--MI_THEME-divider);
	a {
		flex: 0 1 auto;
		min-width: 0;
		line-height: 44px;
		color: var(--MI_THEME-link);
	}
}

.feed {
	--MI_SPACER-max: 0px;
	--MI_SPACER-min: 0px;
	--home-gap: var(--community-feed-gap, 16px);
	padding-block: var(--home-gap);
	gap: var(--home-gap);

	@media (max-width: 600px) {
		--MI_SPACER-max: 10px;
		--MI_SPACER-min: 10px;
		--home-gap: 12px;
		padding-block: var(--home-gap);
	}
}

.cards {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(min(290px, 100%), 1fr));
	gap: var(--MI-margin);
}

.search {
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto;
	gap: 10px;
	align-items: center;
}
</style>
