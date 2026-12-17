<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader :actions="headerActions">
	<div :class="ui.form">
		<div :class="$style.heading">
			<strong>{{ labels.palette }}</strong>
			<button type="button" class="_textButton" :disabled="!valid" @click="showPreview">{{ labels.sample }}</button>
		</div>
		<div :class="$style.palette">
			<div v-for="(color, index) in palette" :key="index" :style="{ backgroundColor: color }" :title="color"></div>
		</div>
		<label :class="ui.field">
			{{ labels.name }}
			<input v-model="theme.name" :disabled="codeDirty"/>
		</label>
		<label v-for="field in fields" :key="field.key" :class="ui.field">
			{{ field.title }}
			<span :class="$style.colorField">
				<input :value="colors[field.key]" :disabled="codeDirty" :aria-invalid="!isHex(colors[field.key])" spellcheck="false" @input="updateColor(field.key, ($event.target as HTMLInputElement).value)"/>
				<input type="color" :value="isHex(colors[field.key]) ? colors[field.key] : '#000000'" :aria-label="field.title" :disabled="codeDirty" @input="updateColor(field.key, ($event.target as HTMLInputElement).value)"/>
			</span>
		</label>
		<div v-if="!validColors" role="alert">{{ labels.hex }}</div>
		<div v-if="codeDirty" role="status">{{ labels.unsaved }}</div>
		<button class="_button" :class="ui.submit" :disabled="!valid || saving" @click="saveAs">{{ (theme.base === 'dark') === store.r.darkMode.value ? labels.save : i18n.ts.saveAs + ' · ' + (theme.base === 'dark' ? i18n.ts.dark : i18n.ts.light) }}</button>

		<MkFolder>
			<template #icon><i class="ti ti-palette"></i></template>
			<template #label>{{ labels.pick }}</template>
			<div class="_gaps">
				<fieldset v-for="group in presets" :key="group.label" :class="$style.presets" :disabled="codeDirty || !validColors">
					<legend>{{ group.label }}</legend>
					<button v-for="option in group.items" :key="option.color" type="button" class="_button" :aria-label="option.color" :title="option.color" :style="{ backgroundColor: option.color }" :aria-pressed="option.selected" @click="option.select"></button>
				</fieldset>
			</div>
		</MkFolder>
		<MkFolder>
			<template #icon><i class="ti ti-code"></i></template>
			<template #label>{{ i18n.ts.editCode }}</template>
			<div class="_gaps_m">
				<MkCodeEditor v-model="themeCode" lang="json5">
					<template #label>{{ i18n.ts._theme.code }}</template>
				</MkCodeEditor>
				<div class="_buttons">
					<MkButton primary rounded :disabled="!codeDirty" @click="applyThemeCode">{{ i18n.ts.apply }}</MkButton>
					<MkButton rounded :disabled="!codeDirty" @click="themeCode = serialized">{{ i18n.ts.cancel }}</MkButton>
				</div>
			</div>
		</MkFolder>
		<MkFolder>
			<template #label>{{ i18n.ts.addDescription }}</template>
			<label :class="ui.field">
				{{ i18n.ts._theme.description }}
				<textarea v-model="theme.desc" :disabled="codeDirty"></textarea>
			</label>
		</MkFolder>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { watch, ref, computed, onBeforeUnmount, onDeactivated } from 'vue';
import { toUnicode } from 'punycode.js';
import tinycolor from 'tinycolor2';
import JSON5 from 'json5';
import lightTheme from '@@/themes/_light.json5';
import darkTheme from '@@/themes/_dark.json5';
import { host } from '@@/js/config.js';
import { parseThemeCode } from '@@/js/theme-code.js';
import { compile, getBuiltinThemes } from '@@/js/theme.js';
import type { Theme } from '@@/js/theme.js';
import { genId } from '@/utility/id.js';
import MkButton from '@/components/MkButton.vue';
import MkCodeEditor from '@/components/MkCodeEditor.vue';
import ui from './creator.module.scss';
import MkFolder from '@/components/MkFolder.vue';
import { ensureSignin } from '@/i.js';
import { addTheme, handleThemeInstallError, themeManager, themeName } from '@/theme.js';
import { deepClone } from '@/utility/clone.js';
import * as os from '@/os.js';
import { store } from '@/store.js';
import { i18n } from '@/i18n.js';
import { useLeaveGuard } from '@/composables/use-leave-guard.js';
import { definePage } from '@/page.js';
import { prefer } from '@/preferences.js';

