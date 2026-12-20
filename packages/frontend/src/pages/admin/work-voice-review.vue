<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps">
	<MkInfo>{{ kp.voiceReviewHelp }}</MkInfo>
	<p v-if="failed" role="alert">{{ kp.stale }}</p>
	<MkLoading v-else-if="!detail"/>
	<p v-else-if="!pairs.length">{{ kp.voiceNoActors }}</p>
	<template v-else>
		<label class="_gaps_s">
			{{ kp.voicePair }}
			<select v-model="selected" :class="$style.select" :disabled="busy || dirty || !!initialPair">
				<option v-for="pair in pairs" :key="pair.key" :value="pair.key">{{ pair.label }}</option>
			</select>
		</label>
		<div v-if="current" :class="$style.preview">
			<XFace :role="current.role" variant="portrait" :class="$style.portrait"/>
			<XFace :role="current.actor"/>
			<div>
				<strong>{{ current.label }}</strong>
				<XCreditSource :actors="[current.actor]" compact/>
			</div>
		</div>
		<div v-for="(item, index) in draft" :key="index" class="_gaps_s" :class="$style.record">
			<select v-model="item.edition" :aria-label="kp.voiceReview + ' · ' + (index + 1)" :class="$style.select" :disabled="busy">
				<option v-for="edition in VOICE_EDITIONS" :key="edition" :value="edition">{{ voiceEditionName(edition, kp, 'full') }}</option>
			</select>
			<select v-model="item.evidence" :aria-label="kp.voiceEditionEvidence" :class="$style.select" :disabled="busy">
				<option v-for="kind in kinds" :key="kind" :value="kind">{{ voiceEvidenceKindName(kind, kp) }}</option>
			</select>
			<select v-if="suggestions(item).length" :value="''" :aria-label="kp.voiceReuse" :class="$style.select" :disabled="busy" @change="reuse(item, $event)">
				<option value="">{{ kp.voiceReuse }}</option>
				<option v-for="url in suggestions(item)" :key="url" :value="url">{{ url }}</option>
			</select>
			<MkInput v-model="item.sourceUrl" type="url" :maxLength="500" :disabled="busy">
				<template #label>{{ kp.voiceProof }}</template>
				<template #caption>{{ kp.voiceSupportedSites }} · {{ sites(item.evidence) }}</template>
			</MkInput>
			<div class="_buttons">
				<MkButton small :disabled="busy" @click="draft.splice(index, 1)">{{ i18n.ts.remove }}</MkButton>
				<a v-if="validSource(item)" :href="item.sourceUrl" class="_link" target="_blank" rel="noopener noreferrer">
					{{ kp.voiceOpen }} <i class="ti ti-external-link" aria-hidden="true"></i>
				</a>
			</div>
		</div>
		<p v-if="invalid" role="alert">{{ kp.voiceBadLink }}</p>
		<div class="_buttons">
			<MkButton :disabled="busy || draft.length >= 15" @click="add">{{ kp.voiceAdd }}</MkButton>
			<MkButton v-if="current?.manual" :disabled="busy" @click="save(true)">{{ kp.voiceReset }}</MkButton>
			<MkButton primary :disabled="busy || !canSave" @click="save(false)">{{ draft.length ? i18n.ts.save : kp.voiceRaw }}</MkButton>
		</div>
		<XVoiceHistory v-if="current" :key="current.key" :workId="row.work.id" :pair="current.key" :busy="busy" :dirty="dirty" @restore="save(false, $event)"/>
	</template>
	<MkButton :disabled="busy" @click="emit('cancel')">{{ i18n.ts.cancel }}</MkButton>
</div>
</template>

<script lang="ts" setup>
import { computed, ref, shallowRef, watch } from 'vue';
import { voicePublishers, voiceSourceFor } from 'misskey-js/work-voice-sources.js';
import type { entities } from 'misskey-js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import * as os from '@/os.js';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import MkInfo from '@/components/MkInfo.vue';
import XVoiceHistory from './work-voice-history.vue';
import XFace from '../kuping-face.vue';
import XCreditSource from '../kuping-credit-source.vue';
import { VOICE_EDITIONS, voiceEditionName, voiceEvidenceGroups, voiceEvidenceKindName } from '../kuping-voice.js';

type Row = entities.AdminWorkLinksResponse[number];
type Items = NonNullable<entities.AdminUpdateWorkRequest['voice']>['items'];
const props = defineProps<{ row: Row; initialPair?: string }>();
const emit = defineEmits<{ cancel: []; saved: [] }>();
const kp = i18n.ts._kuping;
const kinds = ['distributor', 'studio', 'official-cast', 'agency-profile', 'cast-report', 'platform-cast-list', 'secondary-compilation', 'source-needed'] as const;
const detail = shallowRef<Row>();
const failed = ref(false);
const busy = ref(false);
const selected = ref('');
const draft = ref<Items>([]);
const pairs = computed(() => {
	const subject = detail.value?.work.sourceUrl?.split('/').at(-1);
	return detail.value?.voiceCast?.flatMap(role => role.actors.map(actor => {
		const key = [subject, role.id, actor.id].join(':');
		const manual = detail.value?.reviewedActors?.includes(key);
		const label = [role.name, actor.name, actor.creditType, manual ? kp.voiceManual : ''].filter(Boolean).join(' · ');
		return { key, label, manual, role, actor };
	})) ?? [];
});
const current = computed(() => pairs.value.find(pair => pair.key === selected.value));
const original = computed<Items>(() => voiceEvidenceGroups(current.value?.actor ?? {}, true).flatMap(group =>
	group.sources.map(source => ({ edition: group.edition, evidence: source.evidence, sourceUrl: source.sourceUrl }))));
