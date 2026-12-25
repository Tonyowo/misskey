<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<div :class="feed.bar">
			<button class="_button" :aria-label="i18n.ts.goBack" @click="back"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
			<strong>{{ heading }}</strong>
		</div>
	</template>
	<div :class="feed.feed">
		<MkError v-if="failed" @retry="load"/>
		<MkLoading v-else-if="loading"/>
		<div v-else-if="!subtitleId && !$i?.canPublishSubtitles" class="_panel" :class="$style.panel">{{ l.denied }}</div>
		<XList v-else-if="manage" :key="initialState" :drafts="initialState === 'draft'"/>
		<template v-else-if="work">
			<MkA class="_panel" :class="[$style.panel, $style.row]" :to="'/works/' + work.id">
				<XCover :work="work" :class="$style.cover"/>
				<div class="_gaps_s">
					<strong>{{ work.title }}</strong>
					<small>{{ [work.year || '', work.total ? i18n.tsx._kuping.episodes({ n: work.total }) : ''].filter(Boolean).join(' · ') }}</small>
				</div>
				<i class="ti ti-chevron-right" aria-hidden="true"></i>
			</MkA>
			<section v-if="subtitleId && row && entry" class="_panel _gaps" :class="$style.panel">
				<div :class="$style.row">
					<MkAvatar :user="row.user" :class="$style.avatar"/>
					<div class="_gaps_s">
						<strong><MkUserName :user="row.user"/></strong>
						<small><MkTime :time="entry.date"/> · {{ entry.version }}</small>
					</div>
					<MkA v-if="row.user.id === $i?.id && $i?.canPublishSubtitles" :to="'/works/subtitles/edit/' + row.id" :class="$style.link">{{ i18n.ts.edit }}</MkA>
				</div>
				<div :class="$style.tags"><span v-for="(tag, index) in [row.language, row.format, row.source]" :key="index">{{ tag }}</span></div>
				<strong>{{ l.episode }}</strong>
				<div :class="$style.episodes">
					<button v-for="item in sorted" :key="item.episode" class="_button" :aria-pressed="item === entry" @click="episode = item.episode">{{ label(item.episode) }}</button>
				</div>
				<div v-if="entry.note" class="_gaps_s">
					<strong>{{ l.note }}</strong>
					<div :class="$style.note">{{ entry.note }}</div>
				</div>
				<div :class="$style.actions">
					<a :class="$style.primary" :href="entry.url" target="_blank" rel="noopener noreferrer nofollow ugc">{{ l.get }} <i class="ti ti-external-link" aria-hidden="true"></i></a>
					<button class="_button" @click="share"><i class="ti ti-share" aria-hidden="true"></i> {{ l.share }}</button>
				</div>
				<small>{{ hostname }}</small>
			</section>
			<form v-else class="_panel _gaps" :class="$style.panel" @submit.prevent="save('public')">
				<fieldset :disabled="saving" class="_gaps">
					<div :class="$style.editionFields">
						<label v-for="key in fields" :key="key">{{ l[key] }}
							<input v-model="form[key]" required maxlength="32" :readonly="!!row && row.state !== 'draft'" :placeholder="examples[key]">
						</label>
					</div>
					<div v-if="row && row.state !== 'draft'" :class="$style.episodes">
						<button v-for="item in sorted" :key="item.episode" type="button" class="_button" :aria-pressed="item.episode === episode" @click="switchTo(item.episode)">{{ label(item.episode) }}</button>
						<button v-if="nextEpisode" type="button" class="_button" @click="switchTo(nextEpisode)">+ {{ l.add }}</button>
					</div>
					<div :class="$style.editionFields">
						<label>{{ l.episode }}
							<select :value="episode" required @change="changeEpisode">
								<option :value="0">{{ l.batch }}</option>
								<option v-for="n in choices" :key="n" :value="n">{{ label(n) }}</option>
							</select>
						</label>
						<label>{{ l.version }}<input v-model="version" maxlength="32" placeholder="v1"></label>
					</div>
					<label>{{ l.link }}<input v-model="link" :required="confirmed" type="url" maxlength="2048" pattern="https://.+" placeholder="https://"></label>
					<label>{{ l.note }}<textarea v-model="note" rows="3" maxlength="500"></textarea></label>
					<MkSwitch v-model="confirmed" :ariaLabel="l.rights">{{ l.rights }}</MkSwitch>
					<div :class="$style.actions">
						<button v-if="!row || row.state === 'draft'" type="button" class="_button" @click="save('draft')">{{ l.save }}</button>
						<button type="submit" class="_button" :class="$style.primary" :disabled="!confirmed || !link.trim()">{{ row?.state === 'hidden' ? l.restore : heading }}</button>
					</div>
				</fieldset>
			</form>
		</template>
		<div v-else class="_panel" :class="$style.panel">{{ l.missing }}</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import { url } from '@@/js/config.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import { definePage } from '@/page.js';
