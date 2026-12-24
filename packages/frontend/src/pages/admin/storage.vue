<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div class="_spacer _gaps" :class="$style.page">
		<div class="_buttons" :class="$style.actions">
			<MkButton primary rounded :disabled="busy" @click="load(true)"><i class="ti ti-refresh" aria-hidden="true"></i> {{ i18n.ts.reload }}</MkButton>
			<MkA class="_link" to="/admin/files">{{ i18n.ts.files }}</MkA>
			<MkA class="_link" to="/admin/object-storage">{{ i18n.ts.objectStorage }}</MkA>
		</div>
		<MkLoading v-if="busy"/>
		<MkInfo v-if="error" warn>{{ i18n.ts.error }}</MkInfo>
		<template v-if="data">
			<section class="_panel _gaps_s" :class="$style.card">
				<strong>{{ data.mode === 'local' ? i18n.ts.local : data.mode }}</strong>
				<template v-if="data.mode !== 'local'">
					<MkInfo v-if="data.failed" warn>{{ t.unavailable }}</MkInfo>
					<template v-if="data.snapshot">
						<span>{{ t.bucket }}</span>
						<b>{{ (data.snapshot.bytes / 1e9).toLocaleString(undefined, { maximumFractionDigits: 6 }) }} GB</b>
						<span>{{ t.objects }} · {{ data.snapshot.objects.toLocaleString() }}</span>
						<small>{{ new Date(data.snapshot.measured).toLocaleString() }}</small>
					</template>
					<small>{{ t.note }}</small>
				</template>
				<div>{{ t.logical }} · {{ bytes(data.logical, 1) }}</div>
				<div>{{ t.retained }} · {{ data.retained.toLocaleString() }}</div>
			</section>
			<section class="_panel _gaps_s" :class="$style.card">
				<strong>{{ t.report }}</strong>
				<small>{{ t.reportHint }}</small>
				<div class="_buttons">
					<MkButton rounded :disabled="scanning" @click="scan()">{{ t.scan }}</MkButton>
					<MkButton v-if="report?.next" rounded :disabled="scanning" @click="scan(report.next)">{{ i18n.ts.next }}</MkButton>
				</div>
				<MkLoading v-if="scanning"/>
				<MkInfo v-if="scanFailed" warn>{{ i18n.ts.error }}</MkInfo>
				<small v-if="report && !report.rows.length">{{ i18n.ts.nothing }}</small>
				<div v-for="row in report?.rows" :key="row.id" :class="$style.row">
					<div><MkA :to="'/admin/file/' + row.id">{{ row.id }}</MkA><small>{{ row.type }} · {{ bytes(row.size, 1) }}</small></div>
					<span>{{ row.referenced ? t.linked : t.unknown }}</span>
				</div>
			</section>
			<small>{{ t.recent }}</small>
			<section v-for="key in sections" :key="key" class="_panel _gaps_s" :class="$style.card">
				<strong>{{ t[key] }} <span v-if="key === 'pending'">· {{ data.pendingCount }}</span></strong>
				<small v-if="!data[key].length">{{ i18n.ts.nothing }}</small>
				<div v-for="row in data[key]" :key="row.id" :class="$style.row">
					<div>
						<MkA v-if="key === 'pending'" :to="'/admin/file/' + row.id">{{ row.id }}</MkA>
						<span v-else>{{ row.id }}</span>
						<small>{{ new Date(row.time).toLocaleString() }} · {{ key === 'pending' ? bytes(row.amount, 1) : t.objects + ' ' + row.amount }}</small>
					</div>
					<MkButton v-if="key === 'pending'" rounded :disabled="busy" @click="keep(row.id)">{{ t.protect }}</MkButton>
				</div>
			</section>
		</template>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { ref, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import * as os from '@/os.js';
import bytes from '@/filters/bytes.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const t = i18n.ts._mediaManager;
const sections = ['pending', 'queued', 'history'] as const;
const data = shallowRef<entities.AdminDriveStorageResponse>();
const busy = ref(false);
const error = ref(false);

const report = shallowRef<entities.AdminDriveMediaReportResponse>();
const scanning = ref(false);
const scanFailed = ref(false);

async function scan(untilId?: string) {
	if (scanning.value) return;
	scanning.value = true;
	scanFailed.value = false;
	try {
		report.value = await misskeyApi('admin/drive/media-report', { untilId });
	} catch {
		scanFailed.value = true;
	} finally {
		scanning.value = false;
	}
}

async function load(refresh = false, keepId?: string) {
	if (busy.value) return;
	busy.value = true;
	error.value = false;
	try {
		data.value = await misskeyApi('admin/drive/storage', { refresh, keepId });
	} catch {
		error.value = true;
		if (keepId) {
			data.value = await misskeyApi('admin/drive/storage', {}).catch(() => undefined);
		}
	} finally {
		busy.value = false;
	}
}

async function keep(id: string) {
	if (!(await os.confirm({ type: 'question', text: t.confirm + ' ' + id })).canceled) await load(false, id);
}

void load();
definePage(() => ({ title: t.storage, icon: 'ti ti-server' }));
</script>

<style lang="scss" module>
.page { max-width: 760px; margin: auto; padding-inline: 14px; }
.actions { align-items: center; }
.card { padding: 18px; border: 1px solid var(--MI_THEME-divider); border-radius: 16px; }
.card b { font-size: 1.6em; color: var(--MI_THEME-accent); }
.row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding-top: 12px; border-top: 1px solid var(--MI_THEME-divider); overflow-wrap: anywhere; }
.row small { display: block; margin-top: 4px; }
.row a { color: var(--MI_THEME-accent); }
</style>
