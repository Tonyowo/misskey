<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps_m">
	<MkPagination :paginator="paginator">
		<template #empty><MkResult type="empty"/></template>
		<template #default="{items}">
			<div class="_gaps">
				<MkFolder v-for="token in items" :key="token.id" :defaultOpen="true">
					<template #icon>
						<img v-if="token.iconUrl" :class="$style.appIcon" :src="token.iconUrl" alt=""/>
						<i v-else class="ti ti-plug"></i>
					</template>
					<template #label>{{ token.name || token.id }}</template>
					<template #caption>{{ token.description }}</template>
					<template v-if="token.lastUsedAt != null" #suffix><MkTime :time="token.lastUsedAt"/></template>
					<template #footer>
						<MkButton danger :disabled="revoking" @click="revoke(token)"><i class="ti ti-link-off" aria-hidden="true"></i> {{ i18n.ts._communityAccount.revoke }}</MkButton>
					</template>

					<div class="_gaps_s">
						<div>
							<MkKeyValue oneline>
								<template #key>{{ i18n.ts.installedDate }}</template>
								<template #value><MkTime :time="token.createdAt" :mode="'detail'"/></template>
							</MkKeyValue>
							<MkKeyValue v-if="token.lastUsedAt != null" oneline>
								<template #key>{{ i18n.ts.lastUsedDate }}</template>
								<template #value><MkTime :time="token.lastUsedAt" :mode="'detail'"/></template>
							</MkKeyValue>
						</div>
						<MkFolder>
							<template #label>{{ i18n.ts.permission }}</template>
							<template #suffix>{{ Object.keys(token.permission).length === 0 ? i18n.ts.none : Object.keys(token.permission).length }}</template>
							<ul>
								<li v-for="p in token.permission" :key="p">{{ (i18n.ts._permissions as any)[p] ?? p }}</li>
							</ul>
						</MkFolder>
					</div>
				</MkFolder>
			</div>
		</template>
	</MkPagination>
</div>
</template>

<script lang="ts" setup>
import { ref, markRaw } from 'vue';
import * as Misskey from 'misskey-js';
import MkPagination from '@/components/MkPagination.vue';
import * as os from '@/os.js';
import { settingsSession } from './session.js';
import { ensureSignin } from '@/i.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import MkKeyValue from '@/components/MkKeyValue.vue';
import MkButton from '@/components/MkButton.vue';
import MkFolder from '@/components/MkFolder.vue';
import { Paginator } from '@/utility/paginator.js';

const paginator = markRaw(new Paginator('i/apps', {
	limit: 100,
	noPaging: true,
	params: {
		sort: '+lastUsedAt',
	},
}));

const $i = ensureSignin();
const checkSession = settingsSession($i);
const revoking = ref(false);

async function revoke(token: Misskey.entities.IAppsResponse[number]) {
	if (revoking.value) return;
	revoking.value = true;
	try {
		const { canceled } = await os.confirm({
			type: 'warning',
			danger: true,
			title: i18n.ts._communityAccount.revoke,
			text: token.name || token.id,
			plainText: true,
			okText: i18n.ts._communityAccount.revoke,
		});
		if (canceled || !checkSession()) return;
		await os.apiWithDialog('i/revoke-token', { tokenId: token.id });
		paginator.reload();
	} catch {
		// The API dialog reports errors and leaves the grant available for retry.
	} finally {
		revoking.value = false;
	}
}

definePage(() => ({
	title: i18n.ts._communityAccount.apps,
	icon: 'ti ti-plug',
}));
</script>

<style lang="scss" module>
.appIcon {
	display: block;
	width: 20px;
	height: 20px;
	border-radius: 4px;
}
</style>
