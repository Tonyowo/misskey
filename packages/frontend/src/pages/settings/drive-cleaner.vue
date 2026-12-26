<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_spacer _gaps" :class="$style.media">
	<div class="_panel _gaps_s" :class="$style.summary">
		<strong><i class="ti ti-cloud" aria-hidden="true"></i> {{ i18n.ts._mediaManager.storage }}</strong>
		<small>{{ i18n.ts._mediaManager.description }}</small>
		<template v-if="!fetching && !failed">
			<progress v-if="capacity > 0" :value="usage" :max="capacity" :aria-label="i18n.ts._creator.used"></progress>
			<small>{{ formatDriveUsage(usage, capacity) }} · {{ formatUploadLimit($i.policies.maxFileSizeMb) }}</small>
		</template>
		<MkA to="/settings/drive">{{ i18n.ts.settings }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
	</div>
	<div :class="$style.filters" role="group" :aria-label="i18n.ts.type">
		<MkButton v-for="filter in filters" :key="filter.value" rounded full :primary="type === filter.value" :aria-pressed="type === filter.value" @click="type = filter.value">{{ filter.label }}</MkButton>
	</div>
	<MkSelect v-model="sortModeSelect" :items="sortModeSelectDef">
		<template #label>{{ i18n.ts.sort }}</template>
	</MkSelect>
	<MkInfo v-if="failed">{{ i18n.ts.error }} <button class="_textButton" @click="fetchDriveInfo">{{ i18n.ts.retry }}</button></MkInfo>
	<div v-if="!fetching">
		<MkPagination v-slot="{items}" :paginator="paginator">
			<div>
				<button
					v-for="file in items" :key="file.id"
					type="button" class="_button" :class="$style.row"
					@click="$event => onClick($event, file)"
					@contextmenu.stop="$event => onContextMenu($event, file)"
				>
					<div :class="$style.file">
						<div v-if="file.isSensitive" :class="$style.sensitive">{{ i18n.ts.sensitive }}</div>
						<MkDriveFileThumbnail :class="$style.fileThumbnail" :file="file" fit="cover"/>
						<div :class="$style.fileBody">
							<div :class="$style.name">
								{{ file.name }}
							</div>
							<div>
								<span style="margin-right: 1em;">{{ file.type }}</span>
								<span>{{ bytes(file.size) }}</span>
							</div>
							<div>
								<span><MkTime :time="file.createdAt" mode="absolute"/></span>
							</div>
							<div v-if="sortModeSelect === 'sizeDesc'">
								<div :class="$style.meter"><div :class="$style.meterValue" :style="genUsageBar(file.size)"></div></div>
							</div>
						</div>
						<i class="ti ti-chevron-right"></i>
					</div>
				</button>
			</div>
		</MkPagination>
	</div>
	<div v-else>
		<MkLoading/>
	</div>
</div>
</template>

<script setup lang="ts">
import * as Misskey from 'misskey-js';
import { computed, markRaw, ref } from 'vue';
import MkInfo from '@/components/MkInfo.vue';
import type { StyleValue } from 'vue';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import MkPagination from '@/components/MkPagination.vue';
import MkDriveFileThumbnail from '@/components/MkDriveFileThumbnail.vue';
import { i18n } from '@/i18n.js';
import bytes from '@/filters/bytes.js';
import { formatDriveUsage, formatUploadLimit } from '@/utility/drive-limits.js';
import { ensureSignin } from '@/i.js';
import { definePage } from '@/page.js';
import MkSelect from '@/components/MkSelect.vue';
import { useMkSelect } from '@/composables/use-mkselect.js';
import { useGlobalEvent } from '@/events.js';
import { getDriveFileMenu } from '@/utility/get-drive-file-menu.js';
import { Paginator } from '@/utility/paginator.js';

import MkButton from '@/components/MkButton.vue';

const $i = ensureSignin();
const filters = [{ value: '', label: i18n.ts.all }, { value: 'image/*', label: i18n.ts.image }, { value: 'video/*', label: i18n.ts.video }];
const type = ref('');
const capacity = ref(0);
const failed = ref(false);

const usage = ref<number>(0);
const fetching = ref(true);
const {
	model: sortModeSelect,
	def: sortModeSelectDef,
} = useMkSelect({
	items: [
		{ label: i18n.ts._drivecleaner.orderBySizeDesc, value: 'sizeDesc' },
		{ label: i18n.ts._order.oldest, value: 'createdAtAsc' },
	],
	initialValue: 'sizeDesc',
});

const paginator = markRaw(new Paginator('drive/files', {
	limit: 10,
	offsetMode: true,
	computedParams: computed<Misskey.entities.DriveFilesRequest>(() => ({
		sort: sortModeSelect.value === 'sizeDesc' ? '+size' : '-createdAt',
		type: type.value || undefined,
		allFolders: true,
	})),
}));

fetchDriveInfo();

function fetchDriveInfo(): void {
	fetching.value = true;
	failed.value = false;
	misskeyApi('drive').then(info => {
		usage.value = info.usage;
		capacity.value = info.capacity;
	}).catch(() => { failed.value = true; }).finally(() => {
		fetching.value = false;
	});
}

function genUsageBar(fsize: number): StyleValue {
	return {
		width: usage.value > 0 ? `${Math.min(100, fsize / usage.value * 100)}%` : '0%',
	};
}

function onClick(ev: PointerEvent, file: Misskey.entities.DriveFile) {
	os.popupMenu(getDriveFileMenu(file), (ev.currentTarget ?? ev.target ?? undefined) as HTMLElement | undefined);
}

function onContextMenu(ev: PointerEvent, file: Misskey.entities.DriveFile): void {
	os.contextMenu(getDriveFileMenu(file), ev);
}

useGlobalEvent('driveFilesDeleted', (files) => {
	usage.value = Math.max(0, usage.value - files.reduce((sum, file) => sum + file.size, 0));
	for (const f of files) {
		paginator.removeItem(f.id);
	}
});

definePage(() => ({
	title: i18n.ts._mediaManager.media,
	icon: 'ti ti-photo',
}));
</script>

<style lang="scss" module>
.media { max-width: 760px; margin: auto; padding-inline: 14px; }
.summary { padding: 16px; border: 1px solid var(--MI_THEME-divider); border-radius: 16px; }
.summary progress { width: 100%; accent-color: var(--MI_THEME-accent); }
.summary a, .summary i { color: var(--MI_THEME-accent); }
.filters {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	max-width: 360px;
	gap: 8px;
	> button {
		min-width: 0;
		min-height: 44px;
		padding-inline: 6px;
		overflow-wrap: anywhere;
	}
}
.row { display: block; width: 100%; }
.file {
	position: relative;
	display: flex;
	align-items: center;
	text-align: start;
	gap: 12px;
	padding-block: 14px;
	border-bottom: 1px solid var(--MI_THEME-divider);
}

.fileThumbnail {
	flex: none;
	width: 62px;
	height: 62px;
	border-radius: 12px;
	overflow: hidden;
}

.fileBody {
	min-width: 0;
	flex: 1;
	font-size: .83rem;
	line-height: 1.55;
	overflow-wrap: anywhere;
}
.name { font-size: 1rem; font-weight: 600; }
.sensitive {
	position: absolute;
	inset-inline-start: 0;
	z-index: 1;
	background: var(--MI_THEME-panel);
	padding: 4px;
	font-size: .75rem;
}
.meter {
	margin-top: 6px;
	height: 3px;
	border-radius: 4px;
	background: var(--MI_THEME-divider);
}
.meterValue { height: 100%; background: var(--MI_THEME-accent); }
</style>
