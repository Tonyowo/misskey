<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_panel" :class="$style.panel">
	<MkError v-if="failed" @retry="load"/>
	<MkLoading v-else-if="!earned"/>
	<template v-else>
		<div v-if="!earned.length" :class="$style.empty">{{ h.quiet }}</div>
		<div v-for="item in earned" :key="item.name" :class="$style.row">
			<img :src="ACHIEVEMENT_BADGES[item.name].img" alt="" loading="lazy"/>
			<div :class="$style.copy">
				<strong>{{ titles[`_${item.name}`].title }}</strong>
				<small v-if="withDescription">{{ titles[`_${item.name}`].description }}</small>
				<small><MkTime :time="item.unlockedAt" mode="absolute"/></small>
			</div>
			<button v-if="hidden" class="_button" :class="$style.visibility" :disabled="busy" :aria-label="titles[`_${item.name}`].title + ' · ' + (hidden.includes(item.name) ? h.private : h.visible)" @click="emit('toggle', item.name)">
				<i :class="hidden.includes(item.name) ? 'ti ti-lock' : 'ti ti-world'" aria-hidden="true"></i>
				{{ hidden.includes(item.name) ? h.private : h.visible }}
			</button>
		</div>
		<details v-if="withLocked && locked.length" :class="$style.locked">
			<summary>{{ h.locked }} · {{ locked.length }}</summary>
			<div :class="$style.grid">
				<template v-for="name in locked" :key="name">
					<button v-if="name === 'clickedClickHere'" class="_button" @click="clickHere">???</button>
					<span v-else>???</span>
				</template>
			</div>
		</details>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, ref, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import { ACHIEVEMENT_TYPES, ACHIEVEMENT_BADGES, claimAchievement } from '@/utility/achievements.js';

const props = withDefaults(defineProps<{
	user: entities.User;
	withLocked?: boolean;
	withDescription?: boolean;
	records?: entities.Achievement[];
	hidden?: string[];
	busy?: boolean;
}>(), { withLocked: true, withDescription: true });
const emit = defineEmits<{ toggle: [name: entities.AchievementName]; refresh: [] }>();
const h = i18n.ts._honors;
const titles = i18n.ts._achievements._types;
const fetched = shallowRef<entities.Achievement[]>();
const failed = ref(false);
const earned = computed(() => (props.records ?? fetched.value)?.filter(a => ACHIEVEMENT_TYPES.includes(a.name)).sort((a, b) => b.unlockedAt - a.unlockedAt));
const locked = computed(() => ACHIEVEMENT_TYPES.filter(name => !earned.value?.some(a => a.name === name)));

async function load() {
	if (props.records) return;
	const userId = props.user.id;
	fetched.value = undefined;
	failed.value = false;
	const controller = new AbortController();
	const timeout = window.setTimeout(() => controller.abort(), 15000);
	try {
		const rows = await misskeyApi('users/achievements', { userId }, undefined, controller.signal);
		if (props.user.id === userId) fetched.value = rows;
	} catch {
		if (props.user.id === userId) failed.value = true;
	} finally {
		window.clearTimeout(timeout);
	}
}

async function clickHere() {
	await claimAchievement('clickedClickHere');
	if (props.records) emit('refresh');
	else await load();
}

watch(() => props.user.id, load, { immediate: true });
</script>

<style lang="scss" module>
.panel { padding: 0 18px; }
.row {
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 15px 0;
	& + & { border-top: 1px solid var(--MI_THEME-divider); }
	img { width: 42px; height: 42px; object-fit: contain; }
}
.copy {
	min-width: 0;
	flex: 1;
	overflow-wrap: anywhere;
	small { display: block; margin-top: 4px; line-height: 1.5; }
}
.visibility {
	color: var(--MI_THEME-accent);
	font-size: .86rem;
	min-height: 44px;
}
.locked summary { cursor: pointer; padding: 16px 0; }
.grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(70px, 1fr));
	gap: 8px;
	padding-bottom: 16px;
	> * { text-align: center; line-height: 44px; background: var(--MI_THEME-bg); border-radius: 10px; }
}
.empty { padding: 20px 0; text-align: center; }
</style>
