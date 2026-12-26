<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section class="_gaps" :class="$style.root">
	<div v-if="userId && !reportId" :class="$style.line">
		<strong><i class="ti ti-checklist" aria-hidden="true"></i> {{ t.manage }}</strong>
		<div :class="$style.tools">
			<button v-if="ready && !failed && !active" class="_button" :class="$style.newAction" :aria-expanded="composing" :disabled="busy" @click="composing = !composing">
				<i class="ti" :class="composing ? 'ti-chevron-up' : 'ti-plus'" aria-hidden="true"></i>
				{{ composing ? i18n.ts.close : i18n.ts.createNew }}
			</button>
			<button class="_button" :aria-label="i18n.ts.reload" :disabled="busy" @click="load()"><i class="ti ti-refresh" aria-hidden="true"></i></button>
		</div>
	</div>
	<MkInfo v-if="queue">{{ t.reviewHint }}</MkInfo>
	<div v-if="userId && !reportId && composing && !failed && ready && !active" class="_gaps_s">
		<div class="_buttons">
			<button v-for="k in kinds" :key="k" class="_button" :class="$style.choice" :aria-pressed="kind === k" :disabled="busy" @click="kind = k">{{ t[k] }}</button>
		</div>
		<small>{{ kind === 'warn' ? t.warnHint : kind === 'mute' ? t.muteHint : t.freezeHint }}</small>
		<div v-if="kind !== 'warn'" class="_buttons">
			<button v-for="(n, i) in hours" :key="n" class="_button" :class="$style.choice" :aria-pressed="duration === n" :disabled="busy" @click="duration = n">{{ periods[i] }}</button>
		</div>
		<label class="_gaps_s">{{ t.reason }}
			<textarea v-model="reason" rows="3" maxlength="500" :disabled="busy" :placeholder="t.hint"></textarea>
		</label>
		<MkButton primary rounded :disabled="busy || !reason.trim()" @click="issue">{{ t.issue }}</MkButton>
	</div>
	<MkLoading v-if="!ready && !failed"/>
	<MkButton v-if="failed" rounded :disabled="busy" @click="load()">{{ i18n.ts.retry }}</MkButton>
	<MkResult v-else-if="queue && ready && !records.length" type="empty" :text="t.clear"/>
	<small v-else-if="ready && !records.length && !composing">{{ t.empty }}</small>
	<article v-for="item in records" :key="item.id" class="_gaps_s _panel">
		<div :class="$style.line">
			<strong>{{ label(item.kind) }}</strong>
			<span v-if="item.revokedAt">{{ t.revoked }}</span>
			<span v-else-if="item.expiresAt">{{ item.active && Date.parse(item.expiresAt) > now ? t.active : t.expired }}</span>
			<MkA v-if="queue" class="_link" :to="'/admin/user/' + item.userId">{{ i18n.ts._communityPanel.userActions }}</MkA>
		</div>
		<strong v-if="reportId && item.reportId === reportId">{{ t.linked }}</strong>
		<small><MkTime :time="item.createdAt" mode="detail"/></small>
		<p>{{ item.reason }}</p>
		<small v-if="item.expiresAt && !item.revokedAt">{{ t.ends }} · <MkTime :time="item.expiresAt" mode="detail"/></small>
		<template v-if="item.appeal">
			<strong>{{ t.appealText }}</strong>
			<p>{{ item.appeal }}</p>
			<small v-if="!item.decision && !item.revokedAt">{{ t.waiting }}</small>
			<template v-if="item.reply">
				<strong>{{ item.decision === 'accept' ? t.accept : t.uphold }}</strong>
				<small v-if="item.reviewedAt"><MkTime :time="item.reviewedAt" mode="detail"/></small>
				<p>{{ item.reply }}</p>
			</template>
		</template>
		<p v-if="item.withdrawal">{{ t.revoked }} · {{ item.withdrawal }}</p>
		<div v-if="selected !== item.id && (item.canReview || item.canRevoke || (personal && !item.appeal && !item.revokedAt))" class="_buttons">
			<MkButton v-if="personal" rounded :disabled="busy" @click="select(item, 'appeal')">{{ t.appeal }}</MkButton>
			<template v-if="item.canReview">
				<MkButton primary rounded :disabled="busy" @click="select(item, 'accept')">{{ t.accept }}</MkButton>
				<MkButton rounded :disabled="busy" @click="select(item, 'uphold')">{{ t.uphold }}</MkButton>
			</template>
			<MkButton v-else-if="item.canRevoke" rounded :disabled="busy" @click="select(item, 'revoke')">{{ t.revoke }}</MkButton>
		</div>
		<div v-if="selected === item.id && !item.revokedAt && (item.canReview || item.canRevoke || (personal && !item.appeal))" class="_gaps_s">
			<label class="_gaps_s">{{ action === 'appeal' ? t.appealText : t.reason }}
				<textarea v-model="response" rows="4" maxlength="500" :disabled="busy" :placeholder="action === 'appeal' ? t.appealHint : t.hint"></textarea>
			</label>
			<div class="_buttons">
				<MkButton primary rounded :disabled="busy || !response.trim()" @click="submit(item)">{{ t[action] }}</MkButton>
				<MkButton rounded :disabled="busy" @click="selected = null">{{ i18n.ts.cancel }}</MkButton>
			</div>
		</div>
	</article>
	<MkButton v-if="more" :disabled="busy" rounded @click="load(true)">{{ i18n.ts.loadMore }}</MkButton>
