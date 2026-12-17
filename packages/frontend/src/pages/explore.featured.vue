<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="_spacer _gaps" :class="{ [$style.feed]: communityHome && ['featured', 'hot', 'polls'].includes(section ?? '') }" :style="{ '--MI_SPACER-w': communityHome ? 'var(--home-width)' : '740px' }">
	<template v-if="section === 'featured'">
		<XSeason showEvent :trends="trends" @topics="groups = $event"/>
		<div :class="$style.links">
			<MkA to="/works"><i class="ti ti-star" aria-hidden="true"></i>{{ i18n.ts._kuping.name }}</MkA>
			<MkA to="/explore#hot"><i class="ti ti-flame" aria-hidden="true"></i>{{ i18n.ts._communitySearch.popular }}</MkA>
			<MkA v-if="$i" to="/explore#polls"><i class="ti ti-chart-bar" aria-hidden="true"></i>{{ i18n.ts.poll }}</MkA>
			<MkA v-if="$i" to="/explore#subscriptions"><i class="ti ti-bookmark" aria-hidden="true"></i>{{ i18n.ts._communityLayout.mySubscriptions }}</MkA>
		</div>
		<h2 :class="$style.heading">{{ i18n.ts._communityLayout.discussions }}</h2>
		<div class="_panel" :class="$style.filters">
			<div :class="[feed.tabs, $style.tabs]" role="group" :aria-label="i18n.ts._communityLayout.discussions">
				<button type="button" class="_button" :aria-pressed="!interest" @click="choose()">{{ i18n.ts.all }}</button>
				<button v-for="item in shortcuts" :key="item.id" type="button" class="_button _nowrap" :aria-pressed="root?.id === item.id" :title="item.name" @click="choose(item)">
					{{ item.name }}
				</button>
				<button v-if="roots.length > shortcuts.length" class="_button" type="button" :aria-expanded="expanded" :aria-label="i18n.ts._interestDirectory.all" @click="expanded = !expanded">
					{{ i18n.ts.more }} <i :class="expanded ? 'ti ti-chevron-up' : 'ti ti-chevron-down'" aria-hidden="true"></i>
				</button>
			</div>
			<div v-if="expanded" :class="$style.directory" role="group" :aria-label="i18n.ts._interestDirectory.all">
				<button v-for="item in roots" :key="item.id" class="_button" type="button" :aria-pressed="root?.id === item.id" :title="item.name" @click="choose(item)">
					<img v-if="item.cover && !failedCovers.has(item.cover)" :src="item.cover" alt="" referrerpolicy="no-referrer" loading="lazy" @error="failedCovers.add(item.cover)"/>
					<i v-else :class="categoryIcon(item.icon)" aria-hidden="true"></i>
					<span class="_nowrap">{{ item.name }}</span>
				</button>
			</div>
			<div v-if="root && children.length" :class="$style.children" role="group" :aria-label="root.name">
				<button type="button" class="_button" :aria-pressed="root.id === interest?.id" @click="choose(root)">{{ i18n.ts.all }}</button>
				<button v-for="item in children" :key="item.id" type="button" class="_button _nowrap" :aria-pressed="item.id === interest?.id" :title="item.name" @click="choose(item)">
					{{ item.name }}
				</button>
			</div>
			<div v-if="works.length" :class="$style.works">
				<strong>{{ i18n.ts._communityWorks.works }}</strong>
				<MkA v-for="work in works" :key="work.tag" :to="topicPath(work.tag)" class="_nowrap"><i class="ti ti-books" aria-hidden="true"></i> {{ work.tag }}</MkA>
			</div>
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
	<XHot v-else-if="section === 'hot'" :homeCard="communityHome" :week="initialSection === 'week'" @change="selectSection($event ? 'week' : 'hot')"/>
	<MkNotesTimeline v-else-if="section === 'polls'" key="polls" :homeCard="communityHome" :paginator="polls" :withControl="false"/>
	<template v-else-if="section === 'channels'">
		<MkA :class="$style.heading" to="/channels">
			<strong>{{ i18n.ts._community.allChannels }}</strong>
			<i class="ti ti-chevron-right" aria-hidden="true"></i>
		</MkA>
		<MkPagination v-slot="{ items }" :paginator="channels">
			<div class="_panel" :class="$style.channelList">
				<MkChannelPreview v-for="channel in items" :key="channel.id" compact :data-scroll-anchor="channel.id" :channel="channel"/>
			</div>
		</MkPagination>
	</template>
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
import feed from './community-feed.module.scss';
import { provideDiscovery } from '@/composables/use-discovery-exposure.js';
import XSeason from './explore.season.vue';
import XRoom from './chat/XRoom.vue';
import MkButton from '@/components/MkButton.vue';
import MkChannelPreview from '@/components/MkChannelPreview.vue';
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

