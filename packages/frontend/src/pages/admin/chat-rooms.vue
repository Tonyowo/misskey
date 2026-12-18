<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div v-if="iAmModerator" class="_spacer _gaps" :class="$style.page" style="--MI_SPACER-w: 900px;">
		<form :class="$style.row" @submit.prevent="search">
			<input v-model="query" type="search" maxlength="100" :placeholder="t.search" :aria-label="t.search">
			<button class="_button" :disabled="busy" type="submit"><i class="ti ti-search"></i> {{ i18n.ts.search }}</button>
		</form>
		<div :class="$style.row">
			<small>{{ t.audit }}</small>
			<MkA class="_link" to="/admin/abuses">{{ i18n.ts.abuseReports }}</MkA>
		</div>
		<MkLoading v-if="busy && !rows.length"/>
		<button v-if="failed" class="_button" :disabled="busy" @click="loadRooms(false)">{{ i18n.ts.error }} · {{ i18n.ts.retry }}</button>
		<MkInfo v-else-if="!busy && !rows.length">{{ i18n.ts.nothing }}</MkInfo>
		<section v-for="row in rows" :key="row.room.id" class="_panel _gaps_s" :class="$style.card">
			<h3><i class="ti ti-users-group"></i> {{ row.room.name }}</h3>
			<div :class="$style.row">
				<MkAvatar :user="row.room.owner" style="width: 28px; height: 28px;"/>
				<MkA class="_link" :to="'/admin/user/' + row.room.ownerId">@{{ row.room.owner.username }}</MkA>
				<small>{{ i18n.ts.members }} · {{ row.room.memberCount }}</small>
			</div>
			<small :class="$style.row">
				<span>{{ i18n.ts.createdAt }} <MkTime :time="row.room.createdAt" mode="detail"/></span>
				<span>{{ t.recent }} <MkTime v-if="row.lastActivity" :time="row.lastActivity"/><template v-else>{{ t.noActivity }}</template></span>
			</small>
			<MkInfo v-if="row.room.isPaused" warn>{{ t.paused }}</MkInfo>
			<div v-for="member in row.staffMutes" :key="member.userId" :class="$style.row">
				@{{ member.username }}
				<button class="_button" :disabled="busy" @click="act(row, 'unmute', member)">{{ t.unmute }}</button>
			</div>
			<div :class="$style.row">
				<button class="_button" :disabled="busy" :aria-expanded="active === row.room.id" @click="toggle(row)">{{ active === row.room.id ? i18n.ts.close : t.review }}</button>
				<button class="_button" :disabled="busy" @click="act(row, row.room.isPaused ? 'resume' : 'pause')">{{ row.room.isPaused ? t.resume : t.pause }}</button>
				<button v-if="row.room.isPaused" class="_button" :class="$style.danger" :disabled="busy" @click="dissolve(row)">{{ t.dissolve }}</button>
			</div>
			<template v-if="active === row.room.id">
				<article v-for="m in messages" :key="m.id" class="_gaps_s">
					<div :class="$style.row">
						<b>@{{ m.fromUser.username }}</b>
						<small><MkTime :time="m.createdAt" mode="detail"/></small>
					</div>
					<small v-if="m.type === 'system'">{{ i18n.ts.system }}</small>
					<div v-if="m.text" :class="$style.body">{{ m.text }}</div>
					<a v-if="m.file" class="_link" :href="m.file.url" target="_blank" rel="noopener noreferrer">{{ i18n.ts.file }} · {{ m.file.name }}</a>
					<div v-if="m.type === 'message'" :class="$style.row">
						<button v-if="m.fromUserId !== row.room.ownerId && !row.staffMutes.some(u => u.userId === m.fromUserId)" class="_button" :disabled="busy" @click="act(row, 'mute', { userId: m.fromUserId, username: m.fromUser.username })">{{ t.mute }}</button>
						<button class="_button" :class="$style.danger" :disabled="busy" @click="act(row, 'remove', undefined, m.id)">{{ t.remove }}</button>
					</div>
				</article>
				<MkLoading v-if="busy"/>
				<button v-else-if="reviewFailed || moreMessages" class="_button" @click="review(row)">{{ reviewFailed ? i18n.ts.retry : i18n.ts.loadMore }}</button>
				<small v-else-if="!messages.length">{{ i18n.ts.nothing }}</small>
			</template>
		</section>
		<button v-if="more && !failed" class="_button" :disabled="busy" @click="loadRooms(true)">{{ i18n.ts.loadMore }}</button>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { ref } from 'vue';
