<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps">
	<XInterests :step="people ? 'people' : 'topics'" :searchable="!people" @compose="emit('compose', $event)" @selection="(topic, saving) => emit('selection', topic, saving)"/>

	<MkFolder v-if="people && expanded" :defaultOpen="false">
		<template #label>{{ i18n.ts.recommended }}</template>

		<MkPagination :paginator="pinnedUsersPaginator">
			<template #default="{ items }">
				<div :class="$style.users">
					<XUser v-for="item in items" :key="item.id" :user="item"/>
				</div>
			</template>
		</MkPagination>
	</MkFolder>

	<MkFolder v-if="people && expanded" :defaultOpen="false">
		<template #label>{{ i18n.ts.popularUsers }}</template>

		<MkPagination :paginator="popularUsersPaginator">
			<template #default="{ items }">
				<div :class="$style.users">
					<XUser v-for="item in items" :key="item.id" :user="item"/>
				</div>
			</template>
		</MkPagination>
	</MkFolder>
</div>
</template>

<script lang="ts" setup>
import { markRaw } from 'vue';
import { i18n } from '@/i18n.js';
import MkFolder from '@/components/MkFolder.vue';
import XInterests from '@/pages/explore.interests.vue';
import XUser from '@/components/MkUserSetupDialog.User.vue';
import MkPagination from '@/components/MkPagination.vue';
import { Paginator } from '@/utility/paginator.js';

defineProps<{ people?: boolean; expanded?: boolean }>();
const emit = defineEmits<{ compose: [tag?: string]; selection: [topic: string | undefined, saving: boolean] }>();

const pinnedUsersPaginator = markRaw(new Paginator('pinned-users', {
	noPaging: true,
	limit: 10,
}));

const popularUsersPaginator = markRaw(new Paginator('users', {
	limit: 10,
	noPaging: true,
	params: {
		state: 'alive',
		origin: 'local',
		sort: '+follower',
	},
}));
</script>

<style lang="scss" module>
.users {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
	grid-gap: var(--MI-margin);
	justify-content: center;
}
</style>
