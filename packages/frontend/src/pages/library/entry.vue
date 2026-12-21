<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="layout.row" :data-scroll-anchor="note.id">
	<MkA :to="target" :class="layout.link">
		<MkDriveFileThumbnail v-if="file" :file="file" :class="$style.thumb" fit="cover"/>
		<MkAvatar v-else-if="visible" :user="source.user" :class="$style.avatar" :link="false"/>
		<span v-else :class="$style.thumb"><i class="ti ti-eye-off" aria-hidden="true"></i></span>
		<div :class="$style.text">
			<strong>{{ visible ? summary : i18n.ts.clickToShow }}</strong>
			<div class="_nowrap">
				<template v-if="visible && own"><i class="ti" :class="audienceIcon[audience]" aria-hidden="true"></i> {{ audienceLabel(audience) }}</template>
				<template v-else-if="visible">
					<template v-if="comment && source !== note">{{ i18n.ts.reply }} </template>
					<MkUserName :user="source.user"/>
				</template>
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
import { audienceIcon, audienceLabel } from '@/utility/audience-label.js';
import { dateString } from '@/filters/date.js';
import { replyLocation } from '@/utility/community-content.js';
import MkDriveFileThumbnail from '@/components/MkDriveFileThumbnail.vue';

const props = defineProps<{ note: entities.Note; time?: string; comment?: boolean; own?: boolean }>();
const summary = computed(() => {
	const text = props.note.text?.replace(/\s+/gu, ' ').trim();
	if (text) return text;
	if (props.note.files?.length) return props.note.files.some(f => /^(image|video)\//.test(f.type)) ? i18n.ts._communityLibrary.withMedia : i18n.ts.withFiles;
	if (props.note.renoteId) return i18n.ts.renote;
	return props.note.poll ? i18n.ts.poll : i18n.ts.note;
});
const audience = computed(() => props.note.privateAudience ?? props.note.visibility);
const visible = computed(() => canPreview(props.note));
const source = computed(() => props.comment && props.note.reply && canPreview(props.note.reply) ? props.note.reply : props.note);
const file = computed(() => visible.value ? previewFile(source.value) : undefined);
const target = computed(() => props.note.replyId && props.note.reply && canPreview(props.note.reply)
	? replyLocation(props.note.replyId, props.note.id) : notePage(props.note));
</script>

<style lang="scss" module>
.avatar { flex: none; width: 44px; height: 44px; margin-inline: 4px; }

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

	strong { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; white-space: normal; line-height: 1.45; font-weight: 600; }
	div { margin-top: 6px; color: var(--MI_THEME-muted, var(--MI_THEME-fg)); font-size: .93rem; }
}
</style>