</section>
</template>

<script lang="ts" setup>
import { computed, onActivated, onDeactivated, onMounted, onUnmounted, ref } from 'vue';
import type { entities } from 'misskey-js';
import MkInfo from '@/components/MkInfo.vue';
import MkButton from '@/components/MkButton.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';

const props = defineProps<{ userId?: string; reportId?: string; account?: string; queue?: boolean }>();
const personal = computed(() => !props.userId && !props.queue);
type RecordItem = entities.IDisciplineResponse[number];
type Action = 'appeal' | 'revoke' | 'accept' | 'uphold';
const t = i18n.ts._discipline;
const kinds = ['warn', 'mute', 'freeze'] as const;
const hours = [1, 24, 72, 168];
const periods = [t.hour, t.day, t.threeDays, t.week];
const kind = ref<typeof kinds[number]>('warn');
const duration = ref(24);
const records = ref<RecordItem[]>([]);
const ready = ref(false);
const busy = ref(false);
const failed = ref(false);
const more = ref(false);
const selected = ref<string | null>(null);
const action = ref<Action>('appeal');
const reason = ref('');
const composing = ref(false);
const response = ref('');
const now = ref(Date.now());
const active = computed(() => records.value.some(r => r.active && r.expiresAt && Date.parse(r.expiresAt) > now.value));
const emit = defineEmits<{ status: [active: boolean, linked: boolean] }>();
let request: { key: string; id: string } | undefined;
let timer: number | undefined;
let inactive = false;

function label(k: string) {
	return k === 'mute' ? t.mute : k === 'freeze' ? t.freeze : t.warn;
}

async function load(append = false) {
	if (busy.value) return;
	busy.value = true;
	try {
		const untilId = append ? records.value.at(-1)?.id : undefined;
		const rows = personal.value ? await misskeyApi('i/discipline', { action: 'list', untilId })
			: await misskeyApi('admin/discipline', { action: props.queue ? 'pending' : 'list', userId: props.userId, untilId });
		records.value = append ? [...records.value, ...rows] : rows;
		more.value = rows.length === 20;
		ready.value = true;
		failed.value = false;
		now.value = Date.now();
		window.clearTimeout(timer);
		scheduleExpiry();
	} catch {
		failed.value = true;
	} finally {
		busy.value = false;
	}
}

