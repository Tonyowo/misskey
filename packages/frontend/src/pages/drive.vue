<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader v-if="!iAmAdmin"><XMedia/></PageWithHeader>
<PageWithHeader v-else :actions="[{ icon: 'ti ti-dots', text: i18n.ts.more, handler: ev => drive?.showMenu(ev), disabled: !drive?.menuReady }]">
	<MkDrive ref="drive" :key="props.folder" standalone :initialFolder="props.folder" @navigate="navigate"/>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { useTemplateRef } from 'vue';
import { iAmAdmin } from '@/i.js';
import XMedia from './settings/drive-cleaner.vue';
import MkDrive from '@/components/MkDrive.vue';
import { i18n } from '@/i18n.js';
import { useRouter } from '@/router.js';
import { definePage } from '@/page.js';

const props = defineProps<{ folder?: string }>();

const drive = useTemplateRef('drive');
const router = useRouter();

function navigate(folder: string | null) {
	if (folder == null) {
		router.push('/my/drive');
	} else {
		router.push('/my/drive/folder/:folder', { params: { folder } });
	}
}

definePage(() => ({
	title: !iAmAdmin ? i18n.ts._mediaManager.media : props.folder ? i18n.ts.folder : i18n.ts._communityTools.drive,
	icon: 'ti ti-cloud',
}));
</script>
