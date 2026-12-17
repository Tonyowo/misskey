<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<XHomeSidebar v-if="community && home" :searching="searching" :discovering="discovering" :roomsEnabled="!hideRooms && $i?.policies.chatAvailability === 'available'"/>
<div v-else-if="community" class="_gaps">
	<XSearch/>
	<XTrends v-if="!discovering"/>
	<section v-if="authors.length" class="_panel" :class="$style.authors">
		<MkA to="/explore#users"><strong>{{ i18n.ts._communityGrowth.people }}</strong><i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		<MkA v-for="author in authors" :key="author.id" :to="userPage(author)">
			<MkAvatar :user="author" :class="$style.avatar" :link="false"/>
			<span class="_nowrap"><MkUserName :user="author"/></span>
		</MkA>
	</section>
	<MkA class="_textButton" :class="$style.edit" to="/settings/navbar"><i class="ti ti-settings" aria-hidden="true"></i> {{ i18n.ts.navbar }}</MkA>
</div>
<div v-else>
	<XWidgets
		:edit="editMode"
		:widgets="widgets"
		@addWidget="addWidget"
		@removeWidget="removeWidget"
		@updateWidget="updateWidget"
		@updateWidgets="updateWidgets"
		@exit="editMode = false"
	/>

	<button v-if="editMode" class="_textButton" style="font-size: 0.9em;" @click="editMode = false"><i class="ti ti-check"></i> {{ i18n.ts.editWidgetsExit }}</button>
	<button v-else class="_textButton" data-testid="widget-edit" :class="$style.edit" style="font-size: 0.9em; margin-top: 16px;" @click="editMode = true"><i class="ti ti-pencil"></i> {{ i18n.ts.editWidgets }}</button>
</div>
</template>

<script lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
const editMode = ref(false);
</script>

<script lang="ts" setup>
import { userPage } from '@@/js/user.js';
import type { entities } from 'misskey-js';
import { misskeyApi } from '@/utility/misskey-api.js';
import type { DefaultStoredWidget, Widget } from '@/components/MkWidgets.vue';
import XHomeSidebar from './home-sidebar.vue';
import XSearch from '@/widgets/WidgetCommunitySearch.vue';
import XTrends from '@/widgets/WidgetTrends.vue';
import XWidgets from '@/components/MkWidgets.vue';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import { prefer } from '@/preferences.js';

const props = withDefaults(defineProps<{
	// null = 全てのウィジェットを表示
	// left = place: leftだけを表示
	// right = rightとnullを表示
	community?: boolean;
	home?: boolean;
	discovering?: boolean;
	searching?: boolean;
	hideRooms?: boolean;
	place?: 'left' | null | 'right';
}>(), {
	place: null,
});

const authors = shallowRef<entities.UserDetailed[]>([]);
watch(() => props.community && !props.home, async (enabled, _, onCleanup) => {
	if (!enabled) return;
	let stale = false;
	onCleanup(() => { stale = true; });
	try {
		const users = await misskeyApi('users/recommendation', { limit: 3 });
		if (!stale) authors.value = users;
	} catch {
		if (!stale) authors.value = [];
	}
}, { immediate: true });

const widgets = computed(() => {
	if (props.place === null) return prefer.r.widgets.value;
	if (props.place === 'left') return prefer.r.widgets.value.filter(w => w.place === 'left');
	return prefer.r.widgets.value.filter(w => w.place !== 'left');
});

function addWidget(widget: Widget) {
	prefer.commit('widgets', [{
		...widget,
		place: props.place,
	}, ...prefer.s.widgets]);
}

function removeWidget(widget: Widget) {
	prefer.commit('widgets', prefer.s.widgets.filter(w => w.id !== widget.id));
}

function updateWidget(widget: { id: Widget['id']; data: Widget['data']; }) {
	prefer.commit('widgets', prefer.s.widgets.map(w => w.id === widget.id ? {
		...w,
		data: widget.data,
		place: props.place,
	} : w));
}

function updateWidgets(thisWidgets: Widget[]) {
	if (props.place === null) {
		prefer.commit('widgets', thisWidgets as DefaultStoredWidget[]);
		return;
	}

	if (props.place === 'left') {
		prefer.commit('widgets', [
			...thisWidgets.map(w => ({ ...w, place: 'left' })),
			...prefer.s.widgets.filter(w => w.place !== 'left' && !thisWidgets.some(t => w.id === t.id)),
		]);
		return;
	}

	prefer.commit('widgets', [
		...prefer.s.widgets.filter(w => w.place === 'left' && !thisWidgets.some(t => w.id === t.id)),
		...thisWidgets.map(w => ({ ...w, place: 'right' })),
	]);
}
</script>

<style lang="scss" module>
.authors {
	padding: 8px 16px;

	a {
		display: flex;
		align-items: center;
		min-height: 48px;
		gap: 10px;
	}

	strong {
		flex: 1;
	}
}

.avatar {
	width: 34px;
	height: 34px;
	flex-shrink: 0;
}

.edit {
	width: 100%;
}
</style>