const communityHome = inject('communityHome', ref(false));
const XHot = defineAsyncComponent(() => import('./explore.hot.vue'));
provideDiscovery(() => 'explore');
const props = defineProps<{ initialSection?: string; interest?: string }>();
const router = useRouter();

function selectSection(key: string) {
	if (router.currentRoute.value.path === '/explore') router.replace('/explore', { hash: key === 'featured' ? undefined : key });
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
const shortcuts = computed(() => {
	const items = roots.value.filter(item => item.featured).slice(0, 4);
	if (root.value && !items.includes(root.value)) return [...items.slice(0, 3), root.value];
	return items;
});

function choose(item?: Category) {
	expanded.value = false;
	selectSection(item ? categoryHash(item.id) : 'featured');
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
const works = computed(() => interest.value ? directory.value.filter(row => row.id === interest.value?.id || row.parent === interest.value?.id).flatMap(row => row.works ?? []) : []);
const related = computed(() => {
	const hidden = new Set(works.value.flatMap(workTags));
	return tags.value.filter(tag => !hidden.has(tag));
});
const recent = computed(() => tags.value.length && !loadingTrends.value ? new Paginator('notes/search-by-tag', {
	limit: 6,
	noPaging: true,
	params: { query: topicQuery(tags.value), publicOnly: true, reply: false, renote: false },
}) : null);

const polls = markRaw(new Paginator('notes/polls/recommendation', {
	limit: 10,
	offsetMode: true,
	params: { excludeChannels: true },
}));
const channels = markRaw(new Paginator('channels/featured', { noPaging: true }));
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

.filters .tabs {
	min-height: 46px;

	button {
		max-width: 25%;
		padding-inline: clamp(6px, 1.8vw, 16px);
		font-size: .94rem;
	}
}

.directory {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(74px, 1fr));
	gap: 6px;
	padding: 12px;
	border-top: 1px solid var(--MI_THEME-divider);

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
	display: flex;
	align-items: center;
	gap: 14px;
	overflow-x: auto;
	padding-inline: 14px;
	border-top: 1px solid var(--MI_THEME-divider);
	> * { flex: none; }
	a {
		max-width: 80%;
		line-height: 44px;
		color: var(--MI_THEME-link);
	}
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

.channelList {
	padding: 0 16px;
	> :last-child { border-bottom: 0; }
}

.feed {
	--MI_SPACER-max: 0px;
	--MI_SPACER-min: 0px;
	--home-gap: 16px;
	padding-block: 30px;
	gap: var(--home-gap);

	.heading {
		margin: 0 5px -10px;
		min-height: 36px;
	}

	@media (max-width: 600px) {
		--MI_SPACER-max: 10px;
		--MI_SPACER-min: 10px;
		--home-gap: 12px;
		padding-block: 26px;

		.heading {
			font-size: 1.07rem;
			margin-bottom: -10px;
		}
	}
}

.links {
	display: flex;
	border-radius: var(--MI-radius);
	box-shadow: var(--home-shadow);
	background: var(--MI_THEME-panel);
	overflow: hidden;

	a {
		flex: 1;
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		min-height: 60px;
		font-size: .93rem;

		&:hover { background: var(--MI_THEME-accentedBg); }
		i { font-size: 18px; color: var(--MI_THEME-accent); }

		& + a::before {
			content: '';
			position: absolute;
			left: 0;
			height: 20px;
			border-left: 1px solid var(--MI_THEME-divider);
		}

		@media (max-width: 600px) {
			min-height: 53px;
		}
	}
}

.heading {
	margin: 0;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	min-height: 44px;
	font-size: 1.14rem;

	span {
		font-size: .88em;
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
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
