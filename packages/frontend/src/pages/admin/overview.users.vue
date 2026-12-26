<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div>
	<Transition :name="prefer.s.animation ? '_transition_zoom' : ''" mode="out-in">
		<MkLoading v-if="fetching"/>
		<MkError v-else-if="!newUsers" @retry="fetch"/>
		<div v-else-if="!newUsers.length">{{ i18n.ts.noUsers }}</div>
		<div v-else :class="$style.users">
			<MkA v-for="user in newUsers" :key="user.id" :to="`/admin/user/${user.id}`" :title="`@${user.username}`" :class="$style.user">
				<MkUserCardMini :user="user" :withChart="false" :class="$style.card"/>
			</MkA>
		</div>
	</Transition>
</div>
</template>

<script lang="ts" setup>
import { ref } from 'vue';
import * as Misskey from 'misskey-js';
import { useInterval } from '@@/js/use-interval.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import MkUserCardMini from '@/components/MkUserCardMini.vue';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';

const newUsers = ref<Misskey.entities.UserDetailed[] | null>(null);
const fetching = ref(true);

const fetch = async () => {
	if (!newUsers.value) fetching.value = true;
	try {
		newUsers.value = await misskeyApi('admin/show-users', {
			limit: 6,
			sort: '+createdAt',
			origin: 'local',
		});
	} catch {
		newUsers.value = null;
	} finally {
		fetching.value = false;
	}
};

useInterval(fetch, 1000 * 60, {
	immediate: true,
	afterMounted: true,
});
</script>

<style lang="scss" module>
.users {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	gap: 10px;
	@container adminForm (min-width: 350px) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	@container adminForm (min-width: 660px) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}

.user {
	border-radius: 10px;
	&:hover { text-decoration: none; }
	&:hover, &:focus-visible { outline: 1px solid var(--MI_THEME-accent); }
}

.user .card {
	border-radius: inherit;
	padding: 12px;
	@container adminForm (max-width: 480px) { padding: 10px 6px 10px 10px; }
}
</style>
