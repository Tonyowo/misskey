<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<MkProfileHeader :class="frame.bar" :title="i18n.ts.followRequests" fallback="/my">
			<button class="_button" :aria-label="i18n.ts.more" @click="menu"><i class="ti ti-dots" aria-hidden="true"></i></button>
		</MkProfileHeader>
	</template>
	<div v-if="$i" :class="frame.body">
		<XRelationTabs :user="$i" current="requests"/>
		<div :class="$style.direction">
			<button v-for="item in directions" :key="item.key" class="_button" :aria-pressed="tab === item.key" @click="tab = item.key">{{ item.title }}</button>
		</div>
		<MkPagination :key="tab" :paginator="paginator">
			<template #empty><MkResult type="empty" :text="i18n.ts.noFollowRequests"/></template>
			<template #default="{ items }">
				<div>
					<XRelationRow v-for="req in items" :key="req.id" :user="displayUser(req)">
						<button v-if="tab === 'list'" class="_button" :class="$style.reject" :disabled="pending.has(req.id)" :aria-label="i18n.ts.reject + ' @' + acct(req.follower)" @click="handle(req, 'reject')">
							{{ i18n.ts.reject }}
						</button>
						<button class="_button" :class="$style.action" :aria-label="(tab === 'list' ? labels.approve : i18n.ts.cancel) + ' @' + acct(displayUser(req))" :disabled="pending.has(req.id)" @click="handle(req, tab === 'list' ? 'accept' : 'cancel')">
							{{ tab === 'list' ? labels.approve : i18n.ts.cancel }}
						</button>
					</XRelationRow>
				</div>
			</template>
		</MkPagination>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import type { entities } from 'misskey-js';
import { acct } from '@@/js/user.js';
import { invalidateRelationships, useRelationshipRefresh } from './user/relationship-cache.js';
import frame from './library/library.module.scss';
import XRelationTabs from './user/relation-tabs.vue';
import XRelationRow from './user/relation-row.vue';
import MkPagination from '@/components/MkPagination.vue';
import MkProfileHeader from '@/components/MkProfileHeader.vue';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { $i } from '@/i.js';
import { Paginator } from '@/utility/paginator.js';

type Request = entities.FollowingRequestsListResponse[number];
const labels = i18n.ts._communityRelations;
const directions = [
	{ key: 'list', title: i18n.ts._followRequest.recieved },
	{ key: 'sent', title: i18n.ts._followRequest.sent },
] as const;
const tab = ref<'list' | 'sent'>($i?.isLocked || $i?.hasPendingReceivedFollowRequest ? 'list' : 'sent');
const pending = ref(new Set<string>());
const paginator = computed(() => new Paginator(tab.value === 'list' ? 'following/requests/list' : 'following/requests/sent', { limit: 20 }));

function displayUser(req: Request) {
	return tab.value === 'list' ? req.follower : req.followee;
}

async function handle(req: Request, action: 'accept' | 'reject' | 'cancel') {
	if (pending.value.has(req.id)) return;
	const user = displayUser(req);
	const name = '@' + acct(user);
	const source = paginator.value;
	pending.value.add(req.id);
	try {
		if (action !== 'accept') {
			const { canceled } = await os.confirm({
				type: 'question',
				text: action === 'reject' ? i18n.tsx.rejectFollowRequestConfirm({ name }) : i18n.tsx.cancelFollowRequestConfirm({ name }),
			});
			if (canceled) return;
		}
		await os.apiWithDialog(`following/requests/${action}`, { userId: user.id });
		invalidateRelationships();
		source.removeItem(req.id);
		if (source === paginator.value && !source.items.value.length) await source.reload();
	} catch {
		// apiWithDialog displays the error. Keep the request available for retry.
	} finally {
		pending.value.delete(req.id);
	}
}

useRelationshipRefresh(() => paginator.value.reload());

function menu(ev: MouseEvent) {
	os.popupMenu([
		{ icon: 'ti ti-refresh', text: i18n.ts.reload, action: () => paginator.value.reload() },
		{ type: 'link', icon: 'ti ti-lock', text: i18n.ts.privacy, to: '/settings/privacy' },
	], ev.currentTarget as HTMLElement);
}

definePage(() => ({ title: i18n.ts.followRequests, icon: 'ti ti-user-plus' }));
</script>

<style lang="scss" module>
.direction {
	display: flex;
	gap: 4px;
	margin: 12px 0 4px;
	padding: 4px;
	background: var(--MI_THEME-bg);
	border-radius: 99px;
	font-size: .93rem;

	button {
		min-height: 38px;
		flex: 1;
		border-radius: 99px;
		&[aria-pressed=true] { color: var(--MI_THEME-accent); background: var(--MI_THEME-accentedBg); font-weight: 600; }
	}
}

.reject {
	min-width: 48px;
	max-width: 26%;
	overflow-wrap: anywhere;
	min-height: 44px;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	&:hover { color: var(--MI_THEME-error); }
}

.action {
	min-width: 64px;
	min-height: 38px;
	max-width: 36%;
	padding: 0 14px;
	border-radius: 99px;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	font-weight: 600;
	overflow-wrap: anywhere;
}
</style>
