<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section class="_panel _gaps" :class="$style.panel">
	<div :class="$style.line">
		<strong>{{ t.govManage }}</strong>
		<button type="button" class="_button" :disabled="busy" :aria-label="i18n.ts.close" @click="emit('close')"><i class="ti ti-x" aria-hidden="true"></i></button>
	</div>
	<div :class="$style.tabs">
		<button v-for="item in sections" :key="item.id" class="_button" :aria-pressed="tab === item.id" :disabled="busy" @click="tab = item.id">{{ item.text }}</button>
	</div>
	<template v-if="tab === 'profile'">
		<div :class="$style.line">
			<img v-if="preview" :class="$style.cover" :src="preview" alt=""/>
			<MkButton rounded small :disabled="busy" @click="choose"><i class="ti ti-photo-edit" aria-hidden="true"></i> {{ t.govChoose }}</MkButton>
			<button v-if="preview" class="_textButton" :disabled="busy" @click="preview = ''; coverId = null">{{ t.govClear }}</button>
		</div>
		<MkTextarea v-model="description" :disabled="busy">
			<template #label>{{ t.govIntro }}</template>
			<template #caption>{{ description.length }} / 240</template>
		</MkTextarea>
		<MkButton primary rounded :disabled="busy || description.length > 240" @click="save({ action: 'edit', description, coverId })">{{ i18n.ts.save }}</MkButton>
	</template>
	<template v-else-if="tab === 'posts'">
		<small>{{ t.govLimit }}</small>
		<div v-if="data.pinned" :class="$style.line">
			<MkA class="_nowrap" :to="'/notes/' + data.pinned.id">{{ data.pinned.text?.replace(/\s+/g, ' ') || data.pinned.id }}</MkA>
			<button class="_textButton" :disabled="busy" @click="save({ action: 'unpin' })">{{ t.govUnpin }}</button>
		</div>
		<div v-for="note in data.featured" :key="note.id" :class="$style.line">
			<MkA class="_nowrap" :to="'/notes/' + note.id">{{ note.text?.replace(/\s+/g, ' ') || note.id }}</MkA>
			<button class="_textButton" :disabled="busy" @click="save({ action: 'remove', noteId: note.id })">{{ t.govRemove }}</button>
		</div>
		<MkInput v-model="link" :disabled="busy" :placeholder="t.govHint" :ariaLabel="t.govHint"/>
		<div :class="$style.line">
			<MkButton small rounded :disabled="!noteId || busy" @click="save({ action: 'pin', noteId })"><i class="ti ti-pin" aria-hidden="true"></i> {{ t.govPin }}</MkButton>
			<MkButton small rounded :disabled="!noteId || busy" @click="save({ action: 'feature', noteId })"><i class="ti ti-rosette" aria-hidden="true"></i> {{ t.govFeature }}</MkButton>
		</div>
		<MkLoading v-if="loading"/>
		<MkError v-else-if="failed" @retry="load"/>
		<div v-for="note in recent" :key="note.id" :class="$style.line">
			<button class="_button" :disabled="busy" :class="$style.pick" :aria-pressed="noteId === note.id" @click="link = note.id">
				<strong><MkAcct :user="note.user"/></strong>
				<span>{{ note.text?.replace(/\s+/g, ' ') || note.id }}</span>
			</button>
			<a class="_link" rel="noopener" :href="'/notes/' + note.id" target="_blank" :aria-label="i18n.ts.openInNewTab"><i class="ti ti-external-link" aria-hidden="true"></i></a>
		</div>
	</template>
	<template v-else>
		<MkInput v-model="target" :disabled="busy"><template #label>{{ t.govTarget }}</template><template #prefix>#</template></MkInput>
		<strong v-if="dest">#{{ data.canonical }} → #{{ dest }}</strong>
		<small>{{ t.govWarning }}</small>
		<MkButton danger rounded :disabled="busy || !dest || dest === data.canonical" @click="merge">{{ t.govMerge }}</MkButton>
	</template>