import { mainRouter, useRouter } from '@/router.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import * as os from '@/os.js';
import MkSwitch from '@/components/MkSwitch.vue';
import XCover from './kuping-cover.vue';
import XList from './kuping-subtitle-list.vue';
import feed from './community-feed.module.scss';

type Edition = entities.WorksSubtitlesResponse[number];
const props = defineProps<{ workId?: string; editionId?: string; subtitleId?: string; initialState?: string; selected?: string }>();
const l = i18n.ts._subtitles;
const router = useRouter();
const manage = computed(() => !props.workId && !props.editionId && !props.subtitleId);
const heading = computed(() => manage.value ? l.manage : props.subtitleId ? l.detail : props.editionId ? l.edit : l.publish);
const work = shallowRef<Edition['work']>();
const row = shallowRef<Edition>();
const sorted = computed(() => [...row.value?.entries ?? []].sort((a, b) => a.episode - b.episode));
const episode = ref(1);
const entry = computed(() => row.value?.entries.find(e => e.episode === episode.value));
const choices = computed(() => Math.min(99999, work.value?.total || Math.max(100, (sorted.value.at(-1)?.episode ?? 0) + 1)));
const hostname = computed(() => entry.value?.url ? new URL(entry.value.url).hostname : '');
const nextEpisode = computed(() => {
	const used = new Set(sorted.value.map(item => item.episode));
	for (let n = 1; n <= choices.value; n++) if (!used.has(n)) return n;
	return 0;
});
const fields = ['language', 'format', 'source'] as const;
const examples = { language: 'ZH / JA', format: 'ASS', source: 'WEB-DL' };
const form = reactive({ language: '', format: 'ASS', source: 'WEB-DL' });
const version = ref('');
const link = ref('');
const note = ref('');
const confirmed = ref(false);
const failed = ref(false);
const loading = ref(false);
const saving = ref(false);
let request: AbortController | undefined;

function label(n: number) {
	return n ? i18n.tsx._watchlist.episode({ n }) : l.batch;
}

function changeEpisode(event: Event) {
	const input = event.target as HTMLSelectElement;
	const n = Number(input.value);
	input.value = String(episode.value);
	void switchTo(n);
}

async function switchTo(n: number) {
	if (n === episode.value) return;
	if (!row.value || row.value.state === 'draft') {
		episode.value = n;
		return;
	}
	if ((link.value !== (entry.value?.url ?? '') || note.value !== (entry.value?.note ?? '') || version.value !== (entry.value?.version ?? 'v1')) &&
		(await os.confirm({ type: 'warning', text: i18n.ts._kuping.discardReview })).canceled) return;
	select(n);
}

function select(n: number) {
	episode.value = n;
	version.value = entry.value?.version ?? 'v1';
	link.value = entry.value?.url ?? '';
	note.value = entry.value?.note ?? '';
	confirmed.value = false;
}

async function load() {
	request?.abort();
	const current = request = new AbortController();
	loading.value = true;
	failed.value = false;
	work.value = undefined;
	row.value = undefined;
	try {
		if (manage.value || (!props.subtitleId && !$i?.canPublishSubtitles)) return;
		if (props.workId) {
			const result = await misskeyApi('works/show', { workId: props.workId }, undefined, current.signal);
			if (current.signal.aborted) return;
			work.value = result;
			Object.assign(form, examples, { language: '' });
			select(1);
		} else {
			const [result] = await misskeyApi('works/subtitles', { id: props.subtitleId ?? props.editionId, mine: !!props.editionId }, undefined, current.signal);
			if (!result || current.signal.aborted) return;
			row.value = result;
			work.value = result.work;
			for (const field of fields) form[field] = result[field];
			const selected = props.subtitleId && props.selected ? result.entries.find(item => item.episode === Number(props.selected)) : null;
			select(selected?.episode ?? result.entries[0].episode);
		}
	} catch {
		if (!current.signal.aborted) failed.value = true;
	} finally {
		if (!current.signal.aborted) loading.value = false;
	}
}

