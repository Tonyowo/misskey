<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<SearchMarker v-slot="{ isParentOfTarget }" path="/settings/theme" :label="i18n.ts._communityPreferences.appearance" :keywords="['theme']" icon="ti ti-palette">
	<div @dragover.prevent.stop="onDragover" @drop.prevent.stop="onDrop">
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
			<label :class="ui.field">{{ labels.light }}
				<select v-model="lightThemeId">
					<option v-for="t in lightChoices" :key="t.id" :value="t.id">{{ themeName(t) }}</option>
				</select>
			</label>
			<label :class="ui.field">{{ labels.dark }}
				<select v-model="darkThemeId">
					<option v-for="t in darkChoices" :key="t.id" :value="t.id">{{ themeName(t) }}</option>
				</select>
			</label>
		</template>
		<MkA to="/settings/theme/manage" :class="ui.row"><i class="ti ti-palette" aria-hidden="true"></i><span>{{ labels.manage }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		<MkA to="/theme-editor" :class="ui.row"><i class="ti ti-brush" aria-hidden="true"></i><span>{{ i18n.ts._toolbox.edit }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		<MkA to="/settings/theme/install" :class="ui.row"><i class="ti ti-palette" aria-hidden="true"></i><span>{{ labels.install }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
	</div>
	<p :class="ui.hint">{{ labels.instant }}</p>
	<details :class="ui.details" :open="isParentOfTarget">
		<summary>{{ i18n.ts.advancedSettings }}</summary>
		<div class="_gaps_m">
			<div v-if="!isSafeMode" class="_gaps">
				<template v-if="!store.r.darkMode.value">
					<SearchMarker :keywords="['light', 'theme']">
						<MkFolder :defaultOpen="true" :max-height="500">
							<template #icon><i class="ti ti-sun"></i></template>
							<template #label><SearchLabel>{{ i18n.ts.themeForLightMode }}</SearchLabel></template>
							<template #caption>{{ lightThemeName }}</template>

							<div class="_gaps_m">
								<FormSection v-if="instanceLightTheme != null" first>
									<template #label>{{ i18n.ts._theme.instanceTheme }}</template>
									<div :class="$style.themeSelect">
										<div :class="$style.themeItemOuter">
											<input
												:id="`themeRadio_${instanceLightTheme.id}`"
												v-model="lightThemeId"
												type="radio"
												name="lightTheme"
												:class="$style.themeRadio"
												:value="instanceLightTheme.id"
											/>
											<label :for="`themeRadio_${instanceLightTheme.id}`" :class="$style.themeItemRoot" class="_button" draggable="true" @dragstart="onThemeDragstart($event, instanceLightTheme)" @contextmenu.prevent.stop="onThemeContextmenu(instanceLightTheme, $event)">
												<MkThemePreview :theme="instanceLightTheme" :class="$style.themeItemPreview"/>
												<div :class="$style.themeItemCaption">{{ instanceLightTheme.name }}</div>
											</label>
										</div>
									</div>
								</FormSection>

								<FormSection v-if="installedLightThemes.length > 0" :first="instanceLightTheme == null">
									<template #label>{{ i18n.ts._theme.installedThemes }}</template>
									<div :class="$style.themeSelect">
										<div v-for="theme in installedLightThemes" :class="$style.themeItemOuter">
											<input
												:id="`themeRadio_${theme.id}`"
												v-model="lightThemeId"
												type="radio"
												name="lightTheme"
												:class="$style.themeRadio"
												:value="theme.id"
											/>
											<label :for="`themeRadio_${theme.id}`" :class="$style.themeItemRoot" class="_button" draggable="true" @dragstart="onThemeDragstart($event, theme)" @contextmenu.prevent.stop="onThemeContextmenu(theme, $event)">
												<MkThemePreview :theme="theme" :class="$style.themeItemPreview"/>
												<div :class="$style.themeItemCaption">{{ themeName(theme) }}</div>
											</label>
										</div>
									</div>
								</FormSection>

								<FormSection :first="installedLightThemes.length === 0 && instanceLightTheme == null">
									<template #label>{{ i18n.ts._theme.builtinThemes }}</template>
									<div :class="$style.themeSelect">
										<div v-for="theme in builtinLightThemes" :class="$style.themeItemOuter">
											<input
												:id="`themeRadio_${theme.id}`"
												v-model="lightThemeId"
												type="radio"
												name="lightTheme"
												:class="$style.themeRadio"
												:value="theme.id"
											/>
											<label :for="`themeRadio_${theme.id}`" :class="$style.themeItemRoot" class="_button" draggable="true" @dragstart="onThemeDragstart($event, theme)" @contextmenu.prevent.stop="onThemeContextmenu(theme, $event)">
												<MkThemePreview :theme="theme" :class="$style.themeItemPreview"/>
												<div :class="$style.themeItemCaption">{{ themeName(theme) }}</div>
											</label>
										</div>
									</div>
								</FormSection>
							</div>
						</MkFolder>
					</SearchMarker>
				</template>
				<template v-else>
					<SearchMarker :keywords="['dark', 'theme']">
						<MkFolder :defaultOpen="true" :max-height="500">
							<template #icon><i class="ti ti-moon"></i></template>
							<template #label><SearchLabel>{{ i18n.ts.themeForDarkMode }}</SearchLabel></template>
							<template #caption>{{ darkThemeName }}</template>

							<div class="_gaps_m">
								<FormSection v-if="instanceDarkTheme != null" first>
									<template #label>{{ i18n.ts._theme.instanceTheme }}</template>
									<div :class="$style.themeSelect">
										<div :class="$style.themeItemOuter">
											<input
												:id="`themeRadio_${instanceDarkTheme.id}`"
												v-model="darkThemeId"
												type="radio"
												name="darkTheme"
												:class="$style.themeRadio"
												:value="instanceDarkTheme.id"
											/>
											<label :for="`themeRadio_${instanceDarkTheme.id}`" :class="$style.themeItemRoot" class="_button" draggable="true" @dragstart="onThemeDragstart($event, instanceDarkTheme)" @contextmenu.prevent.stop="onThemeContextmenu(instanceDarkTheme, $event)">
												<MkThemePreview :theme="instanceDarkTheme" :class="$style.themeItemPreview"/>
												<div :class="$style.themeItemCaption">{{ instanceDarkTheme.name }}</div>
											</label>
										</div>
									</div>
								</FormSection>

								<FormSection v-if="installedDarkThemes.length > 0" :first="instanceDarkTheme == null">
									<template #label>{{ i18n.ts._theme.installedThemes }}</template>
									<div :class="$style.themeSelect">
										<div v-for="theme in installedDarkThemes" :class="$style.themeItemOuter">
											<input
												:id="`themeRadio_${theme.id}`"
												v-model="darkThemeId"
												type="radio"
												name="darkTheme"
												:class="$style.themeRadio"
												:value="theme.id"
											/>
											<label :for="`themeRadio_${theme.id}`" :class="$style.themeItemRoot" class="_button" draggable="true" @dragstart="onThemeDragstart($event, theme)" @contextmenu.prevent.stop="onThemeContextmenu(theme, $event)">
												<MkThemePreview :theme="theme" :class="$style.themeItemPreview"/>
												<div :class="$style.themeItemCaption">{{ themeName(theme) }}</div>
											</label>
										</div>
									</div>
								</FormSection>

								<FormSection :first="installedDarkThemes.length === 0 && instanceDarkTheme == null">
									<template #label>{{ i18n.ts._theme.builtinThemes }}</template>
									<div :class="$style.themeSelect">
										<div v-for="theme in builtinDarkThemes" :class="$style.themeItemOuter">
											<input
												:id="`themeRadio_${theme.id}`"
												v-model="darkThemeId"
												type="radio"
												name="darkTheme"
												:class="$style.themeRadio"
												:value="theme.id"
											/>
											<label :for="`themeRadio_${theme.id}`" :class="$style.themeItemRoot" class="_button" draggable="true" @dragstart="onThemeDragstart($event, theme)" @contextmenu.prevent.stop="onThemeContextmenu(theme, $event)">
												<MkThemePreview :theme="theme" :class="$style.themeItemPreview"/>
												<div :class="$style.themeItemCaption">{{ themeName(theme) }}</div>
											</label>
										</div>
									</div>
								</FormSection>
							</div>
						</MkFolder>
					</SearchMarker>
				</template>
			</div>

			<SearchMarker :keywords="['sync', 'themes', 'devices']">
				<MkSwitch :modelValue="themesSyncEnabled" @update:modelValue="changeThemesSyncEnabled">
					<template #label><i class="ti ti-cloud-cog"></i> <SearchLabel>{{ i18n.ts._settings.enableSyncThemesBetweenDevices }}</SearchLabel></template>
				</MkSwitch>
			</SearchMarker>

			<FormSection>
				<div class="_formLinksGrid">
					<FormLink to="/settings/theme/manage"><template #icon><i class="ti ti-tool"></i></template>{{ i18n.ts._theme.manage }}<template #suffix>{{ themesCount }}</template></FormLink>
					<FormLink to="https://assets.misskey.io/theme/list" external><template #icon><i class="ti ti-world"></i></template>{{ i18n.ts._theme.explore }}</FormLink>
					<FormLink to="/settings/theme/install"><template #icon><i class="ti ti-download"></i></template>{{ i18n.ts._theme.install }}</FormLink>
				</div>
			</FormSection>
		</div>
	</details>
</SearchMarker>
</template>

<script lang="ts" setup>
import ui from './account.module.scss';
import { computed, ref, watch } from 'vue';
import JSON5 from 'json5';
import defaultLightTheme from '@@/themes/l-wowcool.json5';
import defaultDarkTheme from '@@/themes/d-wowcool.json5';
import { isSafeMode } from '@@/js/config.js';
import type { Theme } from '@@/js/theme.js';
import * as os from '@/os.js';
import MkSwitch from '@/components/MkSwitch.vue';
import FormSection from '@/components/form/section.vue';
import FormLink from '@/components/form/link.vue';
import MkFolder from '@/components/MkFolder.vue';
import MkThemePreview from '@/components/MkThemePreview.vue';
import MkInfo from '@/components/MkInfo.vue';
import { handleThemeInstallError, installTheme, removeTheme, themeName } from '@/theme.js';
import { $i } from '@/i.js';
import baseLight from '@@/themes/_light.json5';
import baseDark from '@@/themes/_dark.json5';
import { compile, getBuiltinThemes } from '@@/js/theme.js';
import { isDeviceDarkmode } from '@/utility/is-device-darkmode.js';
import { store } from '@/store.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { uniqueBy } from '@/utility/array.js';
import { definePage } from '@/page.js';
import { prefer } from '@/preferences.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { checkDragDataType, getDragData, getPlainDragData, setDragData, setPlainDragData } from '@/drag-and-drop.js';

const labels = i18n.ts._communityPreferences;

const installedThemes = prefer.r.themes;
const builtinThemes = ref<Theme[]>([]);
getBuiltinThemes().then(themes => {
	builtinThemes.value = themes;
});

const instanceDarkTheme = computed<Theme | null>(() => instance.defaultDarkTheme ? JSON5.parse(instance.defaultDarkTheme) : null);
const installedDarkThemes = computed(() => installedThemes.value.filter(t => t.base === 'dark' || t.kind === 'dark'));
const builtinDarkThemes = computed(() => builtinThemes.value.filter(t => t.base === 'dark' || t.kind === 'dark'));
const instanceLightTheme = computed<Theme | null>(() => instance.defaultLightTheme ? JSON5.parse(instance.defaultLightTheme) : null);
const installedLightThemes = computed(() => installedThemes.value.filter(t => t.base === 'light' || t.kind === 'light'));
const builtinLightThemes = computed(() => builtinThemes.value.filter(t => t.base === 'light' || t.kind === 'light'));
const themes = computed(() => uniqueBy([instanceDarkTheme.value, instanceLightTheme.value, ...builtinThemes.value, ...installedThemes.value].filter(x => x != null), theme => theme.id));

const darkTheme = prefer.r.darkTheme;
const darkThemeName = computed(() => themeName(darkTheme.value ?? defaultDarkTheme));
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
const lightThemeName = computed(() => themeName(lightTheme.value ?? defaultLightTheme));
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

async function toggleDarkMode() {
	const value = !store.r.darkMode.value;
	if (syncDeviceDarkMode.value) {
		const { canceled } = await os.confirm({
			type: 'question',
			text: i18n.tsx.switchDarkModeManuallyWhenSyncEnabledConfirm({ x: i18n.ts.syncDeviceDarkMode }),
		});
		if (canceled) return;

		syncDeviceDarkMode.value = false;
		store.set('darkMode', value);
	} else {
		store.set('darkMode', value);
	}
}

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

function onThemeContextmenu(theme: Theme, ev: PointerEvent) {
	os.contextMenu([{
		type: 'label',
		text: themeName(theme),
	}, {
		icon: 'ti ti-clipboard',
		text: i18n.ts._theme.copyThemeCode,
		action: () => {
			copyToClipboard(JSON5.stringify(theme, null, '\t'));
		},
	}, ...installedThemes.value.includes(theme) ? [{
		icon: 'ti ti-trash',
		text: i18n.ts.uninstall,
		danger: true,
		action: () => {
			removeTheme(theme);
		},
	}] : []], ev);
}

function onThemeDragstart(ev: DragEvent, theme: Theme) {
	if (!ev.dataTransfer) return;

	ev.dataTransfer.effectAllowed = 'copy';
	setPlainDragData(ev, JSON5.stringify(theme, null, '\t'));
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
	padding: 14px 0;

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

.themeSelect {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
	gap: var(--MI-margin);
}

.themeItemOuter {
	position: relative;
}

.themeRadio {
	position: absolute;
	clip: rect(0, 0, 0, 0);
	pointer-events: none;
}

.themeItemRoot {
	position: relative;
	display: block;
	overflow: clip;
	box-sizing: border-box;
	border: 2px solid var(--MI_THEME-divider);
	border-radius: var(--MI-radius);
}

.themeRadio:focus-visible + .themeItemRoot {
	outline: 2px solid var(--MI_THEME-focus);
	outline-offset: 2px;
}

.themeRadio:checked + .themeItemRoot {
	border-color: var(--MI_THEME-accent);
}

.themeItemPreview {
	display: block;
	width: calc(100% + 2px);
	height: auto;
	margin-left: -1px;
	border-bottom: 1px solid var(--MI_THEME-divider);
}

.themeItemCaption {
	box-sizing: border-box;
	padding: 8px 12px;
	text-align: center;
	font-size: 80%;
}
</style>