</section>
</template>

<script lang="ts" setup>
import { computed, ref, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import { url } from '@@/js/config.js';
import { selectFile } from '@/utility/drive.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { topicName } from '@/utility/community-topics.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import MkTextarea from '@/components/MkTextarea.vue';

const props = defineProps<{ data: entities.HashtagsOverviewResponse }>();
const emit = defineEmits<{ close: []; saved: [target?: string] }>();
const t = i18n.ts._community;
const sections = [{ id: 'profile', text: t.govProfile }, { id: 'posts', text: t.govFeatured + ' / ' + i18n.ts.pinned }, { id: 'merge', text: t.govMerge }];
const tab = ref('profile');
const busy = ref(false);
const version = props.data.version;
const description = ref(props.data.description);
const preview = ref(props.data.cover ?? '');
const coverId = ref<string | null>();
const target = ref('');
const dest = computed(() => topicName(target.value));
const link = ref('');
const noteId = computed(() => {
	const value = link.value.trim();
	const id = value.startsWith(url + '/notes/') ? value.slice(url.length + 7).split(/[?#]/)[0] : value;
	return /^[a-zA-Z0-9]+$/.test(id) ? id : undefined;
});
const recent = shallowRef<entities.Note[]>([]);
const loading = ref(false);
const failed = ref(false);

async function load() {
	loading.value = true;
	failed.value = false;
	try {
		const rows = await misskeyApi('notes/search-by-tag', { tag: props.data.canonical, discovery: true, limit: 15 });
		recent.value = rows.filter(row => row.cw == null);
	} catch {
		failed.value = true;
	} finally {
		loading.value = false;
	}
}

watch(tab, value => { if (value === 'posts' && !loading.value) void load(); });

async function choose(ev: PointerEvent) {
	const file = await selectFile({ anchorElement: ev.currentTarget, multiple: false }).catch(() => null);
	if (!file) return;
	if (file.isSensitive || !['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type)) return os.alert({ type: 'error', text: t.govInvalid });
	coverId.value = file.id;
	preview.value = file.thumbnailUrl ?? file.url;
}

async function save(change: Omit<entities.AdminTopicRequest, 'version' | 'tag'>) {
	if (busy.value) return;
	busy.value = true;
	try {
		await misskeyApi('admin/topic', { tag: props.data.canonical, version, ...change });
		emit('saved', change.target);
		os.success();
	} catch {
		await os.alert({ type: 'error', text: t.govInvalid });
	} finally {
		busy.value = false;
	}
}

async function merge() {
	const name = dest.value;
	if (!name || name === props.data.canonical) return;
	if ((await os.confirm({ type: 'warning', danger: true, plainText: true, title: t.govConfirm, text: '#' + props.data.canonical + ' → #' + name + '\n' + t.govWarning })).canceled) return;
	await save({ action: 'merge', target: name });
}
</script>

<style lang="scss" module>
.panel {
	padding: 16px;
	overflow-wrap: anywhere;
	small { color: var(--MI_THEME-fg); opacity: .78; line-height: 1.6; }
}
.line, .tabs {
	display: flex;
	align-items: center;
	gap: 10px;
	justify-content: space-between;
	> a { min-width: 0; }
	> button { flex: none; min-height: 32px; }
}
.cover { width: 58px; height: 58px; object-fit: cover; border-radius: 12px; }
.tabs {
	justify-content: start;
	flex-wrap: wrap;
	gap: 4px;
	button { padding: 6px 10px; border-radius: 20px; font-size: .9em; }
}
.line > .pick {
	flex: 1;
	min-width: 0;
	line-height: 1.6;
	overflow-wrap: anywhere;
	text-align: start;
	padding: 8px;
	border-radius: 8px;
	box-sizing: border-box;
	span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
}
.tabs button[aria-pressed=true], .pick[aria-pressed=true] {
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	font-weight: 600;
}
</style>
