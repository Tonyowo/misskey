<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div class="_spacer _gaps" :class="$style.page">
		<SearchMarker path="/admin/interests" :label="i18n.ts._interestDirectory.title" :keywords="['interest', 'topics']" icon="ti ti-category">
			<div class="_gaps">
				<XWorkSync :categories="savedRows"/>
				<MkInfo>{{ labels.help }}</MkInfo>
				<div :class="$style.tools">
					<MkButton rounded :disabled="busy || !!draft || rows.length >= 96" @click="edit()"><i class="ti ti-plus" aria-hidden="true"></i> {{ i18n.ts.add }}</MkButton>
					<MkButton v-if="missing.length" rounded :disabled="busy || !!draft || rows.length + missing.length > 96" @click="addMissing">{{ i18n.ts._kuping.addMedia }} · {{ missing.map(row => row.name).join('、') }}</MkButton>
					<MkButton primary rounded :disabled="busy || !!draft || !dirty" @click="save"><i class="ti ti-check" aria-hidden="true"></i> {{ i18n.ts.save }}</MkButton>
				</div>
				<section v-if="draft" class="_panel _gaps" :class="$style.form">
					<MkInput v-model="draft.name" :maxLength="24"><template #label>{{ i18n.ts.name }}</template></MkInput>
					<label>{{ labels.parent }}
						<select v-model="draft.parent" :disabled="hasChildren(draft)">
							<option value="">{{ labels.root }}</option>
							<option v-for="row in roots.filter(r => r.id !== draft?.id)" :key="row.id" :value="row.id">{{ row.name }}</option>
						</select>
					</label>
					<div>
						<small>{{ labels.icon }}</small>
						<div :class="$style.icons">
							<button v-for="icon in categoryIcons" :key="icon" class="_button" type="button" :aria-label="icon" :aria-pressed="draft.icon === icon" @click="draft.icon = icon"><i :class="categoryIcon(icon)" aria-hidden="true"></i></button>
						</div>
					</div>
					<MkInput v-model="draft.cover" type="url" :maxLength="1024"><template #label>{{ labels.cover }}</template></MkInput>
					<MkInput v-model="tags"><template #label>{{ labels.topics }}</template></MkInput>
					<MkInput v-model="words"><template #label>{{ labels.keywords }}</template><template #caption>{{ labels.hint }}</template></MkInput>
					<div v-for="(work, index) in entries" :key="index" class="_gaps_s" :class="$style.work">
						<MkInput v-model="work.tag" :maxLength="48"><template #label>{{ hub.tag }}</template><template #caption>{{ kp.hint }}</template></MkInput>
						<MkInput v-model="work.title" :maxLength="120"><template #label>{{ kp.title }}</template></MkInput>
						<MkInput v-model="work.aliases" :maxLength="240"><template #label>{{ kp.aliases }}</template></MkInput>
						<MkInput v-model="work.cover" type="url" :maxLength="1024"><template #label>{{ labels.cover }}</template></MkInput>
						<MkInput v-model="work.year" type="number" :min="0" :max="9999"><template #label>{{ kp.year }}</template><template #caption>{{ kp.unknown }}</template></MkInput>
						<MkInput v-model="work.total" type="number" :min="0" :max="9999"><template #label>{{ kp.total }}</template><template #caption>{{ kp.unknown }}</template></MkInput>
						<MkSwitch v-model="work.featured"><template #label>{{ kp.featured }}</template></MkSwitch>
						<MkInput v-model="work.description" :maxLength="160"><template #label>{{ hub.intro }}</template></MkInput>
						<MkInput v-model="work.episodes" type="number" :min="0" :max="9999" @update:modelValue="work.nextEpisodeDate = ''"><template #label>{{ i18n.ts._watchlist.episodes }}</template></MkInput>
						<MkInput v-model="work.releaseDate" type="date"><template #label>{{ kp.releaseDay }}</template></MkInput>
						<MkInput v-model="work.nextEpisodeDate" type="date" :disabled="work.episodes >= (work.total || 9999)"><template #label>{{ kp.nextDay }}</template></MkInput>
						<MkInput v-model="work.names"><template #label>{{ hub.roles }}</template><template #caption>{{ hub.hint }}</template></MkInput>
						<MkButton small rounded @click="entries.splice(index, 1)">{{ i18n.ts.remove }}</MkButton>
					</div>
					<MkButton rounded :disabled="entries.length >= 12" @click="entries.push(entry())"><i class="ti ti-plus" aria-hidden="true"></i> {{ hub.add }}</MkButton>
					<MkSwitch v-if="!draft.parent" v-model="draft.featured"><template #label>{{ labels.featured }}</template></MkSwitch>
					<MkSwitch v-model="draft.home"><template #label>{{ labels.home }}</template></MkSwitch>
					<MkSwitch v-model="draft.hidden"><template #label>{{ i18n.ts.hide }}</template></MkSwitch>
					<div class="_buttons">
						<MkButton rounded @click="draft = null">{{ i18n.ts.cancel }}</MkButton>
						<MkButton primary rounded @click="apply">{{ i18n.ts.apply }}</MkButton>
					</div>
				</section>
				<template v-else>
					<MkInput v-model="filterText" type="search">
						<template #label>{{ i18n.ts.search }} · {{ labels.topics }} / {{ labels.keywords }}</template>
					</MkInput>
					<MkResult v-if="!groups.length" type="empty" :text="i18n.ts.nothing"/>
					<section v-for="{ root, items } in groups" :key="root.id" class="_panel" :class="$style.panel">
						<div v-for="row in items" :key="row.id" :class="[$style.row, { [$style.child]: row.parent }]">
							<button type="button" class="_button" :class="$style.name" :disabled="busy" :title="row.name" @click="edit(row)">
								<i :class="categoryIcon(row.icon)" aria-hidden="true"></i>
								<span class="_nowrap">{{ row.name }}</span>
								<i v-if="row.hidden || root.hidden" class="ti ti-eye-off" :aria-label="i18n.ts.hide"></i>
								<i class="ti ti-pencil" :aria-label="i18n.ts.edit"></i>
							</button>
							<button type="button" class="_button" :aria-label="labels.up" :disabled="busy || !!filterText.trim() || !neighbor(row, -1)" @click="move(row, -1)"><i class="ti ti-arrow-up" aria-hidden="true"></i></button>
							<button type="button" class="_button" :aria-label="labels.down" :disabled="busy || !!filterText.trim() || !neighbor(row, 1)" @click="move(row, 1)"><i class="ti ti-arrow-down" aria-hidden="true"></i></button>
							<button type="button" class="_button" :aria-label="i18n.ts.more" :disabled="busy" @click="menu(row, $event)"><i class="ti ti-dots" aria-hidden="true"></i></button>
						</div>
					</section>
				</template>
			</div>
		</SearchMarker>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import type { Category, Work } from '@/utility/interest-directory.js';
