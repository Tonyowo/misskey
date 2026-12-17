<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section v-if="items.length || userId === $i?.id" class="_panel" :class="$style.panel">
	<strong>{{ i18n.ts._kuping.profileReviews }}</strong>
	<MkA v-if="userId === $i?.id" class="_link" :class="$style.manage" to="/works/library">{{ i18n.ts._kuping.library }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
	<small v-if="!items.length">{{ i18n.ts._kuping.journalProfileHint }}</small>
	<div v-else :class="$style.list">
		<MkA v-for="item in items" :key="item.work.id" :to="'/works/' + item.work.id + '?review=' + item.reviewId">
			<XCover :work="item.work" :class="$style.cover"/>
			<div>
				<strong class="_nowrap">{{ item.work.title }}</strong>
				<b v-if="item.score">★ {{ item.score.toFixed(1) }}</b>
				<p>{{ item.spoiler ? i18n.ts._kuping.spoiler : item.review }}</p>
			</div>
		</MkA>
	</div>
</section>
</template>

<script setup lang="ts">
import { onActivated, onMounted, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import XCover from '../kuping-cover.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{ userId: string }>();
const items = shallowRef<entities.WorksShowcaseResponse>([]);
let loading = false;

async function load() {
	if (loading) return;
	loading = true;
	try {
		items.value = await misskeyApi('works/showcase', { userId: props.userId });
	} catch {
		items.value = [];
	} finally {
		loading = false;
	}
}

onMounted(load);
onActivated(load);
</script>

<style module lang="scss">
.manage { margin-left: 12px; font-size: 14px; }
.panel small { display: block; margin-top: 12px; }
.panel { padding: 16px; min-width: 0; }
.list {
	display: flex;
	gap: 12px;
	overflow-x: auto;
	scroll-snap-type: x proximity;
	margin-top: 12px;
	> a {
		display: flex;
		flex: none;
		width: min(245px, 92%);
		gap: 10px;
		scroll-snap-align: start;
		> div { min-width: 0; }
	}
	strong { display: block; }
	b { color: color-mix(in srgb, var(--MI_THEME-fg) 42%, #f59e0b); }
	p {
		display: -webkit-box;
		margin: 5px 0;
		font-size: 14px;
		line-height: 1.5;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		overflow-wrap: anywhere;
	}
}
.cover { width: 65px; flex: none; }
</style>
