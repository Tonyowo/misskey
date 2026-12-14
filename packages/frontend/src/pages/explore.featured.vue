<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_spacer _gaps" style="--MI_SPACER-w: 740px;">
	<div :class="$style.switcher" class="_panel" role="group" :aria-label="i18n.ts._community.discover">
		<button v-for="item in sections" :key="item.key" type="button" class="_button" :aria-pressed="section === item.key" @click="section = item.key">
			<i :class="item.icon" aria-hidden="true"></i>
			{{ item.label }}
		</button>
	</div>
	<template v-if="section === 'notes'">
		<XSeason showEvent/>
		<section v-if="trends.length" class="_panel" :class="$style.topics">
			<MkA to="/explore#topics" :class="$style.heading">
				<strong>{{ i18n.ts._community.recentTopics }}</strong>
				<span>{{ i18n.ts.more }} <i class="ti ti-chevron-right" aria-hidden="true"></i></span>
			</MkA>
			<div :class="$style.tags">
				<MkA v-for="tag in trends" :key="tag" :to="topicPath(tag)" class="_nowrap">#{{ tag }}</MkA>
			</div>
		</section>
		<MkNotesTimeline key="notes" :paginator="notes" :withControl="false">
			<template #empty>
				<div v-if="recent" class="_gaps_s">
					<strong>{{ i18n.ts._community.recentPublicPosts }}</strong>
					<MkNotesTimeline :paginator="recent" :withControl="false" :pullToRefresh="false"/>
				</div>
				<MkLoading v-else-if="loadingTrends"/>
				<MkResult v-else type="empty" :text="i18n.ts.noNotes"/>
			</template>
		</MkNotesTimeline>
	</template>
	<XHot v-else-if="section === 'hot'"/>
	<MkNotesTimeline v-else-if="section === 'polls'" key="polls" :paginator="polls" :withControl="false"/>
	<template v-else-if="section === 'channels'">
		<MkA :class="$style.heading" to="/channels">
			<strong>{{ i18n.ts._community.allChannels }}</strong>
			<i class="ti ti-chevron-right" aria-hidden="true"></i>
		</MkA>
		<MkPagination v-slot="{ items }" :paginator="channels">
			<div :class="$style.cards">
				<MkChannelPreview v-for="channel in items" :key="channel.id" :channel="channel"/>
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
					<XRoom v-for="room in items" :key="room.id" :room="room"/>
				</div>
			</template>
		</MkPagination>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, defineAsyncComponent, markRaw, ref, watch } from 'vue';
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
import { Paginator } from '@/utility/paginator.js';

const XHot = defineAsyncComponent(() => import('./explore.hot.vue'));
const section = ref('notes');
const canBrowseGroups = computed(() => !!$i && $i.policies.chatAvailability === 'available');
const sections = computed(() => [
	{ key: 'notes', label: i18n.ts.notes, icon: 'ti ti-news' },
	{ key: 'hot', label: i18n.ts._communitySearch.popular, icon: 'ti ti-chart-line' },
	...($i ? [{ key: 'polls', label: i18n.ts.poll, icon: 'ti ti-chart-arrows' }] : []),
	{ key: 'channels', label: i18n.ts.channel, icon: 'ti ti-device-tv' },
	...(canBrowseGroups.value ? [{ key: 'groups', label: i18n.ts._community.publicRooms, icon: 'ti ti-users-group' }] : []),
]);
watch(canBrowseGroups, available => {
	if (!available && section.value === 'groups') section.value = 'notes';
});

const trends = ref<string[]>([]);
const loadingTrends = ref(true);
misskeyApiGet('hashtags/trend').then(items => {
	trends.value = topicNames(items.map(item => item.tag)).slice(0, 6);
}).catch(() => { /* The topic directory remains accessible from the header. */ }).finally(() => {
	loadingTrends.value = false;
});

const recent = computed(() => trends.value.length ? new Paginator('notes/search-by-tag', {
	limit: 10,
	params: { query: topicQuery(trends.value), publicOnly: true, reply: false, renote: false },
}) : null);

const notes = markRaw(new Paginator('notes/featured', { limit: 10 }));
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

function search() {
	query.value = input.value.trim();
}

watch(input, value => {
	if (!value) search();
});
</script>

<style lang="scss" module>
.switcher {
	display: flex;
	gap: 4px;
	padding: 6px;

	button {
		flex: 1 1 0;
		display: grid;
		place-items: center;
		align-content: center;
		gap: 6px;
		border-radius: 12px;
		padding: 10px 2px;
		font-size: .92em;
		overflow-wrap: anywhere;

		i {
			font-size: 1.55em;
		}

		&:hover {
			background: var(--MI_THEME-panelHighlight);
		}

		&[aria-pressed=true] {
			background: var(--MI_THEME-accentedBg);
			color: var(--MI_THEME-accent);
			font-weight: bold;
		}
	}
}

.topics {
	padding: 16px;
}

.heading {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;

	span {
		font-size: .88em;
		opacity: .75;
	}
}

.tags {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	margin-top: 12px;

	a {
		border-radius: 24px;
		padding: 8px 13px;
		background: var(--MI_THEME-buttonBg);
		font-size: .93em;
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
