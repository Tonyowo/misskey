<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section v-if="items.length" class="_panel" :class="$style.panel">
	<header>
		<i class="ti ti-star" aria-hidden="true"></i>
		<strong>{{ i18n.ts._kuping.profileReviews }}</strong>
		<MkA v-if="userId === $i?.id" class="_link" :class="$style.manage" to="/works/library?filter=showcase">{{ i18n.ts.manage }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
	</header>
	<div :class="$style.list">
		<MkA v-for="item in items" :key="item.work.id" :to="'/works/' + item.work.id + '?review=' + item.reviewId">
			<XCover :work="item.work" :class="$style.cover"/>
			<div>
				<strong class="_nowrap">{{ item.work.title }}</strong>
				<small>{{ catalogueName(item.work.category, item.work.categoryName, item.work.parent) }}</small> <b v-if="item.score">★ {{ item.score.toFixed(1) }}</b>
				<p v-if="item.spoiler"><i class="ti ti-eye-off" aria-hidden="true"></i> {{ i18n.ts._kuping.spoiler }} · {{ i18n.ts._kuping.readReview }}</p>
				<p v-else>{{ item.review }}</p>
			</div>
		</MkA>
	</div>
</section>
</template>

<script setup lang="ts">
import { onActivated, onMounted, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import { catalogueName } from '@/utility/interest-directory.js';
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
.manage { margin-left: auto; padding-block: 6px; font-size: 14px; }
.panel {
	padding: 16px;
	min-width: 0;
	header { display: flex; align-items: center; gap: 8px; }
	i { color: var(--MI_THEME-accent); }
}
.list {
	display: flex;
	gap: 12px;
	overflow-x: auto;
	scroll-snap-type: x proximity;
	margin-top: 12px;
	> a {
		display: flex;
		flex: none;
		width: min(265px, 86%);
		&:only-child { width: 100%; }
		box-sizing: border-box;
		border-radius: 12px;
		background: var(--MI_THEME-bg);
		padding: 10px;
		gap: 10px;
		scroll-snap-align: start;
		> div { min-width: 0; }
	}
	strong { display: block; margin-bottom: 4px; }
	small { color: var(--home-muted, var(--MI_THEME-fg)); margin-right: 6px; }
	b { color: color-mix(in srgb, var(--MI_THEME-fg) 42%, var(--MI_THEME-warn)); }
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
