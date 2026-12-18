<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="tools.page">
	<div>
		<div class="_gaps_m">
			<MkInput v-model="name">
				<template #label>{{ i18n.ts.name }}</template>
			</MkInput>
			<MkTextarea v-model="keywords" style="--MI-textareaMinHeight: 96px;">
				<template #label>{{ i18n.ts.antennaKeywords }}</template>
				<template #caption>{{ i18n.ts._toolbox.subscriptionHint }}</template>
			</MkTextarea>
			<MkSelect v-model="src" :items="antennaSourcesSelectDef">
				<template #label>{{ i18n.ts.antennaSource }}</template>
			</MkSelect>
			<MkButton v-if="src === 'list' && listFailed" rounded @click="loadLists">{{ i18n.ts.retry }}</MkButton>
			<MkSelect v-else-if="src === 'list'" v-model="userListId" :items="userListsSelectDef">
				<template #label>{{ i18n.ts.userList }}</template>
			</MkSelect>
			<MkTextarea v-else-if="src === 'users' || src === 'users_blacklist'" v-model="users">
				<template #label>{{ i18n.ts.users }}</template>
				<template #caption>{{ i18n.ts.antennaUsersDescription }} <button class="_textButton" @click="addUser">{{ i18n.ts.addUser }}</button></template>
			</MkTextarea>
			<MkTextarea v-model="excludeKeywords" style="--MI-textareaMinHeight: 78px;">
				<template #label>{{ i18n.ts.antennaExcludeKeywords }}</template>
			</MkTextarea>
			<MkSwitch v-model="withFile">{{ i18n.ts.withFileAntenna }}</MkSwitch>
			<MkFolder :defaultOpen="excludeBots || withReplies || (instance.federation !== 'none' && localOnly) || caseSensitive || excludeNotesInSensitiveChannel">
				<template #label>{{ i18n.ts.advancedSettings }}</template>
				<MkSwitch v-model="excludeBots">{{ i18n.ts.antennaExcludeBots }}</MkSwitch>
				<MkSwitch v-model="withReplies">{{ i18n.ts.withReplies }}</MkSwitch>
				<MkSwitch v-if="instance.federation !== 'none'" v-model="localOnly">{{ i18n.ts.localOnly }}</MkSwitch>
				<MkSwitch v-model="caseSensitive">{{ i18n.ts.caseSensitive }}</MkSwitch>
				<MkSwitch v-model="excludeNotesInSensitiveChannel">{{ i18n.ts.excludeNotesInSensitiveChannel }}</MkSwitch>
			</MkFolder>
		</div>
		<div :class="$style.actions">
			<div class="_buttons">
				<MkButton rounded primary :class="tools.primary" :disabled="saving || !name.trim() || (!keywords.trim() && !excludeKeywords.trim()) || (src === 'list' && !userListId)" @click="saveAntenna()"><i class="ti ti-device-floppy"></i> {{ i18n.ts.save }}</MkButton>
				<MkButton v-if="initialAntenna.id != null" rounded danger :disabled="saving" @click="deleteAntenna()"><i class="ti ti-trash"></i> {{ i18n.ts.delete }}</MkButton>
			</div>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { ref, computed } from 'vue';
import * as Misskey from 'misskey-js';
import type { DeepPartial } from '@/utility/merge.js';
import tools from '@/pages/tools.module.scss';
import MkFolder from '@/components/MkFolder.vue';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import MkSelect from '@/components/MkSelect.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { instance } from '@/instance.js';
import { i18n } from '@/i18n.js';
import { deepMerge } from '@/utility/merge.js';
import { useMkSelect } from '@/composables/use-mkselect.js';

type PartialAllowedAntenna = Omit<Misskey.entities.Antenna, 'id' | 'createdAt' | 'updatedAt'> & {
	id?: string;
	createdAt?: string;
	updatedAt?: string;
};

const props = defineProps<{
	antenna?: DeepPartial<PartialAllowedAntenna>;
}>();

const initialAntenna = deepMerge<PartialAllowedAntenna>(props.antenna ?? {}, {
	name: '',
	src: 'all',
	userListId: null,
	users: [],
	keywords: [],
	excludeKeywords: [],
	excludeBots: false,
	withReplies: false,
	caseSensitive: false,
	localOnly: false,
	withFile: false,
	excludeNotesInSensitiveChannel: false,
	isActive: true,
	hasUnreadNote: false,
	notify: false,
});