import { parseEpisode } from '@/utility/watchlist.js';
import { workCategories, workTags, categoryIcons, categoryIcon, validWorks, mergeCategories, starterCategories } from '@/utility/interest-directory.js';
import { topicNames, topicName } from '@/utility/community-topics.js';
import { i18n } from '@/i18n.js';
import { fetchInstance } from '@/instance.js';
import { definePage } from '@/page.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import * as os from '@/os.js';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import XWorkSync from './work-sync.vue';
import MkInfo from '@/components/MkInfo.vue';

const hub = i18n.ts._communityWorks;
const kp = i18n.ts._kuping;

function entry(work?: Work) {
	return {
		tag: work?.tag ?? '', title: work?.title ?? '', aliases: work?.aliases ?? '', cover: work?.cover ?? '',
		releaseDate: work?.releaseDate ?? '', nextEpisodeDate: work?.nextEpisodeDate ?? '',
		description: work?.description ?? '', episodes: work?.episodes ?? 0, names: work?.characters.join(' ') ?? '',
		year: work?.year ?? 0, total: work?.total ?? 0, featured: work?.featured ?? false,
	};
}

const entries = ref<ReturnType<typeof entry>[]>([]);
const labels = i18n.ts._interestDirectory;
const defaults = starterCategories();
const meta = await misskeyApi('admin/meta');
const rows = ref<Category[]>(meta.interestCategories ?? defaults);
const roots = computed(() => rows.value.filter(row => !row.parent));
const filterText = ref('');
const groups = computed(() => {
	const term = filterText.value.trim().toLowerCase().replace(/^#/, '');
	const matches = (row: Category) => [row.name, ...row.topics, ...row.keywords].some(value => value.toLowerCase().includes(term));
	return roots.value.flatMap(root => {
		const all = matches(root);
		const children = rows.value.filter(row => row.parent === root.id && (all || matches(row)));
		return all || children.length ? [{ root, items: [root, ...children] }] : [];
	});
});
const draft = ref<Category | null>(null);
const tags = ref('');
const words = ref('');
const busy = ref(false);
const dirty = ref(meta.interestCategories == null);
const savedRows = ref<Category[]>(structuredClone(meta.interestCategories ?? []));
let revision = meta.interestRevision;

const media = new Set(Object.values(workCategories).flat());
const missing = computed(() => defaults.filter(item => media.has(item.id) &&
	!rows.value.some(row => row.id === item.id)).map(item => {
	const parent = rows.value.some(row => row.id === item.parent) ? item.parent : '';
	let name = item.name;
	let index = 1;
	while (rows.value.some(row => row.parent === parent && row.name === name)) {
		name = item.name + ' · ' + i18n.ts._kuping.name + (index === 1 ? '' : ' ' + index);
		index++;
	}
	return { ...item, name, parent };
}));

function addMissing() {
	rows.value.push(...structuredClone(missing.value));
	dirty.value = true;
}

function hasChildren(item: Category) {
	return rows.value.some(row => row.parent === item.id);
}

function edit(item?: Category) {
	draft.value = item ? { ...item } : {
		id: 'c-' + crypto.randomUUID(), name: '', icon: 'category', cover: '', parent: '',
		topics: [], keywords: [], hidden: false, featured: false, home: false,
	};
	entries.value = (draft.value.works ?? []).map(entry);
	tags.value = draft.value.topics.join(' ');
	words.value = draft.value.keywords.join(' ');
}

function apply() {
	const row = draft.value;
	if (!row) return;
	row.name = row.name.trim();
	row.cover = row.cover.trim();
	const parts = (value: string) => value.split(/[\s,，、]+/u).filter(Boolean);
	if (entries.value.some(work => [work.year, work.total].some(n => !Number.isInteger(n) || n < 0 || n > 9999) ||
		(work.total && work.episodes > work.total))) {
		os.alert({ type: 'warning', text: kp.invalid });
		return;
	}
	if (entries.value.some(work => work.cover && (!URL.canParse(work.cover) || !/^https?:\/\//.test(work.cover)))) {
		os.alert({ type: 'warning', text: hub.invalid });
		return;
	}
	row.works = entries.value.map(({ names, ...work }) => ({
		...work, tag: work.tag.trim(), characters: parts(names), description: work.description.trim(),
	}));
	const works = [...rows.value.filter(item => item.id !== row.id).flatMap(item => item.works ?? []), ...row.works];
	const serials = new Set(works.filter(work => work.episodes).map(work => workTags(work)[0]));
	if (entries.value.some(item => !Number.isInteger(item.episodes) || item.episodes < 0 || item.episodes > 9999) ||
		works.some(work => workTags(work).some(tag => serials.has(parseEpisode(tag)?.work ?? '')))) {
		os.alert({ type: 'warning', text: i18n.ts._watchlist.reserved });
		return;
	}
	if (!validWorks([...rows.value.filter(item => item.id !== row.id), row])) {
		os.alert({ type: 'warning', text: hub.invalid });
		return;
	}
	const terms = [...parts(tags.value), ...parts(words.value)];
	row.topics = topicNames(parts(tags.value));
	row.keywords = topicNames(parts(words.value));
	if (!row.name || rows.value.some(other => other.id !== row.id && other.parent === row.parent && other.name === row.name) ||
		(row.cover && (!URL.canParse(row.cover) || !/^https?:\/\//.test(row.cover))) ||
		terms.some(term => {
			const tag = topicName(term);
			return !tag || [...tag].length > 64;
		}) ||
		row.topics.length > 32 || row.keywords.length > 32) {
		os.alert({ type: 'warning', text: labels.invalid });
		return;
	}
	const index = rows.value.findIndex(item => item.id === row.id);
	if (index < 0) rows.value.push(row);
	else rows.value[index] = row;
	draft.value = null;
	dirty.value = true;
}

function neighbor(row: Category, delta: number) {
	const peers = rows.value.filter(item => item.parent === row.parent);
	return peers[peers.indexOf(row) + delta];
}

function move(row: Category, delta: number) {
	const other = neighbor(row, delta);
	if (!other) return;
	const a = rows.value.indexOf(row);
	const b = rows.value.indexOf(other);
	rows.value[a] = other;
	rows.value[b] = row;
	dirty.value = true;
}

async function remove(row: Category) {
	if (hasChildren(row)) return os.alert({ type: 'info', text: labels.children });
	const { canceled } = await os.confirm({ type: 'warning', danger: true, plainText: true, okText: i18n.ts.delete, text: i18n.tsx.deleteAreYouSure({ x: row.name }) });
	if (canceled) return;
	rows.value = rows.value.filter(item => item.id !== row.id);
	dirty.value = true;
}

async function merge(row: Category) {
	const { canceled, result } = await os.select({
		title: labels.mergeInto,
		items: rows.value.filter(item => item.parent === row.parent && item.id !== row.id).map(item => ({ label: item.name, value: item.id })),
	});
	if (canceled) return;
	const target = rows.value.find(item => item.id === result);
	if (!target) return;
	const merged = mergeCategories(rows.value, row, target);
	if (!validWorks(merged)) return os.alert({ type: 'warning', text: hub.invalid });
	if (new Set(merged.map(item => item.parent + ':' + item.name)).size !== merged.length || merged.some(item => item.topics.length > 32 || item.keywords.length > 32)) return os.alert({ type: 'warning', text: labels.invalid });
	const confirm = await os.confirm({ type: 'warning', danger: true, plainText: true, okText: labels.merge, text: i18n.tsx._interestDirectory.mergeConfirm({ from: row.name, to: target.name }) });
	if (confirm.canceled) return;
	rows.value = merged;
	dirty.value = true;
}

function menu(row: Category, ev: MouseEvent) {
	os.popupMenu([{
		text: row.hidden ? i18n.ts.show : i18n.ts.hide,
		action: () => {
			row.hidden = !row.hidden;
			dirty.value = true;
		},
	}, {
		text: labels.merge,
		disabled: !neighbor(row, 1) && !neighbor(row, -1),
		action: () => merge(row),
	}, {
		text: i18n.ts.delete,
		danger: true,
		action: () => remove(row),
	}], ev.currentTarget as HTMLElement);
}

async function save() {
	if (busy.value) return;
	if (new TextEncoder().encode(JSON.stringify(rows.value)).length > 1000000) return os.alert({ type: 'warning', text: i18n.ts.tooLong });
	busy.value = true;
	try {
		await misskeyApi('admin/update-meta', { interestCategories: rows.value, interestRevision: revision });
		const saved = await misskeyApi('admin/meta');
		revision = saved.interestRevision;
		rows.value = saved.interestCategories ?? defaults;
		savedRows.value = structuredClone(saved.interestCategories ?? []);
		dirty.value = false;
		await fetchInstance(true);
		os.success();
	} catch (error) {
		const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
		await os.alert({ type: 'error', text: code === 'INTEREST_CONFLICT' ? labels.conflict : i18n.ts.tryAgain });
	} finally {
		busy.value = false;
	}
}

definePage(() => ({ title: labels.title, icon: 'ti ti-category' }));
</script>

<style lang="scss" module>
.work {
	padding: 12px;
	background: var(--MI_THEME-bg);
	border-radius: var(--MI-radius);
}

.page { --MI_SPACER-w: 720px; --MI_SPACER-min: 12px; }
.tools, .row, .name, .icons { display: flex; align-items: center; }
.tools { justify-content: space-between; }
.panel { padding: 4px 10px; }
.form { padding: 18px; }
.form select {
	display: block;
	width: 100%;
	min-height: 44px;
	margin-top: 6px;
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 8px;
}
.row {
	min-height: 52px;
	& + & { border-top: 1px solid var(--MI_THEME-divider); }
	> button:not(.name) { width: 44px; height: 44px; flex: none; }
	button:disabled { opacity: .35; }
}
.name {
	min-width: 0;
	min-height: 44px;
	flex: 1;
	gap: 8px;
	font-weight: 600;
	i:first-child { color: var(--MI_THEME-accent); }
	i:last-child { opacity: .65; }
}
.child .name { padding-inline-start: 20px; font-weight: normal; }
.icons {
	flex-wrap: wrap;
	button { height: 44px; width: 44px; font-size: 20px; border-radius: 10px; }
}
.icons button[aria-pressed=true], .row button:hover {
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
}
</style>
