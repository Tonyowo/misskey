<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<div :class="feed.bar">
			<button class="_button" :aria-label="i18n.ts.goBack" @click="back"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
			<strong>{{ kp.peersTitle }}</strong>
			<button class="_button" :aria-label="i18n.ts.reload" :disabled="loading" @click="load"><i class="ti ti-refresh" aria-hidden="true"></i></button>
		</div>
	</template>
	<div ref="rootEl" :class="feed.feed">
		<section class="_panel" :class="$style.banner">
			<strong><i class="ti ti-user-heart" aria-hidden="true"></i> {{ kp.peersLead }}</strong>
			<p>{{ kp.peerRule }}</p>
		</section>
		<MkLoading v-if="loading && !peers.length"/>
		<MkError v-else-if="failed" @retry="load"/>
		<section v-else-if="!peers.length" class="_panel" :class="$style.empty">
			<strong>{{ kp.peerEmpty }}</strong>
			<p>{{ kp.peerNext }}</p>
			<div class="_buttons">
				<MkA class="_link" to="/works/library">{{ kp.library }}</MkA>
				<MkA class="_link" to="/works/ranking">{{ kp.ranking }}</MkA>
			</div>
		</section>
		<article v-for="peer in peers" v-else :key="peer.user.id" :data-scroll-anchor="peer.user.id" class="_panel" :class="$style.card">
			<header>
				<MkAvatar :user="peer.user" :class="$style.avatar"/>
				<div>
					<MkA :to="userPage(peer.user)" class="_nowrap"><MkUserName :user="peer.user"/></MkA>
					<small>{{ i18n.tsx._kuping.peerCount({ n: peer.count }) }}</small>
				</div>
				<MkFollowButton :user="peer.user" suggested full/>
			</header>
			<div :class="$style.common">
				<MkA v-for="work in peer.common" :key="work.id" class="_nowrap" :to="'/works/' + work.id + '?review=' + work.reviewId">{{ work.title }}</MkA>
			</div>
			<template v-if="peer.picks.length">
				<h3>{{ kp.peerPicks }}</h3>
				<div :class="$style.picks">
					<MkA v-for="work in peer.picks" :key="work.id" :to="'/works/' + work.id + '?review=' + work.reviewId">
						<XCover :work="work" :class="$style.cover"/>
						<div>
							<strong>{{ work.title }}</strong>
							<b>★ {{ work.score.toFixed(1) }}</b>
							<small class="_link">{{ kp.readReview }} <i class="ti ti-chevron-right" aria-hidden="true"></i></small>
						</div>
					</MkA>
				</div>
			</template>
		</article>
	</div>
</PageWithHeader>
</template>

<script setup lang="ts">
import { onActivated, onDeactivated, onMounted, onUnmounted, ref, shallowRef, useTemplateRef } from 'vue';
import type { entities } from 'misskey-js';
import { useGlobalEvent } from '@/events.js';
import { useReadingPosition } from '@/composables/use-reading-position.js';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';
import { mainRouter, useRouter } from '@/router.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { userPage } from '@@/js/user.js';
import MkFollowButton from '@/components/MkFollowButton.vue';
import XCover from './kuping-cover.vue';
import feed from './community-feed.module.scss';

const kp = i18n.ts._kuping;
const router = useRouter();
const peers = shallowRef<entities.WorksPeersResponse>([]);
const loading = ref(false);
const failed = ref(false);
let active = true;
let request: AbortController | undefined;

useReadingPosition(useTemplateRef('rootEl'), () => 'works/peers');

function back() {
	if (router === mainRouter && window.history.state?.fromApp) window.history.back();
	else router.replace('/works');
}

async function load() {
	if (!active) return;
	request?.abort();
	const controller = new AbortController();
	request = controller;
	loading.value = true;
	failed.value = false;
	try {
		const rows = await misskeyApi('works/peers', {}, undefined, controller.signal);
		if (!controller.signal.aborted) peers.value = rows;
	} catch {
		if (!controller.signal.aborted) {
			peers.value = [];
			failed.value = true;
		}
	} finally {
		if (!controller.signal.aborted) loading.value = false;
	}
}

function stop() {
	active = false;
	request?.abort();
	peers.value = [];
}

function resume() {
	if (!window.document.hidden) void load();
}

useGlobalEvent('authorExcluded', id => {
	if (loading.value) void load();
	else peers.value = peers.value.filter(item => item.user.id !== id);
});
onMounted(load);
onDeactivated(stop);
onActivated(() => {
	if (active) return;
	active = true;
	void load();
});
window.document.addEventListener('visibilitychange', resume);
onUnmounted(() => {
	stop();
	window.document.removeEventListener('visibilitychange', resume);
});
definePage(() => ({ title: kp.peersTitle, icon: 'ti ti-user-heart' }));
</script>

<style lang="scss" module>
.banner, .empty, .card {
	padding: clamp(16px, 3vw, 24px);
	p { font-size: 14px; line-height: 1.65; margin: 8px 0 0; }
}
.banner {
	background: linear-gradient(115deg, var(--MI_THEME-accentedBg), transparent), var(--MI_THEME-panel);
	i { color: var(--MI_THEME-accent); }
}
.empty > div { margin-top: 18px; gap: 20px; }
.card {
	container-type: inline-size;
	header {
		display: flex;
		gap: 12px;
		align-items: center;
		> div { min-width: 0; flex: 1; }
		a { display: block; font-weight: 600; }
		small { display: block; margin-top: 4px; }
	}
	h3 { font-size: 14px; margin: 18px 0 10px; }
}
.avatar { width: 46px; height: 46px; flex: none; }
.common {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	margin-top: 14px;
	a {
		padding: 8px 12px;
		border-radius: 20px;
		font-size: 14px;
		background: var(--MI_THEME-accentedBg);
	}
}
.picks {
	display: grid;
	gap: 10px;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	@container (max-width: 480px) { grid-template-columns: minmax(0, 1fr); }
	> a {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 10px;
		border: 1px solid var(--MI_THEME-divider);
		border-radius: 12px;
	}
	strong { font-size: 15px; overflow-wrap: anywhere; }
	b { display: block; font-size: 14px; margin: 4px 0; color: color-mix(in srgb, var(--MI_THEME-fg) 42%, #f59e0b); }
}
.cover { width: 62px; flex: none; }
</style>
