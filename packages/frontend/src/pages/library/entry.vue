<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="layout.row" :data-scroll-anchor="note.id">
	<MkA :to="target" :class="layout.link">
		<MkDriveFileThumbnail v-if="file" :file="file" :class="$style.thumb" fit="cover"/>
		<span v-else :class="$style.thumb"><i class="ti" :class="visible ? 'ti-file-text' : 'ti-eye-off'" aria-hidden="true"></i></span>
		<div :class="$style.text">
			<strong class="_nowrap">{{ visible ? note.text?.trim() || i18n.ts.note : i18n.ts.clickToShow }}</strong>
			<div class="_nowrap">
				<MkUserName v-if="visible" :user="source.user"/>
				<template v-if="time">{{ visible ? ' · ' : '' }}<time :title="dateString(time)">{{ timeLabel(time) }}</time></template>
			</div>
		</div>
		<i v-if="!$slots.default" class="ti ti-chevron-right" aria-hidden="true"></i>
	</MkA>
	<slot/>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import type { entities } from 'misskey-js';
import layout from './library.module.scss';
import { canPreview, previewFile } from './preview.js';
import { timeLabel } from './dates.js';
import { notePage } from '@@/js/note.js';
import { i18n } from '@/i18n.js';
import { dateString } from '@/filters/date.js';
import { replyLocation } from '@/utility/community-content.js';
import MkDriveFileThumbnail from '@/components/MkDriveFileThumbnail.vue';

const props = defineProps<{ note: entities.Note; time?: string; comment?: boolean }>();
const visible = computed(() => canPreview(props.note));
const source = computed(() => props.comment && props.note.reply && canPreview(props.note.reply) ? props.note.reply : props.note);
const file = computed(() => visible.value ? previewFile(source.value) : undefined);
const target = computed(() => props.comment && props.note.replyId && source.value !== props.note
	? replyLocation(props.note.replyId, props.note.id) : notePage(props.note));
</script>

<style lang="scss" module>
.thumb {
	flex: none;
	width: 53px;
	height: 53px;
	border-radius: 12px;
	overflow: clip;
	background: var(--MI_THEME-bg);
	display: grid;
	place-items: center;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	font-size: 22px;
}

.text {
	flex: 1;
	min-width: 0;

	strong { display: block; font-weight: 600; }
	div { margin-top: 6px; color: var(--MI_THEME-muted, var(--MI_THEME-fg)); font-size: .93rem; }
}
</style>
