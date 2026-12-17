<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="[frame.body, ui.body]">
	<MkPagination :paginator="events">
		<template #empty>
			<MkResult type="empty" :text="labels.noEvents">
				<MkA class="_link" to="/announcements">{{ i18n.ts.announcements }}</MkA>
			</MkResult>
		</template>
		<template #default>
			<div v-if="first">
				<MkA :class="ui.hero" :to="'/announcements/' + first.id">
					<img v-if="first.imageUrl && !prefer.s.dataSaver.media" :class="ui.cover" :src="first.imageUrl" alt="" referrerpolicy="no-referrer"/>
					<div :class="ui.info">
						<small>{{ i18n.ts._communityLayout.eventLabel }} · <MkTime :time="first.createdAt"/></small>
						<h2>{{ first.title.slice(4).trim() || labels.eventsTitle }}</h2>
						<div :class="ui.summary">{{ first.text.trim().split('\n', 1)[0] }}</div>
						<span :class="ui.action">{{ discovery.viewEvent }}</span>
					</div>
				</MkA>
				<h2 v-if="activities.length > 1" :class="[frame.heading, ui.heading]">{{ discovery.moreEvents }}</h2>
				<XRow v-for="item in activities.slice(1)" :key="item.id" :to="'/announcements/' + item.id" :title="item.title.slice(4).trim() || labels.eventsTitle" :image="item.imageUrl" icon="ti ti-calendar-event">
					{{ item.text.trim().split('\n', 1)[0] }}
				</XRow>
			</div>
			<MkResult v-else type="empty" :text="labels.noEvents">
				<MkA class="_link" to="/explore#topics">{{ i18n.ts._community.findTopics }}</MkA>
			</MkResult>
		</template>
	</MkPagination>
</div>
</template>

<script lang="ts" setup>
import { computed, markRaw } from 'vue';
import XRow from './discovery-row.vue';
import ui from './discovery.module.scss';
import frame from './library/library.module.scss';
import MkPagination from '@/components/MkPagination.vue';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { isCommunityEvent } from '@/utility/community-growth.js';
import { Paginator } from '@/utility/paginator.js';

const discovery = i18n.ts._communityDiscovery;
const labels = i18n.ts._communityGrowth;
const events = markRaw(new Paginator('announcements', {
	limit: 10,
	params: { communityEvents: true, isActive: true },
}));
const activities = computed(() => events.items.value.filter(isCommunityEvent));
const first = computed(() => activities.value[0]);
</script>