const $i = ensureSignin();

const bgColors = [
	{ color: '#f5f5f5', kind: 'light', forPreview: '#f5f5f5' },
	{ color: '#f0eee9', kind: 'light', forPreview: '#f3e2b9' },
	{ color: '#e9eff0', kind: 'light', forPreview: '#bfe3e8' },
	{ color: '#f0e9ee', kind: 'light', forPreview: '#f1d1e8' },
	{ color: '#dce2e0', kind: 'light', forPreview: '#a4dccc' },
	{ color: '#e2e0dc', kind: 'light', forPreview: '#d8c7a5' },
	{ color: '#d5dbe0', kind: 'light', forPreview: '#b0cae0' },
	{ color: '#dad5d5', kind: 'light', forPreview: '#d6afaf' },
	{ color: '#2b2b2b', kind: 'dark', forPreview: '#444444' },
	{ color: '#362e29', kind: 'dark', forPreview: '#735c4d' },
	{ color: '#303629', kind: 'dark', forPreview: '#506d2f' },
	{ color: '#293436', kind: 'dark', forPreview: '#258192' },
	{ color: '#2e2936', kind: 'dark', forPreview: '#504069' },
	{ color: '#252722', kind: 'dark', forPreview: '#3c462f' },
	{ color: '#212525', kind: 'dark', forPreview: '#303e3e' },
	{ color: '#191919', kind: 'dark', forPreview: '#272727' },
] as const;
const accentColors = ['#e36749', '#f29924', '#98c934', '#34c9a9', '#34a1c9', '#606df7', '#8d34c9', '#e84d83'];
const fgColors = [
	{ color: 'none', forLight: '#5f5f5f', forDark: '#dadada', forPreview: null },
	{ color: 'red', forLight: '#7f6666', forDark: '#e4d1d1', forPreview: '#ca4343' },
	{ color: 'yellow', forLight: '#736955', forDark: '#e0d5c0', forPreview: '#d49923' },
	{ color: 'green', forLight: '#586d5b', forDark: '#d1e4d4', forPreview: '#4cbd5c' },
	{ color: 'cyan', forLight: '#5d7475', forDark: '#d1e3e4', forPreview: '#2abdc3' },
	{ color: 'blue', forLight: '#676880', forDark: '#d1d2e4', forPreview: '#7275d8' },
	{ color: 'pink', forLight: '#84667d', forDark: '#e4d1e0', forPreview: '#b12390' },
];

const props = defineProps<{ themeId?: string }>();
const labels = i18n.ts._toolbox;
const source = props.themeId
	? [...prefer.s.themes, ...await getBuiltinThemes()].find(item => item.id === props.themeId)
	: themeManager.theme;
const theme = ref<Theme>({
	...deepClone(source ?? (store.s.darkMode ? darkTheme : lightTheme)),
	id: genId(),
	name: source ? themeName(source) : i18n.ts.theme,
	author: `@${$i.username}@${toUnicode(host)}`,
	base: source?.base ?? (store.s.darkMode ? 'dark' : 'light'),
});

function resolveColors(value: Theme) {
	const base = value.base === 'dark' ? darkTheme : lightTheme;
	return compile({ ...value, props: { ...base.props, ...value.props } });
}

const fields = [
	{ key: 'accent', title: i18n.ts.accentColor },
	{ key: 'bg', title: i18n.ts.backgroundColor },
	{ key: 'panel', title: labels.panel },
] as const;
type ColorKey = typeof fields[number]['key'];

function readColors() {
	const resolved = resolveColors(theme.value);
	return {
		accent: tinycolor(resolved.accent).toHexString().toUpperCase(),
		bg: tinycolor(resolved.bg).toHexString().toUpperCase(),
		panel: tinycolor(resolved.panel).toHexString().toUpperCase(),
	};
}

const colors = ref(readColors());
const serialized = computed(() => JSON5.stringify(theme.value, null, '	'));
const themeCode = ref(serialized.value);
const codeDirty = computed(() => themeCode.value !== serialized.value);
const changed = ref(false);
const saving = ref(false);
const isHex = (value: string) => /^#[0-9a-f]{6}$/i.test(value);
const validColors = computed(() => fields.every(field => isHex(colors.value[field.key])));
const valid = computed(() => validColors.value && theme.value.name.trim().length > 0 && !codeDirty.value);
const palette = computed(() => {
	const { accent, bg, panel } = readColors();
	return [accent, tinycolor(accent).darken(12).toHexString(), tinycolor.mix(accent, panel, 88).toHexString(), bg, panel];
});

