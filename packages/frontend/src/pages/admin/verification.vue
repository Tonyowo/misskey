<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div v-if="!iAmAdmin" class="_spacer">{{ i18n.ts.permissionDeniedErrorDescription }}</div>
	<div v-else class="_spacer _gaps" :class="$style.page">
		<header v-if="userId != null" :class="$style.heading">
			<MkA v-if="rows.length" class="_link" :to="`/admin/user/${rows[0].id}`"><i class="ti ti-chevron-left" aria-hidden="true"></i> {{ i18n.ts._communityPanel.userActions }}</MkA>
			<MkA class="_link" to="/admin/verification">{{ labels.list }}</MkA>
		</header>
		<section v-else class="_panel _gaps_s" :class="$style.panel">
			<div :class="$style.kinds">
				<div v-for="type in kinds" :key="type"><MkVerification :kind="type" aria-hidden="true"/> {{ labels[type] }}</div>
			</div>
			<small>{{ labels.help }}</small>
			<form :class="$style.search" @submit.prevent="search">
				<MkInput v-model="query" :ariaLabel="labels.search" type="search" :disabled="locked" :maxLength="64"><template #label>{{ labels.search }}</template></MkInput>
				<MkButton rounded primary type="submit" :disabled="locked">{{ i18n.ts.search }}</MkButton>
			</form>
		</section>
		<header v-if="userId == null" :class="$style.heading">
			<strong>{{ term ? i18n.ts.search + ' · @' + term : labels.list }}</strong>
			<button v-if="term" class="_textButton" :disabled="locked" @click="query = ''; search()">{{ labels.list }}</button>
		</header>
		<MkError v-if="failed" @retry="load(true)"/>
		<MkLoading v-else-if="loading"/>
		<template v-else>
			<article v-for="user in rows" :key="user.id" class="_panel _gaps_s" :class="$style.panel">
				<div :class="$style.row">
					<MkAvatar :user="user" :class="$style.avatar"/>
					<div :class="$style.identity">
						<MkA :to="`/admin/user/${user.id}`" class="_nowrap"><strong><MkUserName :user="user"/></strong></MkA>
						<small class="_nowrap">@{{ user.username }}</small>
					</div>
					<small v-if="user.username.includes('.')">{{ i18n.ts.isSystemAccount }}</small>
					<small v-else-if="'isDeleted' in user && user.isDeleted">{{ i18n.ts.accountDeleted }}</small>
					<template v-else-if="user.isSuspended">
						<small>{{ i18n.ts.userSuspended }}</small>
						<button v-if="user.verification" class="_textButton" :disabled="locked" @click="save(user, true)">{{ labels.revoke }}</button>
					</template>
					<button v-else-if="editing !== user.id" class="_button" :class="$style.action" :disabled="locked" @click="edit(user)">{{ user.verification ? labels.edit : labels.grant }}</button>
				</div>
				<div v-if="user.verification && editing !== user.id" :class="$style.badge">
					<span><MkVerification :kind="user.verification.kind"/> {{ labels[user.verification.kind] }} ·</span>
					<span :class="$style.identities">{{ displayVerification(user.verification.kind, user.verification.description) }}</span>
					<span v-if="user.canPublishSubtitles">· {{ i18n.ts._subtitles.permission }}</span>
				</div>
				<form v-if="editing === user.id" class="_gaps_s" :class="$style.form" @submit.prevent="save(user)">
					<small v-if="userId != null">{{ labels.help }}</small>
					<div :class="$style.kinds" role="group" :aria-label="labels.title">
						<button v-for="type in kinds" :key="type" type="button" class="_button" :disabled="busy" :aria-pressed="type === kind" @click="selectKind(user, type)"><MkVerification :kind="type" aria-hidden="true"/> {{ labels[type] }}</button>
					</div>
					<MkTextarea v-if="kind === 'personal'" v-model="description" :class="$style.description" :ariaLabel="labels.description" :disabled="busy">
						<template #label>{{ labels.description }}</template>
						<template #caption>{{ labels.identityHint }} {{ labels.hint }} <span :class="{ [$style.exceeded]: tooLong }">{{ descriptionLength }} / 60</span></template>
					</MkTextarea>
					<MkInput v-else v-model="description" :ariaLabel="labels.description" :maxLength="60" :disabled="busy">
						<template #label>{{ labels.description }}</template>
						<template #caption>{{ labels.hint }}</template>
					</MkInput>
					<MkSwitch v-if="kind !== 'official'" v-model="grant" :ariaLabel="i18n.ts._subtitles.permission" :disabled="busy">
						{{ i18n.ts._subtitles.permission }}
						<template #caption>{{ i18n.ts._subtitles.help }}</template>
					</MkSwitch>
					<div class="_buttons" :class="$style.buttons">
						<MkButton rounded primary type="submit" :disabled="busy || !encoded || tooLong || unchanged(user)">{{ i18n.ts.save }}</MkButton>
						<MkButton rounded :disabled="busy" @click="editing = ''">{{ i18n.ts.cancel }}</MkButton>
						<MkButton v-if="user.verification" rounded danger :disabled="busy" @click="save(user, true)">{{ labels.revoke }}</MkButton>
					</div>
				</form>
			</article>
			<small v-if="!rows.length">{{ userId != null ? labels.conflict : i18n.ts.nothing }}</small>
			<div class="_buttons">
				<MkButton v-if="offset" rounded :disabled="locked" @click="move(-1)">{{ i18n.ts.goBack }}</MkButton>
				<MkButton v-if="more" rounded :disabled="locked" @click="move(1)">{{ i18n.ts.next }}</MkButton>
			</div>
		</template>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, onActivated, onDeactivated, onUnmounted, ref, shallowRef } from 'vue';
