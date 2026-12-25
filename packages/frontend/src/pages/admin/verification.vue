<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div class="_spacer _gaps" :class="$style.page">
		<section class="_panel _gaps_s" :class="$style.panel">
			<div :class="[$style.kinds, $style.legend]">
				<div v-for="type in kinds" :key="type"><MkVerification :kind="type" aria-hidden="true"/> {{ labels[type] }}</div>
				<div><MkVerification kind="staff" aria-hidden="true"/> {{ i18n.ts._team.title }}</div>
			</div>
			<small>{{ labels.help }}</small>
			<form :class="$style.search" @submit.prevent="search">
				<MkInput v-model="query" type="search" :disabled="locked" :maxLength="64"><template #label>{{ labels.search }}</template></MkInput>
				<MkButton rounded primary type="submit" :disabled="locked">{{ i18n.ts.search }}</MkButton>
			</form>
		</section>
		<header :class="$style.heading">
			<strong>{{ term ? i18n.ts.search + ' · @' + term : labels.list }}</strong>
			<button v-if="term" class="_textButton" :disabled="locked" @click="query = ''; search()">{{ labels.list }}</button>
		</header>
		<MkError v-if="failed" @retry="load"/>
		<MkLoading v-else-if="loading"/>
		<template v-else>
			<article v-for="user in rows" :key="user.id" class="_panel _gaps_s" :class="$style.panel">
				<div :class="$style.row">
					<MkAvatar :user="user" :class="$style.avatar"/>
					<div :class="$style.identity">
						<MkA :to="`/admin/user/${user.id}`" class="_nowrap"><strong><MkUserName :user="user"/></strong></MkA>
						<small class="_nowrap">@{{ user.username }}</small>
					</div>
					<small v-if="'isDeleted' in user && user.isDeleted">{{ i18n.ts.accountDeleted }}</small>
					<template v-else-if="user.isSuspended">
						<small>{{ i18n.ts.userSuspended }}</small>
						<button v-if="user.verification" class="_textButton" :disabled="locked" @click="save(user, true)">{{ labels.revoke }}</button>
					</template>
					<button v-else class="_button" :class="$style.action" :disabled="locked" @click="edit(user)">{{ user.verification ? labels.edit : labels.grant }}</button>
				</div>
				<div v-if="user.verification" :class="$style.badge"><MkVerification :kind="user.verification.kind"/> {{ labels[user.verification.kind] }} · {{ user.verification.description }}<span v-if="user.canPublishSubtitles"> · {{ i18n.ts._subtitles.permission }}</span></div>
				<form v-if="editing === user.id" class="_gaps_s" :class="$style.form" @submit.prevent="save(user)">
					<div :class="$style.kinds" role="group" :aria-label="labels.title">
						<button v-for="type in kinds" :key="type" type="button" class="_button" :disabled="busy" :aria-pressed="type === kind" @click="kind !== type && (grant = false); kind = type"><MkVerification :kind="type" aria-hidden="true"/> {{ labels[type] }}</button>
					</div>
					<MkInput v-model="description" :maxLength="60" :disabled="busy">
						<template #label>{{ labels.description }}</template>
						<template #caption>{{ labels.hint }}</template>
					</MkInput>
					<MkSwitch v-if="kind !== 'official'" v-model="grant" :ariaLabel="i18n.ts._subtitles.permission" :disabled="busy">
						{{ i18n.ts._subtitles.permission }}
						<template #caption>{{ i18n.ts._subtitles.help }}</template>
					</MkSwitch>
					<div class="_buttons">
						<MkButton rounded primary type="submit" :disabled="busy || !description.trim()">{{ i18n.ts.save }}</MkButton>
						<MkButton rounded :disabled="busy" @click="editing = ''">{{ i18n.ts.cancel }}</MkButton>
						<MkButton v-if="user.verification" rounded danger :disabled="busy" @click="save(user, true)">{{ labels.revoke }}</MkButton>
					</div>
				</form>
			</article>
			<small v-if="!rows.length">{{ i18n.ts.nothing }}</small>
			<div class="_buttons">
				<MkButton v-if="offset" rounded :disabled="locked" @click="move(-1)">{{ i18n.ts.goBack }}</MkButton>
				<MkButton v-if="more" rounded :disabled="locked" @click="move(1)">{{ i18n.ts.next }}</MkButton>
			</div>
		</template>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, onUnmounted, ref, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import MkButton from '@/components/MkButton.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkInput from '@/components/MkInput.vue';