useLeaveGuard(changed);
watch(serialized, (next, previous) => {
	if (themeCode.value === previous) themeCode.value = next;
	changed.value = true;
}, { flush: 'sync' });
watch(codeDirty, dirty => {
	if (dirty) changed.value = true;
});

function updateColor(key: ColorKey, value: string) {
	colors.value[key] = value;
	if (!isHex(value)) return;
	theme.value.props[key] = value;
	if (key === 'accent' && theme.value.props.primaryButton === '@brand') theme.value.props.brand = value;
	const resolved = readColors();
	for (const field of fields) {
		if (field.key !== key && isHex(colors.value[field.key])) colors.value[field.key] = resolved[field.key];
	}
}

function setBackground(option: typeof bgColors[number]) {
	if (!validColors.value) return;
	if (theme.value.base !== option.kind) {
		const base = option.kind === 'dark' ? darkTheme : lightTheme;
		const accent = readColors().accent;
		theme.value = { ...theme.value, base: option.kind, props: { ...base.props, accent } };
		colors.value = readColors();
	}
	updateColor('bg', option.color);
}

const presets = computed(() => [{
	label: i18n.ts.backgroundColor,
	items: bgColors.map(option => ({ color: option.color, selected: colors.value.bg.toLowerCase() === option.color, select: () => setBackground(option) })),
}, {
	label: i18n.ts.accentColor,
	items: accentColors.map(color => ({ color, selected: colors.value.accent.toLowerCase() === color, select: () => updateColor('accent', color) })),
}, {
	label: i18n.ts.textColor,
	items: fgColors.map(option => {
		const color = theme.value.base === 'light' ? option.forLight : option.forDark;
		return { color, selected: theme.value.props.fg === color, select: () => { theme.value.props.fg = color; } };
	}),
}]);

function showPreview() {
	if (!valid.value) return;
	themeManager.previewTheme(theme.value);
	os.pageWindow('/preview');
}

function endPreview() {
	if (themeManager.isPreviewMode && themeManager.currentThemeId === theme.value.id) themeManager.clearPreview();
}

onBeforeUnmount(endPreview);
onDeactivated(endPreview);

function applyThemeCode() {
	try {
		const parsed = parseThemeCode(themeCode.value);
		resolveColors(parsed);
		theme.value = { ...parsed, id: theme.value.id };
		colors.value = readColors();
		themeCode.value = serialized.value;
	} catch {
		os.alert({ type: 'error', text: i18n.ts._theme.invalid });
	}
}

async function saveAs() {
	if (saving.value || !valid.value) return;
	saving.value = true;
	try {
		const copy = deepClone({ ...theme.value, id: genId(), name: theme.value.name.trim() });
		await addTheme(copy);
		prefer.commit(copy.base === 'dark' ? 'darkTheme' : 'lightTheme', copy);
		endPreview();
		if ((copy.base === 'dark') === store.s.darkMode) themeManager.updateTheme(copy);
		changed.value = false;
		os.alert({ type: 'success', text: i18n.tsx._theme.installed({ name: copy.name }) });
	} catch (error) {
		handleThemeInstallError(error);
	} finally {
		saving.value = false;
	}
}

const headerActions = computed(() => [{ icon: 'ti ti-eye', text: i18n.ts.preview, handler: showPreview, disabled: !valid.value }]);
definePage(() => ({ title: labels.edit, icon: 'ti ti-palette' }));
</script>

<style lang="scss" module>
.heading {
	display: flex;
	align-items: center;
	justify-content: space-between;
	button { min-height: 36px; font-weight: 600; }
}
.palette {
	display: grid;
	grid-template-columns: repeat(5, 1fr);
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 14px;
	overflow: hidden;
	height: 54px;
}
.colorField {
	position: relative;
	input:first-child { padding-inline-end: 65px; }
	input[type=color] {
		position: absolute;
		inset-inline-end: 4px;
		top: 3px;
		width: 44px;
		min-height: 44px;
		height: 44px;
		padding: 6px;
		border: 0;
		cursor: pointer;
	}
}
.presets {
	border: 0;
	padding: 0;
	margin: 0;
	min-width: 0;
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	legend { margin-bottom: 10px; }
	button {
		width: 44px;
		height: 44px;
		border-radius: 12px;
		border: 1px solid var(--MI_THEME-divider);
		&[aria-pressed=true] { outline: 2px solid var(--MI_THEME-accent); outline-offset: 2px; }
	}
}
</style>
