<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<header :class="$style.root">
	<div :class="$style.identity">
		<div :class="$style.displayName">
			<div v-if="mock" :class="$style.name">
				<MkUserName :user="note.user"/>
			</div>
			<MkA v-else v-user-preview="note.user.id" :class="$style.name" :to="userPage(note.user)">
				<MkUserName :user="note.user"/>
			</MkA>
			<span v-if="isPostAuthor" :class="$style.author">{{ i18n.ts._community.author }}</span>
			<div v-if="note.user.isBot" :class="$style.isBot">bot</div>
		</div>
		<div v-if="!comment || note.user.host" :class="$style.username"><MkAcct :user="note.user"/></div>
	</div>
	<slot name="replyTarget"/>
	<div :class="$style.info">
		<div v-if="mock">
			<MkTime :time="note.createdAt" mode="post"/>
		</div>
		<MkA v-else :to="noteUrl ?? notePage(note)">
			<MkTime :time="note.createdAt" mode="post"/>
		</MkA>
		<span v-if="isEdited" :class="$style.edited">{{ i18n.ts.edited }}</span>
		<span v-if="note.visibility !== 'public'" style="margin-left: 0.5em;" :title="audienceLabel(note.privateAudience ?? note.visibility)">
			<i class="ti" :class="audienceIcon[note.privateAudience ?? note.visibility]" :aria-label="audienceLabel(note.privateAudience ?? note.visibility)"></i>
		</span>
		<span v-if="!note.privateAudience && note.localOnly && instance.federation !== 'none'" style="margin-left: 0.5em;" :title="i18n.ts._visibility['disableFederation']"><i class="ti ti-rocket-off"></i></span>
		<span v-if="note.channel" style="margin-left: 0.5em;" :title="note.channel.name"><i class="ti ti-device-tv"></i></span>
	</div>
	<slot name="actions"></slot>
</header>
</template>

<script lang="ts" setup>
import { computed, inject } from 'vue';
import * as Misskey from 'misskey-js';
import { instance } from '@/instance.js';
import { audienceLabel, audienceIcon } from '@/utility/audience-label.js';
import { i18n } from '@/i18n.js';
import { notePage } from '@@/js/note.js';
import { userPage } from '@@/js/user.js';
import { DI } from '@/di.js';

const props = defineProps<{
	note: Misskey.entities.Note;
	isPostAuthor?: boolean;
	comment?: boolean;
	noteUrl?: string;
}>();

const mock = inject(DI.mock, false);
const isEdited = computed(() => props.note.updatedAt != null && props.note.updatedAt !== props.note.createdAt);
</script>

<style lang="scss" module>
.root {
	display: flex;
	align-items: center;
	white-space: nowrap;
}

.identity {
	min-width: 0;
	margin-inline-end: .5em;
	line-height: 1.35;
}

.displayName {
	display: flex;
	align-items: center;
}

.author {
	flex-shrink: 0;
	margin-inline: 4px;
	padding: 1px 5px;
	border-radius: 5px;
	font-size: 0.78em;
	color: var(--MI_THEME-accent);
	background: color-mix(in srgb, var(--MI_THEME-accent) 12%, transparent);
}

.name {
	flex-shrink: 1;
	display: block;
	padding: 0;
	overflow: hidden;
	font-size: 1em;
	font-weight: var(--note-name-weight, bold);
	text-decoration: none;
	text-overflow: ellipsis;

	&:hover {
		text-decoration: underline;
	}
}

.isBot {
	flex-shrink: 0;
	align-self: center;
	margin-inline-start: .4em;
	padding: 1px 6px;
	font-size: 80%;
	border: solid 0.5px var(--MI_THEME-divider);
	border-radius: 3px;
}

.username, .info {
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
}

.username {
	font-size: var(--note-account-size, .85em);
	white-space: normal;
	overflow-wrap: anywhere;
}

.info {
	flex-shrink: 0;
	max-width: 55%;
	white-space: normal;
	text-align: end;
	overflow-wrap: anywhere;
	margin-left: auto;
	font-size: 0.9em;
}

.edited {
	white-space: nowrap;
	margin-left: 0.5em;
	opacity: 0.7;
}
</style>
