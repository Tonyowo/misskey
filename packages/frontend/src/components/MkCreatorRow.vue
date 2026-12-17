<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="[$style.row, { [$style.compact]: compact }]">
	<MkAvatar :user="item.user" :class="$style.avatar"/>
	<div :class="$style.body">
		<MkA class="_nowrap" :class="$style.name" :to="userPage(item.user)" :title="'@' + item.user.username"><MkUserName :user="item.user"/></MkA>
		<MkA v-if="item.note && item.tag" :class="$style.work" :to="notePage(item.note)" :title="reason">
			<span class="_nowrap"><i class="ti ti-pencil" aria-hidden="true"></i> {{ reason }}</span>
			<span v-if="!compact" class="_nowrap" :class="$style.preview">
				<template v-if="warning">{{ i18n.ts._watchlist.ahead }}</template>
				<template v-else>{{ getNoteSummary(item.note, { showFiles: !item.note.text }).replace(/\s+/g, ' ') }}</template>
			</span>
		</MkA>
		<span v-else-if="item.tag" class="_nowrap" :class="$style.detail">{{ reason }}</span>
		<span v-else class="_nowrap" :class="$style.detail"><MkAcct :user="item.user"/> · {{ i18n.ts._communityGrowth.activeCreator }}</span>
	</div>
	<MkFollowButton :user="item.user" suggested :full="!compact"/>
</div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { entities } from 'misskey-js';
import { notePage } from '@@/js/note.js';
import { userPage } from '@@/js/user.js';
import MkFollowButton from '@/components/MkFollowButton.vue';
import { useNoteCapture } from '@/composables/use-note-capture.js';
import { useEpisodeWarning } from '@/composables/use-watchlist.js';
import { i18n } from '@/i18n.js';
import { getNoteSummary } from '@/utility/get-note-summary.js';

const props = defineProps<{ item: entities.UsersDiscoveryResponse[number]; compact?: boolean }>();
const warning = useEpisodeWarning(() => props.item.note?.tags, ref(false));
const reason = computed(() => {
	const tag = props.item.tag ?? '';
	return props.item.note ? i18n.tsx._communityGrowth.creatorPost({ tag }) : i18n.tsx._communityGrowth.creatorProfile({ tag });
});
if (props.item.note) useNoteCapture({ note: props.item.note, parentNote: null, forceCapture: true }).subscribe();
</script>

<style lang="scss" module>
.row {
	display: flex;
	align-items: center;
	min-width: 0;
	gap: 12px;
	min-height: 74px;
	line-height: 1.55;

	& + & {
		border-top: 1px solid var(--MI_THEME-divider);
	}
}

.avatar {
	flex: none;
	width: 44px;
	height: 44px;
}

.body {
	flex: 1;
	min-width: 0;
	padding-block: 8px;
}

.name, .work, .detail, .work > span {
	display: block;
}

.name {
	font-size: 14px;
	font-weight: 600;
}

.work, .detail {
	font-size: 13px;
}

.work {
	min-width: 0;
	color: var(--MI_THEME-brand, var(--MI_THEME-accent));
}

.detail, .preview {
	white-space: nowrap;
	text-overflow: ellipsis;
	overflow: hidden;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
}

.compact {
	min-height: 60px;

	& + & {
		border-top: 0;
	}

	.avatar {
		width: 38px;
		height: 38px;
	}

	.work, .detail {
		font-size: 12px;
	}
}
</style>
