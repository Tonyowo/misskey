<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader :actions="actions">
	<div class="_spacer" style="--MI_SPACER-w: 700px;">
		<MkDiscipline ref="panel" queue/>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { useTemplateRef } from 'vue';
import MkDiscipline from '@/components/MkDiscipline.vue';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';

const panel = useTemplateRef('panel');
const actions = [{ icon: 'ti ti-refresh', text: i18n.ts.reload, handler: () => panel.value?.refresh() }];

definePage(() => ({ title: i18n.ts._discipline.pending, icon: 'ti ti-checklist' }));
</script>
