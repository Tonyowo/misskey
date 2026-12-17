<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps">
	<MkInfo>{{ kp.lockHelp }}</MkInfo>
	<div v-for="key in shownKeys" :key="key" :class="$style.field">
		<MkTextarea v-if="key === 'description'" v-model="draft.description" :disabled="busy">
			<template #label>{{ labels.description }}</template>
			<template #caption>{{ Array.from(draft.description).length }} / 1200</template>
		</MkTextarea>
		<MkInput v-else-if="key === 'year' || key === 'total'" v-model="draft[key]" type="number" :min="0" :max="9999" :disabled="busy">
			<template #label>{{ labels[key] }}</template>
			<template #caption>{{ kp.unknown }}</template>
		</MkInput>
		<MkInput v-else v-model="draft[key]" :type="key === 'cover' ? 'url' : 'text'" :maxLength="key === 'title' ? 120 : key === 'aliases' ? 240 : key === 'mediaInfo' ? 320 : 1024" :disabled="busy">
			<template #label>{{ labels[key] }}</template>
		</MkInput>
		<button type="button" class="_button" :class="$style.lock" :aria-pressed="locked(key)" :aria-label="labels[key] + ' · ' + kp.locked" :disabled="busy || changed(key)" @click="toggle(key)">
			<i :class="locked(key) ? 'ti ti-lock' : 'ti ti-refresh'" aria-hidden="true"></i>
			{{ locked(key) ? kp.locked : kp.followSource }}
		</button>
	</div>
	<p v-if="!valid" role="alert" :class="$style.error">{{ kp.invalidEdit }}</p>
	<div class="_buttons">
		<MkButton rounded :disabled="busy" @click="emit('cancel')">{{ i18n.ts.cancel }}</MkButton>
		<MkButton primary rounded :disabled="busy || !valid" @click="save">{{ i18n.ts.save }}</MkButton>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, reactive, ref } from 'vue';
import type { entities } from 'misskey-js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import * as os from '@/os.js';
import MkInfo from '@/components/MkInfo.vue';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import MkTextarea from '@/components/MkTextarea.vue';

const props = defineProps<{ row: entities.AdminWorkLinksResponse[number] }>();
const emit = defineEmits<{ cancel: []; saved: [] }>();
const kp = i18n.ts._kuping;
const keys = ['title', 'aliases', 'mediaInfo', 'cover', 'description', 'year', 'total'] as const;
type Key = typeof keys[number];
const labels = { title: kp.title, aliases: kp.aliases, mediaInfo: kp.mediaInfo, cover: kp.coverUrl, description: i18n.ts._communityWorks.intro, year: kp.year, total: kp.total };
const original = props.row.work;
const shownKeys = keys.filter(key => key !== 'total' || ['anime', 'tv'].includes(original.category) || original.total > 0);
const draft = reactive({ title: original.title, aliases: original.aliases, mediaInfo: original.mediaInfo, cover: original.cover, description: original.description, year: original.year, total: original.total });
const locks = reactive(new Set(props.row.lockedFields));
const busy = ref(false);
const valid = computed(() => {
	if (!draft.title.trim() || Array.from(draft.description).length > 1200) return false;
	if (![draft.year, draft.total].every(n => Number.isInteger(n) && n >= 0 && n <= 9999)) return false;
	if (draft.total && draft.total < original.episodes) return false;
	if (!draft.cover.trim()) return true;
	try {
		const url = new URL(draft.cover);
		return url.protocol === 'https:' && !url.username && !url.password;
	} catch {
		return false;
	}
});

function changed(key: Key) {
	return draft[key] !== original[key];
}

function locked(key: Key) {
	return changed(key) || locks.has(key);
}

function toggle(key: Key) {
	if (!locks.delete(key)) locks.add(key);
}

async function save() {
	if (!valid.value || busy.value) return;
	busy.value = true;
	try {
		await misskeyApi('admin/update-work', {
			workId: original.id, revision: props.row.revision, edit: { ...draft, lockedFields: keys.filter(locked) },
		});
		os.success();
		emit('saved');
	} catch (error) {
		const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
		await os.alert({ type: 'error', text: code === 'WORK_CHANGED' ? kp.stale : code === 'INVALID_WORK_METADATA' ? kp.invalidEdit : i18n.ts.tryAgain });
	} finally {
		busy.value = false;
	}
}
</script>

<style lang="scss" module>
.field {
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto;
	gap: 8px;
	align-items: center;
}
.lock {
	min-height: 44px;
	border-radius: var(--MI-radius);
	padding-inline: 8px;
	font-size: .88em;
	&[aria-pressed=true] {
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
	}
}
.error { color: var(--MI_THEME-error); }
</style>