import type { entities } from 'misskey-js';
import { iAmAdmin } from '@/i.js';
import { i18n } from '@/i18n.js';
import { displayVerification, encodeVerification } from '@/utility/verification-description.js';
import { definePage } from '@/page.js';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import MkButton from '@/components/MkButton.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import MkInput from '@/components/MkInput.vue';
import MkVerification from '@/components/MkVerification.vue';

const props = defineProps<{ userId?: string }>();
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
const encoded = computed(() => encodeVerification(description.value));
const descriptionLength = computed(() => Array.from(encoded.value).length);
const tooLong = computed(() => descriptionLength.value > 60);
const grant = ref(false);
const loading = ref(false);
const saving = ref(false);
const failed = ref(false);
const busy = computed(() => loading.value || saving.value);
const locked = computed(() => busy.value || !!editing.value);
let session = 0;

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

async function load(openEditor = false) {
	if (!iAmAdmin || loading.value) return;
	const current = session;
	loading.value = true;
	failed.value = false;
	editing.value = '';
	try {
		if (props.userId != null) {
			// Use an exact ID without recording a profile visit or falling back to a prefix search.
			const [user] = await misskeyApi('users/show', { userIds: [props.userId] }, undefined, AbortSignal.timeout(15000));
			if (current !== session) return;
			rows.value = user?.id === props.userId && user.host == null ? [user] : [];
			if (openEditor && rows.value.length) edit(user);
			return;
		}

		const users = await misskeyApi('admin/show-users', {
			origin: 'local', state: term.value ? 'all' : 'verified', username: term.value || undefined,
			limit: limit + 1, offset: offset.value, sort: '+createdAt',
		}, undefined, AbortSignal.timeout(15000));
		if (current !== session) return;
		rows.value = users.slice(0, limit);
		more.value = users.length > limit;
	} catch {
		if (current === session) failed.value = true;
	} finally {
		if (current === session) loading.value = false;
	}
}

