<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section v-if="people.length" class="_panel" :class="$style.card">
	<div :class="$style.row">
		<h2><i class="ti ti-user" aria-hidden="true"></i> {{ current ? kp.sameCast : kp.castTitle }}</h2>
		<button v-if="people.length > 4" class="_textButton" :aria-expanded="expanded" @click="expanded = !expanded">
			{{ expanded ? i18n.ts.showLess : kp.castMore }} <i class="ti" :class="expanded ? 'ti-chevron-up' : 'ti-chevron-down'" aria-hidden="true"></i>
		</button>
	</div>
	<div :class="[$style.list, expanded && $style.grid]">
		<MkA v-for="role in people" :key="role.id" :to="'/works/' + work.id + '/characters/' + role.id" :title="role.name">
			<XFace :role="role"/>
			<span>{{ role.name }}</span>
			<small v-if="current && role.actors.some(a => current?.actors.some(b => b.id === a.id))">{{ kp.voiceSame }}</small>
			<small v-else-if="!current && role.actors.length">{{ role.actors[0].name }}</small>
		</MkA>
	</div>
</section>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import type { entities } from 'misskey-js';
import { i18n } from '@/i18n.js';
import XFace from './kuping-face.vue';

const props = defineProps<{ work: entities.WorksShowResponse; current?: entities.WorksShowResponse['cast'][number] }>();
const kp = i18n.ts._kuping;
const expanded = ref(false);
const people = computed(() => props.work.cast.filter(r => r.id !== props.current?.id));
</script>

<style lang="scss" module>
.card {
	padding: clamp(14px, 3vw, 20px);
	box-shadow: var(--home-shadow);
}
.row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;

	h2 { margin: 0; font-size: 1.07rem; }
	i { color: var(--MI_THEME-accent); }
	button { min-height: 40px; margin-block: -6px; font-size: .92rem; }
}
.list {
	display: flex;
	gap: 10px;
	margin-top: 12px;
	overflow-x: auto;
	scroll-snap-type: x proximity;
	scrollbar-width: thin;
	padding: 3px;

	a {
		flex: 0 0 max(64px, calc((100% - 60px) / 7));
		scroll-snap-align: start;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 5px;
		align-items: center;
		font-size: .92rem;

		&:focus-visible { outline: 2px solid var(--MI_THEME-accent); border-radius: 8px; }
		&:hover, &:focus-visible { color: var(--MI_THEME-accent); }
		> span, small { max-width: 100%; white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
		small { color: var(--MI_THEME-fgTransparentWeak); font-size: .84rem; }
	}
}
.grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(72px, 1fr));
	row-gap: 16px;
	a > span:nth-child(2), a small { white-space: normal; overflow-wrap: anywhere; text-align: center; }
}
@media (max-width: 600px) {
	.list a { flex-basis: 60px; }
}
</style>