watch(original, items => {
	draft.value = items.map(item => ({ ...item }));
});
const dirty = computed(() => JSON.stringify(draft.value) !== JSON.stringify(original.value));

function validSource(item: Items[number]) {
	return voiceSourceFor(item.edition, item.evidence, item.sourceUrl, current.value?.key.split(':')[0], current.value?.actor.id);
}

const invalid = computed(() => draft.value.some(({ edition, evidence, sourceUrl }, index) => {
	if (draft.value.slice(0, index).some(other => other.edition === edition && other.sourceUrl === sourceUrl)) return true;
	return !validSource({ edition, evidence, sourceUrl });
}));

function sites(kind: Items[number]['evidence']) {
	if (kind === 'platform-cast-list') return kp.voiceEvidenceBilibili + ' · www.bilibili.com/bangumi/media/md…';
	if (kind === 'secondary-compilation' || kind === 'source-needed') return kp.voiceEvidenceWikipedia + ' · zh.wikipedia.org/wiki/…';
	return voicePublishers.filter(publisher => publisher.kind === kind)
		.map(publisher => publisher.name === publisher.host ? publisher.host : publisher.name + ' (' + publisher.host + ')').join(' · ');
}

const sourceOptions = computed(() => {
	const options = new Map<string, Set<string>>();
	for (const pair of pairs.value) {
		for (const group of voiceEvidenceGroups(pair.actor)) {
			for (const source of group.sources) {
				const key = group.edition + ':' + source.evidence;
				const urls = options.get(key) ?? new Set<string>();
				urls.add(source.sourceUrl);
				options.set(key, urls);
			}
		}
	}
	return options;
});

function suggestions(item: Items[number]) {
	const urls = sourceOptions.value.get(item.edition + ':' + item.evidence);
	return urls ? [...urls].filter(url => validSource({ ...item, sourceUrl: url }) && !draft.value.some(row => row.edition === item.edition && row.sourceUrl === url)) : [];
}

function reuse(item: Items[number], event: Event) {
	const select = event.target as HTMLSelectElement;
	if (select.value) item.sourceUrl = select.value;
	select.value = '';
}

const canSave = computed(() => !invalid.value && (dirty.value || (!current.value?.manual && !draft.value.length)));

void misskeyApi('admin/work-links', { state: props.row.state, voiceWorkId: props.row.work.id }).then(rows => {
	detail.value = rows[0];
	if (!detail.value) failed.value = true;
	selected.value = props.initialPair ?? pairs.value[0]?.key ?? '';
	if (props.initialPair && !current.value) failed.value = true;
}).catch(() => {
	failed.value = true;
});

function add() {
	draft.value.push({ edition: 'ja-JP', evidence: 'source-needed', sourceUrl: '' });
}

async function save(reset: boolean, rollbackOf?: number) {
	const pair = current.value;
	if (!pair || !detail.value || busy.value || (rollbackOf ? dirty.value : !reset && !canSave.value)) return;
	busy.value = true;
	try {
		if (rollbackOf) {
			const { canceled } = await os.confirm({
				type: 'warning', plainText: true, title: kp.voiceUndo + ' #' + rollbackOf,
				text: [props.row.work.title, pair.label, kp.voiceConfirm].join('\n'), okText: kp.voiceUndo,
			});
			if (canceled) return;
		} else if (reset || !draft.value.length) {
			const action = reset ? kp.voiceReset : kp.voiceRaw;
			if ((await os.confirm({ type: 'warning', plainText: true, text: pair.label, okText: action, title: action })).canceled) return;
		}
		const primary = !reset && !rollbackOf ? draft.value.filter(item => voicePublishers.some(p => p.kind === item.evidence)) : [];
		if (primary.length) {
			const { canceled } = await os.confirm({
				type: 'question', plainText: true, title: kp.voiceReview, okText: i18n.ts.save,
				text: [props.row.work.title, pair.label, ...primary.map(item => voiceEditionName(item.edition, kp, 'full') + ' · ' + new URL(item.sourceUrl).hostname), kp.voiceCheckCast].join('\n'),
			});
			if (canceled) return;
		}
		await misskeyApi('admin/update-work', {
			workId: props.row.work.id, revision: detail.value.revision,
			voice: { roleId: pair.role.id, actorId: pair.actor.id, reset, items: reset || rollbackOf ? [] : draft.value, ...(rollbackOf ? { rollbackOf } : {}), ...(primary.length ? { castChecked: true } : {}) },
		});
		os.success();
		emit('saved');
	} catch (error) {
		const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
		await os.alert({ type: 'error', text: code === 'WORK_CHANGED' ? kp.stale : code === 'INVALID_WORK_METADATA' ? kp.voiceBadLink : i18n.ts.tryAgain });
	} finally {
		busy.value = false;
	}
}
</script>

<style lang="scss" module>
.preview {
	display: flex;
	align-items: center;
	gap: 10px;
	flex-wrap: wrap;
	overflow-wrap: anywhere;

	> div { flex: 1 1 140px; min-width: 0; }
	.portrait { height: 78px; }
}

.select {
	box-sizing: border-box;
	width: 100%;
	min-width: 0;
	padding: 10px;
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 8px;
}

.record {
	padding: 12px;
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 10px;
}
</style>
