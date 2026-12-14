<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_spacer _gaps" style="--MI_SPACER-w: 740px;">
	<MkPagination :paginator="events">
		<template #empty>
			<MkResult type="empty" :text="labels.noEvents">
				<MkA class="_link" to="/announcements">{{ i18n.ts.announcements }}</MkA>
			</MkResult>
		</template>
		<template #default="{ items }">
			<div class="_gaps">
				<section v-for="event in items" :key="event.id" class="_panel _gaps_s" :class="$style.card">
					<small><i class="ti ti-calendar-event" aria-hidden="true"></i> {{ labels.eventsTitle }} · <MkTime :time="event.createdAt"/></small>
					<MkA :to="'/announcements/' + event.id"><strong>{{ event.title.slice(4).trim() || labels.eventsTitle }}</strong></MkA>
					<div :class="$style.text">{{ event.text }}</div>
					<footer>
						<MkA class="_link" :to="'/announcements/' + event.id">{{ labels.details }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
						<MkA v-if="eventTopic(event.text)" :class="$style.join" :to="topicPath(eventTopic(event.text)!)">{{ labels.join }}</MkA>
					</footer>
				</section>
			</div>
		</template>
	</MkPagination>
</div>
</template>

<script lang="ts" setup>
import { markRaw } from 'vue';
import MkPagination from '@/components/MkPagination.vue';
import { i18n } from '@/i18n.js';
import { topicPath } from '@/utility/community-topics.js';
import { eventTopic } from '@/utility/community-growth.js';
import { Paginator } from '@/utility/paginator.js';

const labels = i18n.ts._communityGrowth;
const events = markRaw(new Paginator('announcements', {
	limit: 10,
	params: { communityEvents: true, isActive: true },
}));
</script>

<style lang="scss" module>
.card {
	padding: 18px;
	overflow-wrap: anywhere;
	background: linear-gradient(145deg, var(--MI_THEME-accentedBg), transparent 60%), var(--MI_THEME-panel);

	small {
		color: var(--MI_THEME-accent);
		font-weight: bold;
	}

	strong {
		font-size: 1.2em;
	}

	footer {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		padding-top: 10px;
		gap: 12px;
		border-top: 1px solid var(--MI_THEME-divider);
	}
}

.text {
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 4;
	line-height: 1.7;
	overflow: hidden;
}

.join {
	padding: 10px 14px;
	border-radius: 22px;
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
}
</style>