function available(user: entities.UserDetailed) {
	return iAmAdmin && rows.value.includes(user) && user.host == null && !user.username.includes('.') &&
		!('isDeleted' in user && user.isDeleted);
}

function edit(user: entities.UserDetailed) {
	if (!available(user) || user.isSuspended) return;
	editing.value = user.id;
	kind.value = user.verification?.kind ?? 'personal';
	grant.value = !!user.canPublishSubtitles;
	description.value = displayVerification(kind.value, user.verification?.description ?? '');
}

function selectKind(user: entities.UserDetailed, type: typeof kind.value) {
	if (kind.value === type) return;
	description.value = displayVerification(type, encoded.value);
	kind.value = type;
	grant.value = type === user.verification?.kind && !!user.canPublishSubtitles;
}

function unchanged(user: entities.UserDetailed) {
	return user.verification?.kind === kind.value && encoded.value === user.verification.description &&
		grant.value === !!user.canPublishSubtitles;
}

async function save(user: entities.UserDetailed, revoke = false) {
	if (busy.value || !available(user)) return;
	if (revoke ? !user.verification : user.isSuspended || editing.value !== user.id || !encoded.value || tooLong.value || unchanged(user)) return;
	const current = session;
	saving.value = true;
	try {
		const question = i18n.tsx._accountVerification.question({ user: user.username });
		const subtitleAccess = !revoke && kind.value !== 'official' && grant.value;
		const text = user.canPublishSubtitles && !subtitleAccess ? question + '\n' + labels.subtitleWarning : question;
		const title = revoke ? labels.revoke : labels[kind.value] + ' · ' + encoded.value;
		if ((await os.confirm({ type: 'warning', title, text })).canceled || current !== session || !available(user)) return;
		try {
			await os.apiWithDialog('admin/update-verification', {
				userId: user.id, kind: revoke ? 'revoke' : kind.value, description: revoke ? '' : encoded.value,
				canPublishSubtitles: subtitleAccess,
				revision: user.verificationRevision ?? null,
			}, undefined, { VERIFICATION_CHANGED: { text: labels.conflict } });
		} catch (error) {
			if ((error as { code?: string })?.code !== 'VERIFICATION_CHANGED') return;
		}
		if (current === session) await load();
	} finally {
		if (current === session) saving.value = false;
	}
}

let inactive = false;
onDeactivated(() => {
	session++;
	inactive = true;
	loading.value = saving.value = false;
});
onActivated(() => {
	if (!inactive) return;
	inactive = false;
	void load(true);
});
void load(true);
onUnmounted(() => session++);
definePage(() => ({ title: labels.title, icon: 'ti ti-circle-check' }));
</script>

<style lang="scss" module>
.page { --MI_SPACER-w: 740px; container-type: inline-size; }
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
.heading { flex-wrap: wrap; }
.heading > a { display: inline-flex; align-items: center; min-height: 40px; gap: 4px; }
.buttons { flex-wrap: wrap; }
.badge { display: flex; flex-wrap: wrap; gap: 0 .35em; overflow-wrap: anywhere; line-height: 1.6; }
.identities { white-space: pre-line; }
.description { --MI-textareaMinHeight: 82px; }
.exceeded { color: var(--MI_THEME-error); font-weight: bold; }
.avatar { width: 48px; height: 48px; flex: none; }
.identity { flex: 1; min-width: 0; > * { display: block; } small { margin-top: 3px; } }
.action { background: var(--MI_THEME-accentedBg); color: var(--MI_THEME-accent); padding: 0 14px; min-height: 44px; border-radius: 24px; }
.form { border-top: 1px solid var(--MI_THEME-divider); padding-top: 12px; }
@container (max-width: 480px) {
	.kinds > * { flex-direction: column; font-size: .88rem; }
	.buttons > * { flex: 1 auto; }
	.row { gap: 8px; }
	.action { font-size: .9rem; padding-inline: 10px; max-width: 45%; }
}
</style>
