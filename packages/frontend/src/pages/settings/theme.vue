<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<SearchMarker :class="ui.organized" path="/settings/theme" :label="i18n.ts._communityPreferences.appearance" :keywords="['theme']" icon="ti ti-palette">
	<div @dragover.prevent.stop="onDragover" @drop.prevent.stop="onDrop">
		<h2 :class="ui.sectionTitle"><i class="ti ti-sun" aria-hidden="true"></i>{{ labels.colorMode }}</h2>
		<div :class="$style.modes">
			<button v-for="option in modes" :key="option.theme.id" class="_button" :aria-pressed="store.r.darkMode.value === option.dark" @click="option.dark !== store.r.darkMode.value && toggleDarkMode()">
				<span :style="option.style">
					<MkAvatar v-if="$i" :user="$i" :link="false" :preview="false" style="width: 28px; height: 28px;"/>
				</span>
				{{ option.dark ? i18n.ts.dark : i18n.ts.light }}
			</button>
		</div>
		<label :class="ui.toggle">{{ labels.system }}<input v-model="syncDeviceDarkMode" type="checkbox" role="switch"/></label>
		<MkInfo v-if="isSafeMode" warn>{{ i18n.ts.themeIsDefaultBecauseSafeMode }}</MkInfo>
		<template v-else>
			<h2 :class="ui.sectionTitle"><i class="ti ti-palette" aria-hidden="true"></i>{{ labels.appearance }}</h2>
			<SearchMarker :keywords="['light', 'theme']">
				<label :class="ui.choice"><SearchLabel>{{ i18n.ts._communityPreferences.light }}</SearchLabel>
					<select v-model="lightThemeId">
						<option v-for="t in lightChoices" :key="t.id" :value="t.id">{{ themeName(t) }}</option>
					</select>
				</label>
			</SearchMarker>
			<SearchMarker :keywords="['dark', 'theme']">
				<label :class="ui.choice"><SearchLabel>{{ i18n.ts._communityPreferences.dark }}</SearchLabel>
					<select v-model="darkThemeId">
						<option v-for="t in darkChoices" :key="t.id" :value="t.id">{{ themeName(t) }}</option>
					</select>
				</label>
			</SearchMarker>
		</template>
	</div>
	<p :class="ui.hint">{{ labels.instant }}</p>
	<details v-reveal-search :class="ui.details">
		<summary>{{ i18n.ts.advancedSettings }}</summary>
		<div class="_gaps_m">
			<MkA to="/settings/theme/manage" :class="ui.row"><i class="ti ti-settings-2" aria-hidden="true"></i><span>{{ labels.manage }}</span><small v-if="themesCount">{{ themesCount }}</small><i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
			<MkA v-if="prefer.r.devMode.value" to="/theme-editor" :class="ui.row"><i class="ti ti-brush" aria-hidden="true"></i><span>{{ i18n.ts._toolbox.edit }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
			<MkA to="/settings/theme/install" :class="ui.row"><i class="ti ti-download" aria-hidden="true"></i><span>{{ labels.install }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
			<SearchMarker :keywords="['sync', 'themes', 'devices']">
				<MkSwitch :modelValue="themesSyncEnabled" @update:modelValue="changeThemesSyncEnabled">
					<template #label><i class="ti ti-cloud-cog"></i> <SearchLabel>{{ i18n.ts._settings.enableSyncThemesBetweenDevices }}</SearchLabel></template>
				</MkSwitch>
			</SearchMarker>
		</div>
	</details>
</SearchMarker>
</template>

<script lang="ts" setup>
import ui from './account.module.scss';
import { useRevealSearch } from './reveal-search.js';
import { computed, ref, watch } from 'vue';
import JSON5 from 'json5';
import defaultLightTheme from '@@/themes/l-wowcool.json5';
import defaultDarkTheme from '@@/themes/d-wowcool.json5';
import { isSafeMode } from '@@/js/config.js';
import type { Theme } from '@@/js/theme.js';
import MkSwitch from '@/components/MkSwitch.vue';
import MkInfo from '@/components/MkInfo.vue';
import { handleThemeInstallError, installTheme, themeName } from '@/theme.js';
import { $i } from '@/i.js';
import baseLight from '@@/themes/_light.json5';
import baseDark from '@@/themes/_dark.json5';
import { compile, getBuiltinThemes } from '@@/js/theme.js';
import { isDeviceDarkmode } from '@/utility/is-device-darkmode.js';
import { toggleDarkMode } from '@/utility/toggle-dark-mode.js';
import { store } from '@/store.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { uniqueBy } from '@/utility/array.js';
import { definePage } from '@/page.js';
import { prefer } from '@/preferences.js';
import { getPlainDragData } from '@/drag-and-drop.js';

const vRevealSearch = useRevealSearch();
const labels = i18n.ts._communityPreferences;

const installedThemes = prefer.r.themes;
const builtinThemes = ref<Theme[]>([]);
getBuiltinThemes().then(themes => {
	builtinThemes.value = themes;
});

const instanceDarkTheme = computed<Theme | null>(() => instance.defaultDarkTheme ? JSON5.parse(instance.defaultDarkTheme) : null);
const instanceLightTheme = computed<Theme | null>(() => instance.defaultLightTheme ? JSON5.parse(instance.defaultLightTheme) : null);
const themes = computed(() => uniqueBy([instanceDarkTheme.value, instanceLightTheme.value, defaultLightTheme, defaultDarkTheme, ...builtinThemes.value, ...installedThemes.value].filter(x => x != null), theme => theme.id));

const darkTheme = prefer.r.darkTheme;
const darkThemeId = computed({
	get() {
		return darkTheme.value ? darkTheme.value.id : defaultDarkTheme.id;
	},
	set(id) {
		const t = themes.value.find(x => x.id === id);
		if (t) { // テーマエディタでテーマを作成したときなどは、themesに反映されないため undefined になる
			prefer.commit('darkTheme', t);
		}
	},
});
const lightTheme = prefer.r.lightTheme;
const lightThemeId = computed({
	get() {
		return lightTheme.value ? lightTheme.value.id : defaultLightTheme.id;
	},
	set(id) {
		const t = themes.value.find(x => x.id === id);
		if (t) { // テーマエディタでテーマを作成したときなどは、themesに反映されないため undefined になる
			prefer.commit('lightTheme', t);
		}
	},
});

const syncDeviceDarkMode = prefer.model('syncDeviceDarkMode');
const themesCount = computed(() => installedThemes.value.length);

watch(syncDeviceDarkMode, () => {
	if (syncDeviceDarkMode.value) {
		store.set('darkMode', isDeviceDarkmode());
	}
});

const themesSyncEnabled = ref(prefer.isSyncEnabled('themes'));

function changeThemesSyncEnabled(value: boolean) {
	if (value) {
		prefer.enableSync('themes').then((res) => {
			if (res == null) return;
			if (res.enabled) themesSyncEnabled.value = true;
		});
	} else {
		prefer.disableSync('themes');
		themesSyncEnabled.value = false;
	}
}

function onDragover(ev: DragEvent) {
	if (!ev.dataTransfer) return;

	if (ev.dataTransfer.types[0] === 'text/plain') {
		ev.dataTransfer.dropEffect = 'copy';
	} else {
		ev.dataTransfer.dropEffect = 'none';
	}

	return false;
}

async function onDrop(ev: DragEvent) {
	if (!ev.dataTransfer) return;

	const code = getPlainDragData(ev);
	if (code != null) {
		try {
			await installTheme(code);
		} catch (err) {
			handleThemeInstallError(err);
		}
	}
}

const headerActions = computed(() => []);

const headerTabs = computed(() => []);

definePage(() => ({
	title: labels.appearance,
	icon: 'ti ti-palette',
}));

const lightChoices = computed(() => uniqueBy([lightTheme.value ?? defaultLightTheme, ...themes.value.filter(t => (t.base ?? t.kind) === 'light')], t => t.id));
const darkChoices = computed(() => uniqueBy([darkTheme.value ?? defaultDarkTheme, ...themes.value.filter(t => (t.base ?? t.kind) === 'dark')], t => t.id));
const modes = computed(() => [lightChoices.value[0], darkChoices.value[0]].map((theme, index) => {
	const dark = index === 1;
	const base = dark ? baseDark : baseLight;
	const palette = compile({ ...theme, props: { ...base.props, ...theme.props } });
	return { dark, theme, style: { backgroundColor: palette.panel, '--line': palette.divider, '--accent': palette.primaryButton } };
}));

</script>

<style module>
.modes {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 12px;
	padding: 10px 0;

	> button {
		display: grid;
		padding: 16px;
		gap: 9px;
		background: var(--MI_THEME-bg);
		border-radius: 13px;

		&[aria-pressed=true] { box-shadow: inset 0 0 0 2px var(--MI_THEME-brand); }
		> span {
			display: grid;
			gap: 10px;
			padding: 14px;
			border-radius: 10px;

			&::before, &::after { content: ''; height: 6px; border-radius: 4px; }
			&::before { order: 1; background: var(--line); }
			&::after { order: 2; width: 60%; background: var(--accent); }
		}
	}
}

</style>
