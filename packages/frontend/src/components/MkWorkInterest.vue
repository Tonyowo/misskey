<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<button v-if="$i && catalogueCategory(work.category, work.parent)" type="button" class="_button" :class="[$style.action, { [$style.saved]: status }]"
	data-note-click-ignore :disabled="savingWorks.has(work.id)" :aria-busy="savingWorks.has(work.id)"
	:aria-label="work.title + ' · ' + label + (status ? ' · ' + kp.detailTitle : '')" :title="status ? kp.detailTitle : kp.privateShelf"
	@click.stop.prevent="add" @keydown.stop>
	<i class="ti" :class="status ? 'ti-check' : 'ti-plus'" aria-hidden="true"></i>
	<span>{{ label }}</span>
</button>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { useRouter } from '@/router.js';
import { toast } from '@/utility/feedback.js';
import { journalLabels } from '@/utility/work-journal.js';
import { catalogueCategory } from '@/utility/interest-directory.js';
import { addToInterests, loadRecentInterests, savingWorks, workStatuses } from '@/composables/use-work-interest.js';

const props = defineProps<{ work: { id: string; title: string; category: string; parent?: string } }>();
const router = useRouter();
const kp = i18n.ts._kuping;
const status = computed(() => workStatuses.get(props.work.id));
const label = computed(() => journalLabels(props.work.category, props.work.parent)[status.value ?? 'want']);

onMounted(() => {
	if ($i && catalogueCategory(props.work.category, props.work.parent)) void loadRecentInterests();
});

async function add() {
	const id = props.work.id;
	if (status.value) {
		router.push('/works/:workId', { params: { workId: id } });
		return;
	}
	try {
		const result = await addToInterests(id);
		if (!result) return;
		toast(result === 'added' ? i18n.ts.saved : label.value, { label: kp.library, run: () => router.push('/works/library') }, 'work-status');
	} catch {
		toast(i18n.ts.tryAgain);
	}
}
</script>

<style lang="scss" module>
.action {
	display: inline-flex;
	justify-content: center;
	align-items: center;
	gap: 4px;
	max-width: 100%;
	min-height: 36px;
	padding: 5px 10px;
	box-sizing: border-box;
	border-radius: 20px;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	font-size: 13px;
	line-height: 1.25;
	font-weight: 600;
	overflow-wrap: anywhere;
	&:disabled { opacity: .6; }
	&:hover { background: color-mix(in srgb, var(--MI_THEME-accent) 18%, var(--MI_THEME-panel)); }
	&.saved { background: var(--MI_THEME-buttonBg); color: var(--MI_THEME-fg); }
	i { color: inherit; }
	@media (pointer: coarse) { min-height: 42px; padding-inline: 6px; }
}
</style>
