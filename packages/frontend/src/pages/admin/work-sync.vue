<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkFolder>
	<template #icon><i class="ti ti-refresh" aria-hidden="true"></i></template>
	<template #label>{{ kp.sync }}</template>
	<div class="_gaps">
		<MkInfo>{{ kp.notice }}</MkInfo>
		<MkError v-if="failed" @retry="load()"/>
		<section v-for="row in rows" :key="row.provider" class="_gaps_s" :class="$style.source">
			<MkSwitch v-model="row.enabled" :disabled="busy">
				<template #label>{{ row.provider === 'bangumi' ? 'Bangumi' : 'NeoDB' }}</template>
				<template #caption>{{ row.provider === 'bangumi' ? kp.calendar : kp.rotate }}</template>
			</MkSwitch>
			<template v-if="row.enabled">
				<small v-if="row.provider === 'bangumi'">{{ kp.episodeSync }}</small>
				<MkInput v-if="row.provider === 'neodb'" v-model="row.keywords" :maxLength="240" :disabled="busy"><template #label>{{ kp.terms }}</template></MkInput>
				<MkInput v-model="row.hours" type="number" :min="1" :max="168" :disabled="busy"><template #label>{{ kp.hours }}</template></MkInput>
				<small v-if="row.nextRun">
					<template v-if="Date.parse(row.nextRun) > Date.now()">{{ kp.next }} · <MkTime :time="row.nextRun" mode="absolute"/></template>
					<template v-else>{{ i18n.ts.processing }}</template>
				</small>
			</template>
			<MkSwitch v-model="row.onDemand" :disabled="busy">
				<template #label>{{ kp.onDemand }}</template>
				<template #caption>{{ kp.demandHint }}</template>
			</MkSwitch>
			<div class="_buttons">
				<MkButton rounded :primary="row.enabled || row.onDemand" :disabled="busy || ((row.enabled || row.onDemand) && !valid(row))" @click="save(row)">{{ row.enabled ? kp.start : i18n.ts.save }}</MkButton>
				<MkButton rounded :disabled="busy" @click="load(row.provider)"><i class="ti ti-refresh" aria-hidden="true"></i> {{ i18n.ts.reload }}</MkButton>
			</div>
			<div v-if="row.history.length" :class="$style.history">
				<small v-for="log in row.history" :key="log.at">
					<MkTime :time="log.at" mode="absolute"/>
					<span>{{ i18n.tsx._kuping.stats({ a: log.added, u: log.updated, s: log.skipped, f: log.failed }) }}</span>
					<span v-if="row.provider === 'bangumi' && log.schedules != null">{{ i18n.tsx._kuping.episodeStats({ n: log.schedules, f: log.scheduleFailed ?? 0 }) }}</span>
				</small>
			</div>
		</section>
	</div>
</MkFolder>
</template>

<script lang="ts" setup>
import { workCategories } from '@/utility/interest-directory.js';
import { ref } from 'vue';
import type { entities } from 'misskey-js';
import type { Category } from '@/utility/interest-directory.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import * as os from '@/os.js';
import MkButton from '@/components/MkButton.vue';
import MkFolder from '@/components/MkFolder.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkInput from '@/components/MkInput.vue';
import MkSwitch from '@/components/MkSwitch.vue';

type Row = entities.AdminWorkSyncResponse[number];
const props = defineProps<{ categories: Category[] }>();
const kp = i18n.ts._kuping;
const rows = ref<Row[]>([]);
const busy = ref(false);
const failed = ref(false);

function valid(row: Row) {
	const supported = row.provider === 'bangumi' && row.enabled ? ['anime'] : workCategories[row.provider];
	if (!props.categories.some(c => supported.includes(c.id) && !c.hidden && (!c.parent || props.categories.some(root => root.id === c.parent && !root.hidden)))) return false;
	return !row.enabled || Number.isInteger(row.hours) && row.hours >= 1 && row.hours <= 168 && (row.provider !== 'neodb' || /[^,，\s]/.test(row.keywords));
}

async function load(provider?: string) {
	busy.value = true;
	try {
		const data = await misskeyApi('admin/work-sync', {});
		rows.value = data.map(row => provider && row.provider !== provider ? rows.value.find(old => old.provider === row.provider) ?? row : row);
		failed.value = false;
	} catch {
		failed.value = true;
	} finally {
		busy.value = false;
	}
}

async function save(row: Row) {
	busy.value = true;
	try {
		await os.apiWithDialog('admin/update-work-sync', {
			provider: row.provider, onDemand: row.onDemand, enabled: row.enabled, hours: Number.isInteger(row.hours) && row.hours >= 1 && row.hours <= 168 ? row.hours : 6, keywords: row.keywords,
		});
	} catch {
		// apiWithDialog already shows the error. Restore the persisted toggle.
	} finally {
		await load(row.provider);
	}
}

void load();
</script>

<style lang="scss" module>
.source + .source {
	border-top: 1px solid var(--MI_THEME-divider);
	padding-top: 16px;
}

.history {
	max-height: 10em;
	overflow: auto;
	background: var(--MI_THEME-bg);
	border-radius: 10px;
	padding: 8px 12px;
	font-variant-numeric: tabular-nums;

	> small {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 2px 12px;
		padding-block: 5px;
		line-height: 1.5;

		+ small {
			border-top: 1px solid var(--MI_THEME-divider);
		}
	}
}
</style>
