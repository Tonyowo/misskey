<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<MkProfileHeader :class="frame.bar" :title="title" fallback="/my">
			<button class="_button" :aria-label="i18n.ts.more" @click="menu"><i class="ti ti-dots" aria-hidden="true"></i></button>
		</MkProfileHeader>
	</template>
	<div :class="frame.body">
		<MkError v-if="failed" @retry="load(acct)"/>
		<MkLoading v-else-if="!user"/>
		<template v-else>
			<XRelationTabs :user="user" :current="current"/>
			<template v-if="list">
				<div :class="$style.tools">
					<label :class="$style.search">
						<i class="ti ti-search" aria-hidden="true"></i>
						<input v-model="query" type="search" maxlength="320" :placeholder="labels.search" :aria-label="labels.search" @keydown.esc="query = ''"/>
					</label>
					<button class="_button" :class="$style.sort" :aria-label="i18n.ts.sort" :aria-pressed="oldest" @click="oldest = !oldest">
						<i class="ti ti-arrows-sort" aria-hidden="true"></i>
						{{ oldest ? i18n.ts._order.oldest : i18n.ts._order.newest }}
					</button>
				</div>
				<MkPagination v-slot="{ items }" :key="listKey" :paginator="list">
					<div>
						<XRelationRow v-for="person in items.map(item => type === 'followers' ? item.follower! : item.followee!)" :key="person.id" :user="person">
							<MkA v-if="current === 'mutual' && canChat(person)" :class="$style.chat" :to="'/chat/user/' + person.id">{{ labels.direct }}</MkA>
							<MkFollowButton v-else-if="person.id !== $i?.id && !person.isBlocked && !person.isBlocking" :user="person" full suggested relation @changed="invalidateRelationships"/>
						</XRelationRow>
					</div>
				</MkPagination>
			</template>
			<MkInfo v-else>{{ i18n.ts.private }}</MkInfo>
		</template>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, ref, shallowRef, watch } from 'vue';
import * as Misskey from 'misskey-js';
import { userPage } from '@@/js/user.js';
import { canWriteInDirectChat } from '../chat/direct-chat-availability.js';
import { invalidateRelationships, useRelationshipRefresh } from './relationship-cache.js';
import frame from '../library/library.module.scss';
import XRelationTabs from './relation-tabs.vue';
import XRelationRow from './relation-row.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkPagination from '@/components/MkPagination.vue';
import MkProfileHeader from '@/components/MkProfileHeader.vue';
import MkFollowButton from '@/components/MkFollowButton.vue';
import { Paginator } from '@/utility/paginator.js';
import { isFollowersVisibleForMe, isFollowingVisibleForMe } from '@/utility/isFfVisibleForMe.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import * as os from '@/os.js';

const props = defineProps<{ acct: string; type: 'followers' | 'following'; section?: string }>();
const labels = i18n.ts._communityRelations;
const user = shallowRef<Misskey.entities.UserDetailed>();
const failed = ref(false);
const query = ref('');
const oldest = ref(false);
const mine = computed(() => !!$i && user.value?.id === $i.id);
const current = computed(() => mine.value && props.type === 'following' && props.section === 'mutual' ? 'mutual' : props.type);
const listKey = computed(() => user.value?.id + '-' + current.value);
const title = computed(() => {
	const name = current.value === 'mutual' ? labels.mutual : i18n.ts._communityProfile[props.type];
	return user.value && !mine.value ? name + ' · @' + props.acct : name;
});
const list = computed(() => {
	const target = user.value;
	if (!target) return null;
	const userId = target.id;
	if (current.value === 'followers') {
		return isFollowersVisibleForMe(target) ? new Paginator('users/followers', { limit: 20, params: { userId } }) : null;
	}
	return isFollowingVisibleForMe(target) ? new Paginator('users/following', {
		limit: 20,
		params: { userId, mutualOnly: current.value === 'mutual' || undefined },
	}) : null;
});

async function load(account: string) {
	user.value = undefined;
	failed.value = false;
	try {
		const result = await misskeyApi('users/show', Misskey.acct.parse(account));
		if (props.acct === account) user.value = result;
	} catch {
		if (props.acct === account) failed.value = true;
	}
}

function canChat(person: Misskey.entities.UserDetailed) {
	return $i && canWriteInDirectChat({ user: person, myChatAvailability: $i.policies.chatAvailability, hasApprovalFromOtherUser: false });
}

function menu(ev: MouseEvent) {
	os.popupMenu([
		list.value ? { text: i18n.ts.reload, action: () => list.value?.reload() } : null,
		user.value ? { type: 'link', text: i18n.ts.profile, to: userPage(user.value) } : null,
		{ type: 'link', text: i18n.ts._communityLayout.peers, to: '/explore#users' },
	], ev.currentTarget as HTMLElement);
}

useRelationshipRefresh(() => list.value?.reload());

watch(() => props.acct, load, { immediate: true });
watch(listKey, () => {
	query.value = '';
	oldest.value = false;
}, { flush: 'sync' });

watch([query, oldest], ([value, ascending], previous, onCleanup) => {
	const target = list.value;
	if (!target) return;
	const search = value.trim();
	const timer = window.setTimeout(() => {
		if (target !== list.value) return;
		target.searchQuery.value = search;
		target.order.value = ascending ? 'oldest' : 'newest';
		target.initialDirection = ascending ? 'newer' : 'older';
		void target.reload();
	}, search && previous[0] !== value ? 250 : 0);
	onCleanup(() => window.clearTimeout(timer));
});

definePage(() => ({ title: title.value, icon: 'ti ti-users' }));
</script>

<style lang="scss" module>
.tools, .search, .sort {
	display: flex;
	align-items: center;
	gap: 8px;
}

.tools { margin: 14px 0 4px; }

.search {
	flex: 1;
	min-width: 0;
	padding: 0 13px;
	border-radius: 99px;
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fgTransparentWeak);

	&:focus-within { outline: 2px solid var(--MI_THEME-accent); }

	input {
		min-width: 0;
		width: 100%;
		height: 40px;
		background: transparent;
		border: 0;
		outline: none;
		font: inherit;
		font-size: .93rem;
		color: var(--MI_THEME-fg);
	}
}

.sort {
	min-height: 44px;
	font-size: .9rem;
	&:hover, &[aria-pressed=true] { color: var(--MI_THEME-accent); }
}

.chat {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	min-width: 44px;
	min-height: 44px;
	color: var(--MI_THEME-accent);
	font-weight: 500;
}
</style>