function scheduleExpiry() {
	now.value = Date.now();
	if (props.reportId) emit('status', active.value, records.value.some(r => r.reportId === props.reportId && !r.revokedAt));
	const expiry = Math.min(...records.value.map(r => !r.revokedAt && r.expiresAt ? Date.parse(r.expiresAt) : 0).filter(n => n > now.value));
	if (Number.isFinite(expiry)) timer = window.setTimeout(scheduleExpiry, expiry - now.value + 100);
}

async function select(item: RecordItem, next: Action) {
	if (busy.value) return;
	if (selected.value && response.value.trim() && (selected.value !== item.id || action.value !== next)) {
		if ((await os.confirm({ type: 'warning', text: i18n.ts._imageEffector.discardChangesConfirm })).canceled) return;
		response.value = '';
	}
	if (selected.value !== item.id) response.value = '';
	action.value = next;
	selected.value = item.id;
}

async function save(title: string, detail: string, execute: () => Promise<unknown>) {
	if (busy.value || !detail) return;
	busy.value = true;
	try {
		if ((await os.confirm({ type: 'warning', title, text: detail })).canceled) return;
		await execute();
		os.success();
	} catch {
		await os.alert({ type: 'error', text: t.error });
		return;
	} finally {
		busy.value = false;
	}
	await load();
}

function issue() {
	const text = reason.value.trim();
	const params = { userId: props.userId, action: kind.value, hours: kind.value === 'warn' ? undefined : duration.value, reason: text };
	const key = JSON.stringify(params);
	if (request?.key !== key) request = { key, id: crypto.randomUUID() };
	const requestId = request.id;
	const period = params.hours ? periods[hours.indexOf(params.hours)] : '';
	return save([props.account, label(params.action), period].filter(Boolean).join(' · '), text, async () => {
		await misskeyApi('admin/discipline', { ...params, requestId });
		reason.value = '';
		composing.value = false;
		request = undefined;
	});
}

function submit(item: RecordItem) {
	const next = action.value;
	const data = { reason: response.value.trim(), recordId: item.id };
	return save(t[next] + ' · ' + label(item.kind), data.reason, async () => {
		if (next === 'appeal') await misskeyApi('i/discipline', { ...data, action: next });
		else await misskeyApi('admin/discipline', { ...data, action: next, userId: item.userId });
		selected.value = null;
		response.value = '';
	});
}

defineExpose({ refresh: () => load() });

onMounted(() => load());
onDeactivated(() => { inactive = true; });
onActivated(() => {
	if (inactive) void load();
	inactive = false;
});
onUnmounted(() => window.clearTimeout(timer));
</script>

<style lang="scss" module>
.root {
	line-height: 1.55;
	overflow-wrap: anywhere;

	article {
		padding: 16px;
		border: 1px solid var(--MI_THEME-divider);
		border-radius: var(--MI-radius);
	}

	p { margin: 0; white-space: pre-wrap; }
	small { color: var(--MI_THEME-fgTransparentWeak); }
	textarea {
		box-sizing: border-box;
		width: 100%;
		border-radius: 12px;
		border: 1px solid var(--MI_THEME-divider);
		padding: 12px;
		color: inherit;
		background: var(--MI_THEME-bg);
		font: inherit;
		resize: vertical;
		&:focus { outline: 2px solid var(--MI_THEME-accent); }
	}
}

.line {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	flex-wrap: wrap;
	i, span { color: var(--MI_THEME-accent); }
}

.tools {
	display: flex;
	align-items: center;
	gap: 8px;
	button { min-width: 40px; min-height: 40px; }
	.newAction {
		padding-inline: 12px;
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
		border-radius: 99px;
	}
}

.choice {
	border-radius: 999px;
	padding: 8px 14px;
	background: var(--MI_THEME-bg);
	&[aria-pressed=true] { background: var(--MI_THEME-accentedBg); color: var(--MI_THEME-accent); }
}
</style>