const emit = defineEmits<{
	(ev: 'created', newAntenna: Misskey.entities.Antenna): void,
	(ev: 'updated', editedAntenna: Misskey.entities.Antenna): void,
	(ev: 'deleted'): void,
}>();

const {
	model: src,
	def: antennaSourcesSelectDef,
} = useMkSelect({
	items: [
		{ value: 'all', label: i18n.ts._antennaSources.all },
		{ value: 'users', label: i18n.ts._antennaSources.users },
		...(initialAntenna.src === 'list' ? [{ value: 'list' as const, label: i18n.ts._antennaSources.userList }] : []),
		{ value: 'users_blacklist', label: i18n.ts._antennaSources.userBlacklist },
	],
	initialValue: initialAntenna.src,
});

const userLists = ref<Misskey.entities.UserList[] | null>(null);
const {
	model: userListId,
	def: userListsSelectDef,
} = useMkSelect({
	items: computed(() => {
		if (userLists.value == null) return [];
		return userLists.value.map(list => ({
			value: list.id,
			label: list.name,
		}));
	}),
	initialValue: initialAntenna.userListId,
});

const name = ref<string>(initialAntenna.name);
const users = ref<string>(initialAntenna.users.join('\n'));
const keywords = ref<string>(initialAntenna.keywords.map(x => x.join(' ')).join('\n'));
const excludeKeywords = ref<string>(initialAntenna.excludeKeywords.map(x => x.join(' ')).join('\n'));
const caseSensitive = ref<boolean>(initialAntenna.caseSensitive);
const localOnly = ref<boolean>(initialAntenna.localOnly);
const excludeBots = ref<boolean>(initialAntenna.excludeBots);
const withReplies = ref<boolean>(initialAntenna.withReplies);
const withFile = ref<boolean>(initialAntenna.withFile);
const excludeNotesInSensitiveChannel = ref<boolean>(initialAntenna.excludeNotesInSensitiveChannel);

const listFailed = ref(false);

async function loadLists() {
	listFailed.value = false;
	try {
		userLists.value = await misskeyApi('users/lists/list');
	} catch {
		listFailed.value = true;
	}
}

if (src.value === 'list') loadLists();

const saving = ref(false);

async function saveAntenna() {
	if (saving.value) return;
	const antennaData = {
		name: name.value,
		src: src.value,
		userListId: src.value === 'list' ? userListId.value : null,
		excludeBots: excludeBots.value,
		withReplies: withReplies.value,
		withFile: withFile.value,
		excludeNotesInSensitiveChannel: excludeNotesInSensitiveChannel.value,
		caseSensitive: caseSensitive.value,
		localOnly: localOnly.value,
		users: users.value.trim().split('\n').map(x => x.trim()),
		keywords: keywords.value.trim().split('\n').map(x => x.trim().split(' ')),
		excludeKeywords: excludeKeywords.value.trim().split('\n').map(x => x.trim().split(' ')),
	};

	saving.value = true;
	try {
		if (initialAntenna.id == null) {
			const res = await os.apiWithDialog('antennas/create', antennaData);
			emit('created', res);
		} else {
			const res = await os.apiWithDialog('antennas/update', { ...antennaData, antennaId: initialAntenna.id });
			emit('updated', res);
		}
	} finally {
		saving.value = false;
	}
}

async function deleteAntenna() {
	if (initialAntenna.id == null) return;

	const { canceled } = await os.confirm({
		type: 'warning',
		danger: true,
		okText: i18n.ts.delete,
		text: i18n.tsx.removeAreYouSure({ x: initialAntenna.name }),
	});
	if (canceled) return;

	await misskeyApi('antennas/delete', {
		antennaId: initialAntenna.id,
	});

	os.success();
	emit('deleted');
}

function addUser() {
	os.selectUser({ includeSelf: true }).then(user => {
		users.value = users.value.trim();
		users.value += '\n@' + Misskey.acct.toString(user);
		users.value = users.value.trim();
	});
}
</script>

<style lang="scss" module>
.actions {
	margin-top: 16px;
	padding: 24px 0;
	border-top: solid 0.5px var(--MI_THEME-divider);
}
</style>
