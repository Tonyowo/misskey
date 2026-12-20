<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps_s">
	<button class="_button" type="button" :class="$style.heading" :aria-expanded="open" @click="toggle">
		<i class="ti ti-history" aria-hidden="true"></i>
		{{ kp.voiceHistory }}
		<i :class="open ? 'ti ti-chevron-up' : 'ti ti-chevron-down'" aria-hidden="true"></i>
	</button>
	<template v-if="open">
		<p v-if="dirty" role="status">{{ kp.voiceUnsaved }}</p>
		<article v-for="entry in entries" :key="entry.version" :class="$style.entry" class="_gaps_s">
			<header :class="$style.meta">
				<strong :title="entry.editorId">@{{ entry.username }}</strong>
				<time :datetime="entry.createdAt">{{ dateFormat.format(new Date(entry.createdAt)) }}</time>
				<span>#{{ entry.version }}</span>
				<span v-if="entry.rollbackOf">{{ kp.voiceUndone }} #{{ entry.rollbackOf }}</span>
			</header>
			<div :class="$style.comparison">
				<div v-for="side in sides" :key="side" class="_gaps_s">
					<strong>{{ side === 'before' ? kp.voiceBefore : kp.voiceAfter }}</strong>
					<small>{{ !entry[side].manual ? kp.voiceBuiltin : entry[side].items.length ? kp.voiceManual : kp.voiceRaw }}</small>
					<template v-for="group in voiceEvidenceGroups({ voiceVerifications: entry[side].items }, true)" :key="group.edition">
						<div v-for="source in group.sources" :key="source.sourceUrl">
							{{ voiceEditionName(group.edition, kp, 'full') }} · {{ voiceEvidenceKindName(source.evidence, kp) }}
							<a class="_link" :href="source.sourceUrl" target="_blank" rel="noopener noreferrer">
								{{ voiceSourceName(source.source, kp) }} <i class="ti ti-external-link" aria-hidden="true"></i>
							</a>
							<small>{{ fmt.voiceEvidenceChecked({ date: source.checkedOn }) }}</small>
						</div>
					</template>
				</div>
			</div>
			<MkButton small rounded :disabled="busy || dirty" @click="emit('restore', entry.version)">
				<i class="ti ti-restore" aria-hidden="true"></i> {{ kp.voiceUndo }}
			</MkButton>
		</article>
		<MkLoading v-if="loading"/>
		<MkButton v-else-if="failed" small @click="load">{{ i18n.ts.retry }}</MkButton>
		<p v-else-if="!entries.length" role="status">{{ kp.voiceNoHistory }}</p>
		<MkButton v-else-if="more" full rounded @click="load">{{ i18n.ts.more }}</MkButton>
	</template>
</div>
</template>

<script lang="ts" setup>
import { ref, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import { versatileLang } from '@@/js/intl-const.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import MkButton from '@/components/MkButton.vue';
import { voiceEditionName, voiceEvidenceGroups, voiceEvidenceKindName, voiceSourceName } from '../kuping-voice.js';

const props = defineProps<{ workId: string; pair: string; busy: boolean; dirty: boolean }>();
const emit = defineEmits<{ restore: [version: number] }>();
const kp = i18n.ts._kuping;
const fmt = i18n.tsx._kuping;
const dateFormat = new Intl.DateTimeFormat(versatileLang, { dateStyle: 'medium', timeStyle: 'medium' });
const sides = ['before', 'after'] as const;
const entries = shallowRef<entities.AdminWorkVoiceHistoryResponse>([]);
const open = ref(false);
const loading = ref(false);
const more = ref(true);
const failed = ref(false);

function toggle() {
	open.value = !open.value;
	if (open.value && !entries.value.length && more.value) void load();
}

async function load() {
	if (loading.value) return;
	loading.value = true;
	failed.value = false;
	try {
		const page = await misskeyApi('admin/work-voice-history', {
			workId: props.workId, key: props.pair, beforeVersion: entries.value.at(-1)?.version, limit: 6,
		});
		more.value = page.length > 5;
		entries.value = [...entries.value, ...page.slice(0, 5)];
	} catch {
		failed.value = true;
	} finally {
		loading.value = false;
	}
}
</script>

<style lang="scss" module>
.heading {
	display: flex;
	align-items: center;
	gap: 8px;
	min-height: 44px;
	font-weight: 600;
	> i:last-child { margin-inline-start: auto; }
}

.entry {
	padding: 12px;
	border: 1px solid var(--MI_THEME-divider);
	border-radius: var(--MI-radius);
	overflow-wrap: anywhere;
}

.meta {
	display: flex;
	flex-wrap: wrap;
	gap: 4px 10px;
	font-size: .85em;
	time, span { color: var(--MI_THEME-fgTransparentWeak); }
}

.comparison {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
	gap: 12px;
	font-size: .9em;
	line-height: 1.5;

	> div {
		padding: 10px;
		border-radius: var(--MI-radius);
		background: var(--MI_THEME-bg);
	}
	> div:last-child { background: var(--MI_THEME-accentedBg); }
	a, small { display: block; }
}
</style>
