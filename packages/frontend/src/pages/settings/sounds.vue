<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<SearchMarker :class="ui.organized" path="/settings/sounds" :label="i18n.ts.sounds" :keywords="['sounds']" icon="ti ti-music">
	<h2 :class="ui.sectionTitle"><i class="ti ti-volume" aria-hidden="true"></i>{{ labels.tonePlayback }}</h2>
	<SearchMarker :keywords="['mute', 'sound']">
		<label :class="ui.toggle"><SearchLabel>{{ i18n.ts._communityPreferences.sound }}</SearchLabel><input v-model="enabled" type="checkbox" role="switch"/></label>
	</SearchMarker>
	<SearchMarker :keywords="['active', 'mute']">
		<label :class="ui.toggle"><SearchLabel>{{ i18n.ts._communityPreferences.active }}</SearchLabel><input v-model="useSoundOnlyWhenActive" type="checkbox" role="switch" :disabled="!enabled"/></label>
	</SearchMarker>
	<SearchMarker :keywords="['volume', 'master']">
		<label :class="$style.volume"><SearchLabel>{{ i18n.ts.masterVolume }}</SearchLabel><span>{{ Math.round(masterVolume * 100) }}%</span>
			<input v-model.number="masterVolume" type="range" min="0" max="1" step="0.05" :disabled="!enabled"/>
		</label>
	</SearchMarker>
	<h2 :class="ui.sectionTitle"><i class="ti ti-bell" aria-hidden="true"></i>{{ labels.toneEvents }}</h2>
	<details v-for="type in soundOrder" :key="type" :class="ui.details" @toggle="onToggle($event, type)">
		<summary>{{ type === 'chatMessage' ? labels.newMessage : i18n.ts._sfx[type] }}<span :class="$style.tone" class="_nowrap">{{ getSoundTypeName(sounds[type].type) }}</span></summary>
		<Suspense v-if="opened.has(type)">
			<XSound :key="JSON.stringify(sounds[type])" :def="sounds[type]" :muted="!enabled || masterVolume === 0" @update="res => updated(type, res)"/>
			<template #fallback><MkLoading/></template>
		</Suspense>
	</details>
	<details :class="ui.details">
		<summary>{{ i18n.ts.syncBetweenDevices }}</summary>
		<MkPreferenceContainer k="sound.notUseSound" :menuLabel="labels.sound">{{ labels.sound }}</MkPreferenceContainer>
		<MkPreferenceContainer k="sound.useSoundOnlyWhenActive" :menuLabel="labels.active">{{ labels.active }}</MkPreferenceContainer>
		<MkPreferenceContainer k="sound.masterVolume" :menuLabel="i18n.ts.masterVolume">{{ i18n.ts.masterVolume }}</MkPreferenceContainer>
	</details>
	<button class="_button" :class="ui.row" @click="reset"><i class="ti ti-reload" aria-hidden="true"></i>{{ labels.resetTones }}</button>
</SearchMarker>
</template>

<script lang="ts" setup>
import ui from './account.module.scss';
import { computed, defineAsyncComponent, ref } from 'vue';
import * as os from '@/os.js';
import { ensureSignin } from '@/i.js';
import { removeTone } from '@/utility/local-tone.js';
import { getSoundTypeName } from './sound-name.js';
import type { SoundType } from '@/utility/sound.js';
import type { SoundStore } from '@/preferences/def.js';
import { prefer } from '@/preferences.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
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

async function reset() {
	const { canceled } = await os.confirm({ type: 'warning', title: labels.resetTones, text: labels.resetTonesConfirm, okText: i18n.ts.reset, danger: true });
	if (canceled) return;
	for (const sound of soundOrder) {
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
const XSound = defineAsyncComponent(() => import('./sounds.sound.vue'));
const chatEnabled = ensureSignin().policies.chatAvailability !== 'unavailable';
const soundOrder = (['chatMessage', 'notification', 'noteMy', 'note', 'reaction'] as const).filter(type => type !== 'chatMessage' || chatEnabled);
const opened = ref(new Set<string>());

function onToggle(event: Event, type: string) {
	if ((event.target as HTMLDetailsElement).open) opened.value.add(type);
}
</script>

<style lang="scss" module>
.volume {
	display: grid;
	grid-template-columns: 1fr auto;
	align-items: center;
	margin-top: 18px;
	> span { color: var(--MI_THEME-accent); font-variant-numeric: tabular-nums; }
	input { grid-column: 1 / -1; width: 100%; margin: 0; height: 44px; accent-color: var(--MI_THEME-accent); }
}
.tone { margin-inline-start: auto; max-width: 50%; color: var(--MI_THEME-muted, var(--MI_THEME-fg)); }
</style>
