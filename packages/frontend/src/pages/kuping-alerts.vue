<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section v-if="failed || workId || unread.length" :class="workId ? $style.inline : ['_panel', $style.panel]">
	<MkError v-if="failed" @retry="load"/>
	<template v-else-if="workId">
		<button v-if="items[0]" class="_textButton" :aria-pressed="items[0].enabled" :disabled="busy" @click="toggle(items[0])">
			<i class="ti" :class="items[0].enabled ? 'ti-bell' : 'ti-bell-off'" aria-hidden="true"></i>
			{{ items[0].enabled ? kp.bellOn : kp.bellOff }}
		</button>
		<MkA to="/works/calendar" class="_link">{{ kp.calendarTitle }}</MkA>
	</template>
	<template v-else>
		<MkA to="/works/calendar?tab=alerts" class="_link">
			<i class="ti ti-calendar-event" aria-hidden="true"></i> {{ kp.calendarAlerts }} · {{ unread.length }}
			<i class="ti ti-chevron-right" aria-hidden="true"></i>
		</MkA>
		<div v-for="item in unread.slice(0, 3)" :key="item.id">
			<MkA :to="'/works/' + item.id" @click="read(item)">{{ item.title }} · {{ unreadLabels(item) }}</MkA>
			<button class="_textButton" :disabled="busy" @click="read(item)">{{ i18n.ts._watchlist.read }}</button>
		</div>
	</template>
</section>
</template>

<script setup lang="ts">
import { watch } from 'vue';
import { useWorkCalendar } from '@/composables/use-work-calendar.js';
import { unreadLabels } from './kuping-calendar-label.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{ workId?: string }>();
const emit = defineEmits<{ count: [number] }>();
const kp = i18n.ts._kuping;
const { items, failed, busy, unread, load, read, toggle, markAllRead } = useWorkCalendar(props.workId);
watch(unread, value => emit('count', value.length));
defineExpose({ markAllRead });
</script>

<style module lang="scss">
.inline { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; font-size: 14px; }
.panel {
	padding: 12px 16px;
	> div { display: flex; align-items: center; gap: 8px; justify-content: space-between; overflow-wrap: anywhere; }
	> a { font-weight: 600; }
	button { flex: none; }
}
.inline > *, .panel a, .panel button { display: inline-block; padding-block: 10px; }
</style>