async function save(state: 'public' | 'draft') {
	if (!work.value || saving.value || (state === 'public' && !confirmed.value)) return;
	saving.value = true;
	const current = request;
	try {
		const result = await os.apiWithDialog('works/save-subtitle', {
			workId: work.value.id, id: row.value?.id, revision: row.value?.revision, ...form,
			state, episode: episode.value, note: note.value, version: version.value, url: link.value, confirmed: confirmed.value,
		}, undefined, {
			SUBTITLE_CONFLICT: { text: l.conflict }, SUBTITLE_DENIED: { text: l.denied }, INVALID_SUBTITLE: { text: l.invalid },
		});
		if (current?.signal.aborted) return;
		if (state === 'public') router.replace('/works/subtitles/:subtitleId', { params: { subtitleId: result.id } });
		else router.replace('/works/subtitles/manage', { query: { state: 'draft' } });
	} catch { /* apiWithDialog keeps the form intact on error. */ } finally {
		saving.value = false;
	}
}

function share() {
	if (!row.value) return;
	const r = row.value;
	void os.post({ initialText: '《' + r.work.title + '》' + l.title + ' · ' + label(episode.value) + ' · ' + r.language + ' · ' + r.source + '\n' + url + '/works/subtitles/' + r.id + '?episode=' + episode.value });
}

function back() {
	if (router === mainRouter && window.history.state?.fromApp) window.history.back();
	else if (work.value) router.replace('/works/:workId', { params: { workId: work.value.id } });
	else router.replace('/works');
}

watch(() => [props.workId, props.editionId, props.subtitleId, props.selected], load, { immediate: true });
onBeforeUnmount(() => request?.abort());
definePage(() => ({ title: heading.value, icon: 'ti ti-badge-cc' }));
</script>

<style lang="scss" module>
.panel {
	padding: clamp(16px, 4vw, 26px);
	overflow-wrap: anywhere;
	small { opacity: .75; }
	fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
	label { display: grid; align-content: start; gap: 8px; min-width: 0; font-size: .95em; }
	label > input, select, textarea {
		border: 1px solid var(--MI_THEME-divider);
		padding: 11px; min-width: 0; box-sizing: border-box; width: 100%;
		border-radius: 12px; background: var(--MI_THEME-bg); color: inherit; font: inherit;
		&:focus { outline: 2px solid var(--MI_THEME-accent); }
		&:read-only:not(select) { opacity: .8; }
	}
}
.row {
	display: flex;
	align-items: center;
	gap: 14px;
	> i, .link { margin-left: auto; }
}
.link { color: var(--MI_THEME-accent); }
.cover { width: 58px; flex: none; }
.avatar.avatar { width: 44px; height: 44px; flex: none; }
.tags, .episodes, .actions {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	align-items: center;
	> * { padding: 0 12px; display: flex; align-items: center; justify-content: center; min-height: 40px; gap: 6px; background: var(--MI_THEME-bg); border-radius: 10px; }
	> [aria-pressed=true] { background: var(--MI_THEME-accentedBg); color: var(--MI_THEME-accent); font-weight: 600; }
}
.tags span { min-height: 30px; font-size: .9em; }
.episodes { max-height: 188px; overflow-y: auto; }
.actions {
	> * { flex: 1 auto; border-radius: 30px; min-height: 44px; }
	.primary { background: var(--MI_THEME-accent); color: var(--MI_THEME-fgOnAccent); font-weight: 600; }
	button:disabled { opacity: .5; }
}
.editionFields {
	display: grid;
	gap: 12px;
	grid-template-columns: repeat(auto-fit, minmax(min(116px, 100%), 1fr));
	@media (max-width: 450px) {
		grid-template-columns: 1fr 1fr;
		> label:nth-child(3) { grid-column: 1 / -1; }
		input, select { font-size: 16px; }
	}
}
.note { white-space: pre-wrap; line-height: 1.7; }
</style>
