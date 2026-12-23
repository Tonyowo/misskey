<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div>
	<Transition :name="prefer.s.animation ? '_transition_zoom' : ''" mode="out-in">
		<MkLoading v-if="fetching"/>
		<div v-else-if="stats != null" :class="$style.root">
			<div class="item _panel users">
				<div class="icon" aria-hidden="true"><i class="ti ti-users"></i></div>
				<div class="body">
					<div class="value">
						<MkNumber :value="stats.originalUsersCount"/>
						<MkNumberDiff v-if="usersComparedToThePrevDay != null" v-tooltip="i18n.ts.dayOverDayChanges" class="diff" :aria-label="i18n.ts.dayOverDayChanges" :value="usersComparedToThePrevDay">
							<template #before>Δ </template>
						</MkNumberDiff>
					</div>
					<div class="label">{{ i18n.ts.users }}</div>
				</div>
			</div>
			<div class="item _panel notes">
				<div class="icon" aria-hidden="true"><i class="ti ti-pencil"></i></div>
				<div class="body">
					<div class="value">
						<MkNumber :value="stats.originalNotesCount"/>
						<MkNumberDiff v-if="notesComparedToThePrevDay != null" v-tooltip="i18n.ts.dayOverDayChanges" class="diff" :aria-label="i18n.ts.dayOverDayChanges" :value="notesComparedToThePrevDay">
							<template #before>Δ </template>
						</MkNumberDiff>
					</div>
					<div class="label">{{ i18n.ts.notes }}</div>
				</div>
			</div>
			<div class="item _panel instances">
				<div class="icon" aria-hidden="true"><i class="ti ti-planet"></i></div>
				<div class="body">
					<div class="value">
						<MkNumber :value="stats.instances"/>
					</div>
					<div class="label">{{ i18n.ts._communityTools.servers }}</div>
				</div>
			</div>
			<div class="item _panel emojis">
				<div class="icon" aria-hidden="true"><i class="ti ti-icons"></i></div>
				<div class="body">
					<div class="value">
						<MkNumber :value="customEmojis.length"/>
					</div>
					<div class="label">{{ i18n.ts.customEmojis }}</div>
				</div>
			</div>
			<div class="item _panel online">
				<div class="icon" aria-hidden="true"><i class="ti ti-access-point"></i></div>
				<div class="body">
					<div class="value">
						<MkNumber v-if="onlineUsersCount != null" :value="onlineUsersCount"/>
						<span v-else>—</span>
					</div>
					<div class="label">{{ i18n.ts.online }}</div>
				</div>
			</div>
		</div>
		<MkError v-else @retry="load"/>
	</Transition>
</div>
</template>

<script lang="ts" setup>
import { onMounted, ref } from 'vue';
import * as Misskey from 'misskey-js';
import { misskeyApi, misskeyApiGet } from '@/utility/misskey-api.js';
import MkNumberDiff from '@/components/MkNumberDiff.vue';
import MkNumber from '@/components/MkNumber.vue';
import { i18n } from '@/i18n.js';
import { customEmojis } from '@/custom-emojis.js';
import { prefer } from '@/preferences.js';

const stats = ref<Misskey.entities.StatsResponse | null>(null);
const usersComparedToThePrevDay = ref<number | null>(null);
const notesComparedToThePrevDay = ref<number | null>(null);
const onlineUsersCount = ref<number | null>(null);
const fetching = ref(true);

async function load() {
	fetching.value = true;
	try {
		stats.value = await misskeyApi('stats', {});
	} catch {
		stats.value = null;
		return;
	} finally {
		fetching.value = false;
	}

	const snapshot = stats.value;
	if (snapshot == null) return;
	await Promise.allSettled([
		misskeyApiGet('get-online-users-count').then(res => {
			onlineUsersCount.value = res.count;
		}),
		misskeyApiGet('charts/users', { limit: 2, span: 'day' }).then(chart => {
			if (chart.local.total[1] != null) usersComparedToThePrevDay.value = snapshot.originalUsersCount - chart.local.total[1];
		}),
		misskeyApiGet('charts/notes', { limit: 2, span: 'day' }).then(chart => {
			if (chart.local.total[1] != null) notesComparedToThePrevDay.value = snapshot.originalNotesCount - chart.local.total[1];
		}),
	]);
}

onMounted(load);
</script>

<style lang="scss" module>
.root {
	display: grid;
	grid-template-columns: repeat(6, minmax(0, 1fr));
	gap: 8px;

	> :global(.item) {
		grid-column: span 2;
		padding: 12px 8px;
		text-align: center;
		background: var(--MI_THEME-bg);
		border-radius: 12px;
		overflow-wrap: anywhere;

		&:nth-last-child(-n+2) { grid-column: span 3; }
	}

	:global(.icon) {
		color: var(--MI_THEME-accent);
		font-size: 1.25rem;
		margin-bottom: 6px;
	}

	:global(.body) {
		display: flex;
		flex-direction: column-reverse;
		gap: 5px;
	}

	:global(.value) {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: center;
		gap: 4px;
		font-size: 1.25rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}

	:global(.label), :global(.diff) { font-size: .84rem; }
}

@container adminForm (min-width: 640px) {
	.root {
		grid-template-columns: repeat(5, minmax(0, 1fr));

		> :global(.item), > :global(.item):nth-last-child(-n+2) { grid-column: auto; }
	}
}
</style>
