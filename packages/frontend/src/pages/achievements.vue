<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<MkProfileHeader :title="h.title" fallback="/my">
			<MkA :to="userPage($i)" :aria-label="i18n.ts._community.myPage"><i class="ti ti-user" aria-hidden="true"></i></MkA>
		</MkProfileHeader>
	</template>
	<div :class="feed.feed">
		<MkError v-if="failed" @retry="load"/>
		<MkLoading v-else-if="!account"/>
		<template v-else>
			<section class="_panel" :class="[$style.panel, $style.hero]">
				<div :class="$style.identity">
					<MkAvatar :user="account" :class="$style.avatar"/>
					<div class="_nowrap"><strong><MkUserName :user="account"/></strong><small>@{{ account.username }}</small></div>
				</div>
				<div :class="$style.stats">
					<button class="_button" @click="tab = 'display'"><b>{{ worn.length }}/3</b>{{ h.wearing }}</button>
					<button class="_button" @click="tab = 'achievements'"><b>{{ account.achievements.length }}</b>{{ i18n.ts.achievements }}</button>
				</div>
			</section>
			<div :class="feed.tabs" role="group" :aria-label="h.title">
				<button v-for="key in tabs" :key="key" class="_button" :aria-pressed="tab === key" @click="tab = key">{{ labels[key] }}</button>
			</div>
			<section v-if="tab !== 'achievements'" class="_panel" :class="$style.panel">
				<header>
					<h2>{{ h.wearing }} · {{ worn.length }}/3</h2>
					<button v-if="tab === 'summary'" class="_textButton" @click="tab = 'display'">{{ h.manage }} <i class="ti ti-chevron-right" aria-hidden="true"></i></button>
					<MkA v-else :to="userPage($i)" class="_link">{{ i18n.ts._community.myPage }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
				</header>
				<div v-if="worn.length" :class="$style.shelf">
					<div v-for="(item, index) in worn" :key="item.name">
						<img :src="ACHIEVEMENT_BADGES[item.name].img" alt=""/>
						<strong>{{ titles[`_${item.name}`].title }}</strong>
						<div v-if="tab === 'display'" :class="$style.moves">
							<button class="_button" :disabled="saving || index === 0" :aria-label="h.left + ' ' + titles[`_${item.name}`].title" @click="save(moveAchievement(ids, index, -1))"><i class="ti ti-chevron-left" aria-hidden="true"></i></button>
							<button class="_button" :disabled="saving || index === worn.length - 1" :aria-label="h.right + ' ' + titles[`_${item.name}`].title" @click="save(moveAchievement(ids, index, 1))"><i class="ti ti-chevron-right" aria-hidden="true"></i></button>
						</div>
					</div>
				</div>
				<p v-else>{{ earned.length ? h.none : h.empty }}</p>
				<small v-if="tab === 'display'">{{ h.help }}</small>
			</section>
			<section v-if="tab === 'display' && earned.length" class="_panel" :class="$style.panel">
				<h2>{{ i18n.ts.achievements }} · {{ earned.length }}</h2>
				<small v-if="ids.length >= 3">{{ h.full }}</small>
				<div v-for="item in earned" :key="item.name" :class="$style.row">
					<img :src="ACHIEVEMENT_BADGES[item.name].img" alt="" loading="lazy"/>
					<div :class="$style.copy">
						<strong>{{ titles[`_${item.name}`].title }}</strong>
						<small>{{ titles[`_${item.name}`].description }}</small>
					</div>
					<button v-if="hidden.includes(item.name)" class="_textButton" @click="tab = 'achievements'">{{ h.private }}</button>
					<button v-else class="_button" :class="feed.pill" :aria-pressed="ids.includes(item.name)" :aria-label="(ids.includes(item.name) ? h.remove : h.wear) + ' ' + titles[`_${item.name}`].title" :disabled="saving || (ids.length >= 3 && !ids.includes(item.name))" @click="toggleDisplay(item.name)">
						{{ ids.includes(item.name) ? h.remove : h.wear }}
					</button>
				</div>
			</section>
			<template v-if="tab === 'summary'">
				<section v-if="recent.length" class="_panel" :class="$style.panel">
					<header><h2>{{ h.recent }}</h2><button class="_textButton" @click="tab = 'achievements'">{{ i18n.ts.all }} <i class="ti ti-chevron-right" aria-hidden="true"></i></button></header>
					<div v-for="item in recent" :key="item.name" :class="$style.row">
						<img :src="ACHIEVEMENT_BADGES[item.name].img" alt=""/>
						<div :class="$style.copy">
							<strong>{{ titles[`_${item.name}`].title }}</strong>
							<small>{{ titles[`_${item.name}`].description }}</small>
						</div>
						<small><MkTime :time="item.unlockedAt"/></small>
					</div>
				</section>
				<section v-if="next.length" class="_panel" :class="$style.panel">
					<h2>{{ h.next }}</h2>
					<div v-for="item in next" :key="item.name" :class="$style.row">
						<img :src="ACHIEVEMENT_BADGES[item.name].img" alt=""/>
						<div :class="$style.copy">
							<strong>{{ titles[`_${item.name}`].title }}</strong>
							<small>{{ titles[`_${item.name}`].description }}</small>
							<progress :aria-label="titles[`_${item.name}`].title" :value="item.count" :max="item.goal"></progress>
						</div>
						<small>{{ item.count }}/{{ item.goal }}</small>
					</div>
				</section>
			</template>
			<MkAchievements v-if="tab === 'achievements'" :user="account" :records="account.achievements" :hidden="hidden" :busy="saving" @toggle="toggleVisibility" @refresh="load"/>
		</template>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, onActivated, onDeactivated, onMounted, onUnmounted, ref, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import { userPage } from '@@/js/user.js';
import MkProfileHeader from '@/components/MkProfileHeader.vue';
import MkAchievements from '@/components/MkAchievements.vue';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { ensureSignin } from '@/i.js';
import { claimAchievement, ACHIEVEMENT_BADGES, ACHIEVEMENT_TYPES } from '@/utility/achievements.js';
import { milestones, moveAchievement } from '@/utility/honors.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import * as os from '@/os.js';
import feed from './community-feed.module.scss';

const $i = ensureSignin();
const h = i18n.ts._honors;
const titles = i18n.ts._achievements._types;
const tabs = ['summary', 'achievements', 'display'] as const;
const labels = { summary: h.summary, display: h.manage, achievements: i18n.ts.achievements };
const tab = ref<typeof tabs[number]>('summary');
const account = shallowRef<entities.MeDetailed>();
const saving = ref(false);
const failed = ref(false);
const earned = computed(() => account.value?.achievements.filter(item => ACHIEVEMENT_TYPES.includes(item.name)).sort((a, b) => b.unlockedAt - a.unlockedAt) ?? []);
const worn = computed(() => account.value?.displayedAchievements?.filter(item => ACHIEVEMENT_TYPES.includes(item.name)) ?? []);
const ids = computed(() => worn.value.map(item => item.name));
const hidden = computed(() => {
	const user = account.value;
	// Keep private entries added by a newer server, even when this client has no icon for them.
	return user?.achievements.map(item => item.name).filter(name => user.honorSettings?.hidden.includes(name)) ?? [];
});
const recent = computed(() => earned.value.slice(0, 3));
const next = computed(() => account.value ? milestones(ACHIEVEMENT_TYPES, account.value).slice(0, 3) : []);
let request: AbortController | undefined;

function apply(user: entities.MeDetailed) {
	if (user.id !== $i.id) return;
	account.value = user;
	$i.displayedAchievements = user.displayedAchievements;
	$i.honorSettings = user.honorSettings;
	$i.achievements = user.achievements;
}

async function load() {
	await fetchAccount(false);
}

async function fetchAccount(background: boolean) {
	if (saving.value) return;
	request?.abort();
	const current = request = new AbortController();
	const timeout = window.setTimeout(() => current.abort(), 15000);
	failed.value = false;
	if (!background) account.value = undefined;
	try {
		const user = await misskeyApi('i', {}, undefined, current.signal);
		if (!current.signal.aborted) apply(user);
	} catch {
		if (request === current && !background) failed.value = true;
	} finally {
		window.clearTimeout(timeout);
	}
}

async function save(worn: entities.AchievementName[], privateNames = hidden.value) {
	if (!account.value || saving.value) return;
	request?.abort();
	request = undefined;
	saving.value = true;
	const controller = new AbortController();
	const timeout = window.setTimeout(() => controller.abort(), 15000);
	try {
		const result = await misskeyApi('i/update-honors', {
			revision: account.value.honorSettings?.revision ?? null, worn, hidden: privateNames,
		}, undefined, controller.signal);
		apply(result);
	} catch (err) {
		const conflict = (err as { code?: string })?.code === 'HONORS_CHANGED';
		void os.alert({ type: 'error', text: conflict ? h.conflict : i18n.ts.tryAgain });
		saving.value = false;
		await load();
	} finally {
		window.clearTimeout(timeout);
		saving.value = false;
	}
}

function toggleDisplay(name: entities.AchievementName) {
	void save(ids.value.includes(name) ? ids.value.filter(key => key !== name) : [...ids.value, name]);
}

function toggleVisibility(name: entities.AchievementName) {
	const makePrivate = !hidden.value.includes(name);
	void save(makePrivate ? ids.value.filter(key => key !== name) : ids.value,
		makePrivate ? [...hidden.value, name] : hidden.value.filter(key => key !== name));
}

let timer: number | null = null;
let returning = false;

function start() {
	if (timer == null) timer = window.setTimeout(async () => {
		if (account.value?.achievements.some(item => item.name === 'viewAchievements3min')) return;
		await claimAchievement('viewAchievements3min');
		await fetchAccount(true);
	}, 180000);
}

function stop() {
	if (timer != null) window.clearTimeout(timer);
	timer = null;
}

onMounted(() => {
	void load();
	start();
});
onActivated(() => {
	if (returning) void load();
	returning = false;
	start();
});
onDeactivated(() => {
	returning = true;
	stop();
});
onUnmounted(() => {
	request?.abort();
	stop();
});
definePage(() => ({ title: h.title, icon: 'ti ti-medal' }));
</script>

<style lang="scss" module>
.panel {
	padding: clamp(16px, 3vw, 22px);
	overflow-wrap: anywhere;
	header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
	h2 { font-size: 1.05rem; margin: 0; }
	small { display: block; line-height: 1.55; margin-top: 5px; }
	button { min-height: 42px; }
	button:disabled { opacity: .45; }
}
.hero {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 14px;
	flex-wrap: wrap;
	background: linear-gradient(115deg, var(--MI_THEME-accentedBg), transparent), var(--MI_THEME-panel);
}
.identity {
	display: flex;
	align-items: center;
	gap: 12px;
	min-width: 0;
	flex: 1 1 140px;
}
.avatar { width: 54px; height: 54px; flex: none; }
.stats {
	display: flex;
	gap: 18px;
	font-size: .88rem;
	b { display: block; font-size: 1.3rem; color: var(--MI_THEME-accent); }
}
.shelf {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 8px;
	margin-top: 12px;
	> div {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		background: var(--MI_THEME-bg);
		border-radius: 14px;
		padding: 14px 0 6px;
		font-size: .9rem;
	}
	strong { display: block; padding: 6px; max-width: 100%; box-sizing: border-box; }
	img { width: 46px; height: 46px; object-fit: contain; }
}
.moves {
	margin-top: auto;
	width: 100%;
	display: flex;
	justify-content: center;
	button { flex: 1; color: var(--MI_THEME-accent); font-size: 18px; }
}
.row {
	display: flex;
	gap: 12px;
	align-items: center;
	padding: 14px 0;
	& + & { border-top: 1px solid var(--MI_THEME-divider); }
	&:last-child { padding-bottom: 0; }
	img { width: 42px; height: 42px; object-fit: contain; }
	progress { width: 100%; height: 7px; accent-color: var(--MI_THEME-accent); }
}
.copy { flex: 1; min-width: 0; }
</style>