import MkVerification from '@/components/MkVerification.vue';

const labels = i18n.ts._accountVerification;
const kinds = ['personal', 'organization', 'official'] as const;
const kind = ref<typeof kinds[number]>('personal');
const query = ref('');
const term = ref('');
const rows = shallowRef<entities.UserDetailed[]>([]);
const offset = ref(0);
const limit = 12;
const more = ref(false);
const editing = ref('');
const description = ref('');
const grant = ref(false);
const loading = ref(false);
const saving = ref(false);
const failed = ref(false);
const busy = computed(() => loading.value || saving.value);
const locked = computed(() => busy.value || !!editing.value);
let disposed = false;

function search() {
	if (locked.value) return;
	term.value = query.value.trim().replace(/^@/, '');
	offset.value = 0;
	void load();
}

function move(direction: number) {
	offset.value += direction * limit;
	void load();
}

async function load() {
	if (disposed || loading.value) return;
	loading.value = true;
	failed.value = false;
	editing.value = '';
	try {
		const users = await misskeyApi('admin/show-users', {
			origin: 'local', state: term.value ? 'all' : 'verified', username: term.value || undefined,
			limit: limit + 1, offset: offset.value, sort: '+createdAt',
		}, undefined, AbortSignal.timeout(15000));
		rows.value = users.slice(0, limit);
		more.value = users.length > limit;
	} catch {
		failed.value = true;
	} finally {
		loading.value = false;
	}
}

function edit(user: entities.UserDetailed) {
	editing.value = user.id;
	kind.value = user.verification?.kind ?? 'personal';
	grant.value = !!user.canPublishSubtitles;
	description.value = user.verification?.description ?? '';
}

async function save(user: entities.UserDetailed, revoke = false) {
	if (busy.value || (!revoke && !description.value.trim())) return;
	saving.value = true;
	try {
		const text = i18n.tsx._accountVerification.question({ user: user.username });
		const title = revoke ? labels.revoke : labels[kind.value] + ' · ' + description.value.trim();
		if ((await os.confirm({ type: 'warning', title, text })).canceled || disposed) return;
		try {
			await os.apiWithDialog('admin/update-verification', {
				userId: user.id, kind: revoke ? 'revoke' : kind.value, description: revoke ? '' : description.value.trim(),
				canPublishSubtitles: !revoke && kind.value !== 'official' && grant.value,
				revision: user.verificationRevision ?? null,
			}, undefined, { VERIFICATION_CHANGED: { text: labels.conflict } });
		} catch (error) {
			if ((error as { code?: string })?.code !== 'VERIFICATION_CHANGED') return;
		}
		await load();
	} finally {
		saving.value = false;
	}
}

void load();
onUnmounted(() => disposed = true);
definePage(() => ({ title: labels.title, icon: 'ti ti-circle-check' }));
</script>

<style lang="scss" module>
.page { --MI_SPACER-w: 740px; }
.panel { padding: clamp(14px, 3vw, 22px); overflow-wrap: anywhere; }
.heading, .row, .search { display: flex; align-items: center; gap: 12px; justify-content: space-between; }
.search { align-items: end; > :first-child { flex: 1; min-width: 0; } }
.kinds {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 8px;
	> * {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		padding: 12px 3px;
		border-radius: 12px;
		background: var(--MI_THEME-bg);
		font-weight: 600;
		svg { font-size: 21px; }
		&[aria-pressed=true] { box-shadow: inset 0 0 0 2px var(--MI_THEME-accent); }
	}
}
.legend {
	grid-template-columns: repeat(4, minmax(0, 1fr));
	> div { flex-direction: row; gap: 6px; }
	> div svg { font-size: 21px; }
}
.badge { overflow-wrap: anywhere; line-height: 1.6; }
.avatar { width: 48px; height: 48px; flex: none; }
.identity { flex: 1; min-width: 0; > * { display: block; } small { margin-top: 3px; } }
.action { background: var(--MI_THEME-accentedBg); color: var(--MI_THEME-accent); padding: 0 14px; min-height: 44px; border-radius: 24px; }
.form { border-top: 1px solid var(--MI_THEME-divider); padding-top: 12px; }
@media (max-width: 600px) {
	.kinds > * { flex-direction: column; font-size: .88rem; }
	.legend { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	.row { gap: 8px; }
	.action { font-size: .9rem; padding-inline: 10px; }
}
</style>