import type { Endpoints } from 'misskey-js';
import MkInfo from '@/components/MkInfo.vue';
import { i18n } from '@/i18n.js';
import { iAmModerator } from '@/i.js';
import * as os from '@/os.js';
import { definePage } from '@/page.js';
import { misskeyApi } from '@/utility/misskey-api.js';

type Row = Endpoints['admin/chat-rooms']['res'][number];
type Action = Endpoints['admin/moderate-chat-room']['req']['action'];
const t = i18n.ts._roomModeration;
const query = ref('');
let filter = '';
const rows = ref<Row[]>([]);
const messages = ref<Endpoints['admin/chat-room-messages']['res']>([]);
const active = ref<string | null>(null);
const more = ref(false);
const moreMessages = ref(false);
const busy = ref(false);
const failed = ref(false);
const reviewFailed = ref(false);

function search() {
	if (busy.value) return;
	filter = query.value.trim();
	void loadRooms(false);
}

async function loadRooms(append: boolean) {
	if (busy.value) return;
	busy.value = true;
	failed.value = false;
	if (!append) {
		active.value = null;
		messages.value = [];
		rows.value = [];
	}
	try {
		const page = await misskeyApi('admin/chat-rooms', { query: filter, untilId: rows.value.at(-1)?.room.id, limit: 20 });
		rows.value.push(...page);
		more.value = page.length === 20;
	} catch {
		failed.value = true;
	} finally {
		busy.value = false;
	}
}

function toggle(row: Row) {
	messages.value = [];
	active.value = active.value === row.room.id ? null : row.room.id;
	if (active.value) void review(row);
}

async function review(row: Row) {
	busy.value = true;
	reviewFailed.value = false;
	try {
		const page = await misskeyApi('admin/chat-room-messages', { roomId: row.room.id, untilId: messages.value.at(-1)?.id, limit: 30 });
		messages.value.push(...page);
		moreMessages.value = page.length === 30;
	} catch {
		reviewFailed.value = true;
	} finally {
		busy.value = false;
	}
}

async function act(row: Row, action: Action, member?: Row['staffMutes'][number], messageId?: string) {
	if (busy.value) return;
	busy.value = true;
	try {
		const { canceled, result } = await os.inputText({
			title: t[action] + ' · ' + (member ? '@' + member.username : row.room.name),
			text: t.reason, minLength: 1, maxLength: 300,
		});
		if (canceled || !result?.trim()) return;
		await os.apiWithDialog('admin/moderate-chat-room', {
			roomId: row.room.id, action, reason: result.trim(), userId: member?.userId, messageId,
		});
		if (action === 'pause' || action === 'resume') row.room.isPaused = action === 'pause';
		if (action === 'remove') messages.value = messages.value.filter(m => m.id !== messageId);
		if (action === 'mute' && member) row.staffMutes.push(member);
		if (action === 'unmute') row.staffMutes = row.staffMutes.filter(u => u.userId !== member?.userId);
	} finally {
		busy.value = false;
	}
}

async function dissolve(row: Row) {
	if (busy.value) return;
	busy.value = true;
	try {
		const { canceled, result } = await os.inputText({ title: t.dissolve, text: t.confirm, placeholder: row.room.name });
		if (canceled) return;
		if (result !== row.room.name) return os.alert({ type: 'error', title: t.confirm });
		await os.apiWithDialog('chat/rooms/delete', { roomId: row.room.id });
		rows.value = rows.value.filter(r => r.room.id !== row.room.id);
		if (active.value === row.room.id) toggle(row);
	} finally {
		busy.value = false;
	}
}

if (iAmModerator) search();
definePage(() => ({ title: t.title, icon: 'ti ti-messages' }));
</script>

<style lang="scss" module>
.page {
	overflow-wrap: anywhere;

	button, input {
		min-height: 44px;
		box-sizing: border-box;
		border-radius: 12px;
		padding: 0 14px;
	}

	button {
		color: var(--MI_THEME-accent);
		background: var(--MI_THEME-accentedBg);
		font-weight: 600;

		&:hover { background: var(--MI_THEME-buttonHoverBg); }
		&:disabled { opacity: .55; }
		&.danger { color: var(--MI_THEME-error); background: transparent; }
	}

	input {
		flex: 1;
		min-width: 0;
		font: inherit;
		color: inherit;
		border: 1px solid var(--MI_THEME-divider);
		background: var(--MI_THEME-panel);
	}

	small { color: var(--MI_THEME-fgTransparentWeak, var(--MI_THEME-fg)); }
}

.card {
	padding: clamp(14px, 3vw, 22px);
	h3 { margin: 0; font-size: 1.08em; }
	article { border-top: 1px solid var(--MI_THEME-divider); padding-top: 14px; }
}

.row {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px 12px;
}

.body { white-space: pre-wrap; }
</style>
