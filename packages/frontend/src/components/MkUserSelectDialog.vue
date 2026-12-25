<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModalWindow
	ref="dialogEl"
	:height="chat ? null : undefined"
	:withOkButton="!chat"
	:okButtonDisabled="selected == null"
	@click="cancel()"
	@close="cancel()"
	@esc="cancel()"
	@ok="ok()"
	@closed="emit('closed')"
>
	<template #header>{{ chat ? i18n.ts._community.startChat : i18n.ts.selectUser }}</template>
	<div :class="{ [$style.chat]: chat }">
		<div :class="$style.form">
			<MkInput v-if="computedLocalOnly" v-model="username" :autofocus="true">
				<template #label>{{ chat ? i18n.ts._socialHub.search : i18n.ts.username }}</template>
				<template v-if="!chat" #prefix>@</template>
			</MkInput>
			<FormSplit v-else :minWidth="170">
				<MkInput v-model="username" :autofocus="true">
					<template #label>{{ i18n.ts.username }}</template>
					<template #prefix>@</template>
				</MkInput>
				<MkInput v-model="host" :datalist="[hostname]">
					<template #label>{{ i18n.ts.host }}</template>
					<template #prefix>@</template>
				</MkInput>
			</FormSplit>
		</div>
		<div>
			<div v-if="chat && !query && users.length" :class="$style.label">{{ i18n.ts._socialHub.friends }}</div>
			<MkLoading v-if="loading"/>
			<MkError v-else-if="failed" @retry="retry++"/>
			<div v-else-if="users.length" :class="$style.users">
				<button v-for="user in users" :key="user.id" type="button" class="_button" :class="[$style.user, { [$style.selected]: selected?.id === user.id }]" @click="choose(user)" @dblclick="!chat && ok()">
					<MkAvatar :user="user" :class="$style.avatar" indicator :link="false"/>
					<span :class="$style.userBody">
						<MkUserName :user="user" :class="$style.userName" class="_nowrap"/>
						<MkAcct :user="user" :class="$style.userAcct" class="_nowrap"/>
					</span>
				</button>
			</div>
			<MkResult v-else-if="chat || query || host" type="empty" :emptyIcon="chat && !query ? 'ti-users' : 'ti-user-search'" :text="chat && !query ? i18n.ts._socialHub.noMutuals : i18n.ts.noUsers"/>
		</div>
	</div>
</MkModalWindow>
</template>

<script lang="ts" setup>
import { watch, ref, computed, useTemplateRef } from 'vue';
import type * as Misskey from 'misskey-js';
import { hostname } from '@@/js/config.js';
import MkInput from '@/components/MkInput.vue';
import FormSplit from '@/components/form/split.vue';
import MkModalWindow from '@/components/MkModalWindow.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import { store } from '@/store.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import { instance } from '@/instance.js';

const emit = defineEmits<{
	(ev: 'ok', selected: Misskey.entities.UserLite): void;
	(ev: 'cancel'): void;
	(ev: 'closed'): void;
}>();

const props = withDefaults(defineProps<{
	chat?: boolean;
	includeSelf?: boolean;
	localOnly?: boolean;
}>(), {
	chat: false,
	includeSelf: false,
	localOnly: false,
});

const computedLocalOnly = computed(() => props.chat || props.localOnly || instance.federation === 'none');

const username = ref('');
const host = ref('');
const users = ref<Misskey.entities.UserLite[]>([]);
const selected = ref<Misskey.entities.UserLite | null>(null);
const dialogEl = useTemplateRef('dialogEl');

const query = computed(() => username.value.trim().replace(/^@/, ''));
const loading = ref(false);
const failed = ref(false);
const retry = ref(0);

async function findUsers(name: string, domain: string): Promise<Misskey.entities.UserLite[]> {
	if (props.chat) {
		const matches = name
			? await misskeyApi('users/search', { query: name, origin: 'local', limit: 20, detail: true })
			: $i ? (await misskeyApi('users/following', { userId: $i.id, mutualOnly: true, limit: 20 })).map(row => row.followee) : [];
		return matches.filter((u): u is Misskey.entities.UserDetailed => !!u && 'canChat' in u && !u.isBlocking && !u.isBlocked && u.canChat);
	}
	if (!name && !domain) {
		return store.s.recentlyUsedUsers.length ? misskeyApi('users/show', { userIds: store.s.recentlyUsedUsers }) : [];
	}
	return misskeyApi('users/search-by-username-and-host', {
		username: name,
		host: computedLocalOnly.value ? '.' : domain,
		limit: 10,
		detail: false,
	});
}

watch([query, host, retry], ([name, domain], _, onCleanup) => {
	let active = true;
	selected.value = null;
	users.value = [];
	loading.value = true;
	failed.value = false;
	const timer = window.setTimeout(async () => {
		try {
			const result = await findUsers(name, domain);
			if (active) users.value = result.filter(u => (props.includeSelf || u.id !== $i?.id) && (!computedLocalOnly.value || u.host == null));
		} catch {
			if (active) failed.value = true;
		} finally {
			if (active) loading.value = false;
		}
	}, name || domain ? 220 : 0);
	onCleanup(() => {
		active = false;
		window.clearTimeout(timer);
	});
}, { immediate: true });

function choose(user: Misskey.entities.UserLite) {
	selected.value = user;
	if (props.chat) ok();
}

function ok() {
	const user = selected.value;
	if (user == null) return;

	selected.value = null;
	emit('ok', user);

	dialogEl.value?.close();

	if (props.chat) return;
	// 最近使ったユーザー更新
	let recents = store.s.recentlyUsedUsers;
	recents = recents.filter(x => x !== user.id);
	recents.unshift(user.id);
	store.set('recentlyUsedUsers', recents.splice(0, 16));
}

function cancel() {
	emit('cancel');
	dialogEl.value?.close();
}
</script>

<style lang="scss" module>

.chat {
	height: min(350px, 58dvh);
	display: flex;
	flex-direction: column;
	.form { flex: none; padding-block: 18px 12px; }
	> :last-child { min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
}
.label { padding: 8px var(--root-margin) 0; font-size: var(--MI-sectionTitle); font-weight: 600; }
.form {
	padding: calc(var(--root-margin) / 2) var(--root-margin);
}

.users {
	flex: 1;
	overflow: auto;
	padding: 8px 0;
}

.user {
	width: 100%;
	box-sizing: border-box;
	text-align: start;
	display: flex;
	align-items: center;
	padding: 8px var(--root-margin);
	font-size: 14px;

	&:hover {
		background: var(--MI_THEME-buttonHoverBg);
	}

	&.selected {
		background: var(--MI_THEME-accent);
		color: var(--MI_THEME-fgOnAccent);
	}
}

.userBody {
	padding: 0 8px;
	min-width: 0;
}

.avatar {
	width: 45px;
	height: 45px;
}

.userName {
	display: block;
	font-weight: bold;
}

.userAcct {
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	.selected & { color: inherit; }
}

</style>
