<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section class="_panel" :class="$style.panel">
	<header>
		<h2><i class="ti" :class="game ? 'ti-device-gamepad' : 'ti-book'" aria-hidden="true"></i> {{ game ? kp.mediaPlayLog : kp.mediaReadLog }}</h2>
		<button v-if="ready && !editing" class="_button" @click="begin"><i class="ti ti-pencil" aria-hidden="true"></i> {{ i18n.ts.edit }}</button>
	</header>
	<MkError v-if="failed" @retry="load"/>
	<MkLoading v-else-if="!ready"/>
	<template v-else>
		<div v-if="game && choices.length" :class="$style.platforms">
			<button v-for="item in choices" :key="item" class="_button" :aria-pressed="platform === item" :disabled="editing" @click="platform = item">{{ item || kp.mediaPlatform }}</button>
		</div>
		<form v-if="editing" @submit.prevent="save">
			<label>{{ game ? kp.mediaPlayHours : kp.mediaLogVolume }}<input v-model="draft.amount" type="number" min="0" max="99999" :step="game ? 0.1 : 1" :disabled="busy"/></label>
			<label v-if="game">{{ kp.mediaLogDate }}<input v-model="draft.date" type="date" :max="today" :disabled="busy"/></label>
			<label>{{ kp.mediaLogChapter }}<input v-model="draft.chapter" maxlength="80" :disabled="busy"/></label>
			<div class="_buttons">
				<button class="_button" type="button" :disabled="busy" @click="editing = false">{{ i18n.ts.cancel }}</button>
				<button class="_button" type="submit" :disabled="busy">{{ i18n.ts.save }}</button>
			</div>
		</form>
		<div v-else :class="$style.value">
			<strong v-if="current.amount !== ''">{{ game ? fmt.mediaHoursPlayed({ n: current.amount }) : fmt.mediaVolumeRead({ n: current.amount }) }}</strong>
			<span v-if="current.chapter">{{ current.chapter }}</span>
			<small v-if="current.date">{{ kp.mediaLogDate }} · {{ current.date }}</small>
		</div>
		<small><i class="ti ti-lock" aria-hidden="true"></i> {{ kp.mediaLogHint }}</small>
	</template>
</section>
</template>

<script lang="ts" setup>
import { computed, ref, shallowRef } from 'vue';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import * as os from '@/os.js';

const props = defineProps<{ workId: string; game: boolean; platforms: string[] }>();
const kp = i18n.ts._kuping;
const fmt = i18n.tsx._kuping;
const domain = 'wowcool.kuping.progress';
const scope = ['client', 'community', 'readingPlayLog', props.workId.replaceAll('-', '_')];
const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const entries = shallowRef<Record<string, unknown>>({});
const ready = ref(false);
const failed = ref(false);
const busy = ref(false);
const editing = ref(false);
const platform = ref('');
const choices = computed(() => [...new Set([...props.platforms, ...(props.game && props.platforms.length > 0 && entries.value.progress ? [''] : []), ...Object.keys(entries.value).filter(k => k.startsWith('p:')).map(k => k.slice(2))])]);
const key = computed(() => platform.value ? 'p:' + platform.value : 'progress');
const current = computed(() => {
	const item = entries.value[key.value] as Record<string, unknown> | undefined;
	return {
		amount: typeof item?.amount === 'number' ? item.amount : '' as const,
		date: typeof item?.date === 'string' ? item.date.slice(0, 10) : '',
		chapter: typeof item?.chapter === 'string' ? item.chapter.slice(0, 80) : '',
	};
});
const draft = ref({ ...current.value });

async function load() {
	failed.value = false;
	try {
		entries.value = await misskeyApi<Record<string, unknown>>('i/registry/get-all', { scope, domain }, undefined, AbortSignal.timeout(15000));
		platform.value = choices.value.find(item => entries.value['p:' + item]) ?? choices.value[0] ?? '';
		ready.value = true;
	} catch {
		failed.value = true;
	}
}

function begin() {
	draft.value = { ...current.value };
	editing.value = true;
}

async function save() {
	if (busy.value) return;
	busy.value = true;
	try {
		const value = { ...draft.value };
		await misskeyApi('i/registry/set', { scope, domain, key: key.value, value }, undefined, AbortSignal.timeout(15000));
		entries.value = { ...entries.value, [key.value]: value };
		editing.value = false;
	} catch {
		os.alert({ type: 'error', text: i18n.ts.somethingHappened });
	} finally {
		busy.value = false;
	}
}

void load();
</script>

<style module lang="scss">
.panel {
	padding: clamp(15px, 3vw, 21px);
	overflow-wrap: anywhere;
	header, .platforms, .value, form { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 16px; }
	header { justify-content: space-between; }
	h2 { font-size: 1.1rem; margin: 0; }
	i, button { color: var(--MI_THEME-accent); }
	button { min-height: 40px; padding-inline: 12px; border-radius: 22px; font-size: 14px; }
	button[aria-pressed=false] { color: inherit; }
	header button, button[type=submit], button[aria-pressed=true] { background: var(--MI_THEME-accentedBg); }
	.platforms { gap: 5px; margin-top: 8px; }
	.value:not(:empty), form { margin-top: 12px; border-top: 1px solid var(--MI_THEME-divider); padding-top: 12px; }
	small { color: var(--home-muted, var(--MI_THEME-fg)); display: block; margin-top: 10px; }
	label { flex: 1 1 145px; min-width: 0; font-size: 13px; }
	input { margin-top: 6px; width: 100%; min-width: 0; height: 42px; padding: 8px; border-radius: 10px; border: 1px solid var(--MI_THEME-divider); background: var(--MI_THEME-bg); color: inherit; box-sizing: border-box; font-size: 16px; }
}
</style>
