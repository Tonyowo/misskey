<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<SearchMarker v-slot="{ isParentOfTarget }" path="/settings/sounds" :label="i18n.ts.sounds" :keywords="['sounds']" icon="ti ti-music">
	<label :class="ui.toggle">{{ labels.sound }}<input v-model="enabled" type="checkbox" role="switch"/></label>
	<label :class="ui.toggle">{{ labels.active }}<input v-model="useSoundOnlyWhenActive" type="checkbox" role="switch"/></label>
	<label :class="ui.field">{{ i18n.ts.masterVolume }} · {{ Math.round(masterVolume * 100) }}%
		<input v-model.number="masterVolume" type="range" min="0" max="1" step="0.05"/>
	</label>
	<details v-for="type in commonSounds" :key="type" :class="ui.sound">
		<summary>{{ type === 'chatMessage' ? labels.newMessage : i18n.ts._sfx[type] }}<span>{{ getSoundTypeName(sounds[type].type) }}<i class="ti ti-chevron-down" aria-hidden="true"></i></span></summary>
		<Suspense>
			<XSound :key="JSON.stringify(sounds[type])" :def="sounds[type]" @update="res => updated(type, res)"/>
			<template #fallback><MkLoading/></template>
		</Suspense>
	</details>
	<details :class="ui.details" :open="isParentOfTarget">
		<summary>{{ i18n.ts.advancedSettings }}</summary>
		<div class="_gaps_m">
			<SearchMarker :keywords="['mute']">
				<MkPreferenceContainer k="sound.notUseSound">
					<MkSwitch v-model="notUseSound">
						<template #label><SearchLabel>{{ i18n.ts.notUseSound }}</SearchLabel></template>
					</MkSwitch>
				</MkPreferenceContainer>
			</SearchMarker>

			<SearchMarker :keywords="['active', 'mute']">
				<MkPreferenceContainer k="sound.useSoundOnlyWhenActive">
					<MkSwitch v-model="useSoundOnlyWhenActive">
						<template #label><SearchLabel>{{ i18n.ts.useSoundOnlyWhenActive }}</SearchLabel></template>
					</MkSwitch>
				</MkPreferenceContainer>
			</SearchMarker>

			<SearchMarker :keywords="['volume', 'master']">
				<MkPreferenceContainer k="sound.masterVolume">
					<MkRange v-model="masterVolume" :min="0" :max="1" :step="0.05" :textConverter="(v) => `${Math.floor(v * 100)}%`">
						<template #label><SearchLabel>{{ i18n.ts.masterVolume }}</SearchLabel></template>
					</MkRange>
				</MkPreferenceContainer>
			</SearchMarker>

			<FormSection>
				<template #label>{{ i18n.ts.sounds }}</template>
				<div class="_gaps_s">
					<MkFolder v-for="type in otherSounds" :key="type">
						<template #label>{{ i18n.ts._sfx[type] }}</template>
						<template #suffix>{{ getSoundTypeName(sounds[type].type) }}</template>
						<Suspense>
							<template #default>
								<XSound :key="JSON.stringify(sounds[type])" :def="sounds[type]" @update="(res) => updated(type, res)"/>
							</template>
							<template #fallback>
								<MkLoading/>
							</template>
						</Suspense>
					</MkFolder>
				</div>
			</FormSection>

			<MkButton danger @click="reset()"><i class="ti ti-reload"></i> {{ i18n.ts.default }}</MkButton>
		</div>
	</details>
</SearchMarker>
</template>

<script lang="ts" setup>
import ui from './account.module.scss';
import { computed } from 'vue';
import { removeTone } from '@/utility/local-tone.js';
import XSound from './sounds.sound.vue';
import type { SoundType } from '@/utility/sound.js';
import type { SoundStore } from '@/preferences/def.js';
import { prefer } from '@/preferences.js';
import MkRange from '@/components/MkRange.vue';
import MkButton from '@/components/MkButton.vue';
import FormSection from '@/components/form/section.vue';
import MkFolder from '@/components/MkFolder.vue';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { operationTypes } from '@/utility/sound.js';
import MkSwitch from '@/components/MkSwitch.vue';
import MkPreferenceContainer from '@/components/MkPreferenceContainer.vue';
import { getInitialPrefValue } from '@/preferences/manager.js';

const labels = i18n.ts._communityPreferences;

const notUseSound = prefer.model('sound.notUseSound');
const useSoundOnlyWhenActive = prefer.model('sound.useSoundOnlyWhenActive');
const masterVolume = prefer.model('sound.masterVolume');

const sounds = computed(() => ({
	note: prefer.r['sound.on.note'].value,
	noteMy: prefer.r['sound.on.noteMy'].value,
	notification: prefer.r['sound.on.notification'].value,
	reaction: prefer.r['sound.on.reaction'].value,
	chatMessage: prefer.r['sound.on.chatMessage'].value,
}));

function getSoundTypeName(f: SoundType): string {
	switch (f) {
		case 'syuilo/waon':
			return i18n.ts._communityPreferences.chord;
		case 'syuilo/n-ea':
			return i18n.ts._communityPreferences.pair;
		case null:
			return i18n.ts.none;
		case '_driveFile_':
			return i18n.ts._mediaManager.custom;
		default:
			return f;
	}
}

async function updated(type: keyof typeof sounds.value, sound: { type: SoundType; fileId?: string; fileUrl?: string; volume: number; }) {
	const v: SoundStore = sound.type === '_driveFile_' ? {
		type: sound.type,
		fileId: sound.fileId!,
		fileUrl: sound.fileUrl!,
		volume: sound.volume,
	} : {
		type: sound.type,
		volume: sound.volume,
	};

	const previous = sounds.value[type];
	prefer.commit(`sound.on.${type}`, v);
	if (previous.type === '_driveFile_' && previous.fileUrl.startsWith('local-tone:') && previous.fileUrl !== sound.fileUrl) {
		await removeTone(previous.fileUrl).catch(() => {});
	}
}

function reset() {
	for (const sound of Object.keys(sounds.value) as Array<keyof typeof sounds.value>) {
		const v = getInitialPrefValue(`sound.on.${sound}`);
		void updated(sound, v);
	}
}

const headerActions = computed(() => []);

const headerTabs = computed(() => []);

definePage(() => ({
	title: i18n.ts.sounds,
	icon: 'ti ti-music',
}));
const enabled = computed({
	get: () => !notUseSound.value,
	set: value => { notUseSound.value = !value; },
});
const commonSounds = ['chatMessage', 'notification'] as const;
const otherSounds = operationTypes.filter(type => !(commonSounds as readonly string[]).includes(type));

</script>
