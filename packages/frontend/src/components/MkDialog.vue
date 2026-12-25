<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModal ref="modal" :preferType="sheet ? 'drawer' : 'dialog'" :zPriority="'high'" @click="onBgClick" @closed="emit('closed')" @esc="cancel()">
	<div :class="[$style.root, { [$style.sheet]: sheet }]" role="dialog" :aria-label="title ?? text ?? undefined">
		<div v-if="icon" :class="$style.icon">
			<i :class="icon"></i>
		</div>
		<div
			v-else-if="!input && !select"
			:class="$style.icon"
			:data-type="type"
		>
			<MkSystemIcon v-if="type === 'success'" :class="$style.iconInner" type="success"/>
			<MkSystemIcon v-else-if="type === 'error'" :class="$style.iconInner" type="error"/>
			<MkSystemIcon v-else-if="type === 'warning'" :class="$style.iconInner" type="warn"/>
			<MkSystemIcon v-else-if="type === 'info'" :class="$style.iconInner" type="info"/>
			<MkSystemIcon v-else-if="type === 'question'" :class="$style.iconInner" type="question"/>
			<MkLoading v-else-if="type === 'waiting'" :class="$style.iconInner" :em="true"/>
		</div>
		<header v-if="title" :class="$style.title" class="_selectable"><Mfm :text="title"/></header>
		<div v-if="text" :class="$style.text" class="_selectable">
			<div v-if="plainText" :class="$style.plainText">{{ text }}</div>
			<Mfm v-else :text="text"/>
		</div>
		<MkInput v-if="input" v-model="inputValue" autofocus :type="input.type || 'text'" :placeholder="input.placeholder || undefined" :autocomplete="input.autocomplete" @keydown="onInputKeydown">
			<template v-if="input.type === 'password'" #prefix><i class="ti ti-lock"></i></template>
			<template #caption>
				<span v-if="okButtonDisabledReason === 'charactersExceeded'" v-text="i18n.tsx._dialog.charactersExceeded({ current: (inputValue as string)?.length ?? 0, max: input.maxLength ?? 'NaN' })"></span>
				<span v-else-if="okButtonDisabledReason === 'charactersBelow'" v-text="i18n.tsx._dialog.charactersBelow({ current: (inputValue as string)?.length ?? 0, min: input.minLength ?? 'NaN' })"></span>
			</template>
		</MkInput>
		<MkSelect v-if="select" v-model="selectedValue" :items="selectDef" autofocus></MkSelect>
		<div v-if="(showOkButton || showCancelButton) && !actions" :class="$style.buttons">
			<MkButton v-if="showCancelButton || input || select" data-testid="modal-dialog-cancel" inline rounded :autofocus="danger" @click="cancel">{{ cancelText ?? i18n.ts.cancel }}</MkButton>
			<MkButton v-if="showOkButton" data-testid="modal-dialog-ok" inline primary rounded :danger="danger" :autofocus="!input && !select && !danger" :disabled="okButtonDisabledReason != null" @click="ok">{{ okText ?? ((showCancelButton || input || select) ? i18n.ts.ok : i18n.ts.gotIt) }}</MkButton>
		</div>
		<div v-if="actions" :class="$style.buttons">
			<MkButton v-for="action in actions" :key="action.text" inline rounded :primary="action.primary" :danger="action.danger" @click="() => { action.callback(); modal?.close(); }">{{ action.text }}</MkButton>
		</div>
	</div>
</MkModal>
</template>

<script lang="ts">
export type Result = string | number | true | null;
export type MkDialogReturnType<T = Result> = { canceled: true, result: undefined } | { canceled: false, result: T };
</script>

<script lang="ts" setup>
import { ref, useTemplateRef, computed } from 'vue';
import MkModal from '@/components/MkModal.vue';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import MkSelect from '@/components/MkSelect.vue';
import type { MkSelectItem } from '@/components/MkSelect.vue';
import type { OptionValue } from '@/types/option-value.js';
import { useMkSelect } from '@/composables/use-mkselect.js';
import { i18n } from '@/i18n.js';

type Input = {
	type?: 'text' | 'number' | 'password' | 'email' | 'url' | 'date' | 'time' | 'search' | 'datetime-local';
	placeholder?: string | null;
	autocomplete?: string;
	default: string | number | null;
	minLength?: number;
	maxLength?: number;
};

type Select = {
	items: MkSelectItem[];
	default: OptionValue | null;
};

const props = withDefaults(defineProps<{
	type?: 'success' | 'error' | 'warning' | 'info' | 'question' | 'waiting';
	title?: string;
	text?: string;
	plainText?: boolean;
	input?: Input;
	select?: Select;
	icon?: string;
	actions?: {
		text: string;
		primary?: boolean,
		danger?: boolean,
		callback: (...args: unknown[]) => void;
	}[];
	showOkButton?: boolean;
	showCancelButton?: boolean;
	danger?: boolean;
	cancelableByBgClick?: boolean;
	okText?: string;
	cancelText?: string;
}>(), {
	type: 'info',
	showOkButton: true,
	showCancelButton: false,
	cancelableByBgClick: true,
});

const sheet = window.matchMedia('(max-width: 600px)').matches && Boolean(props.input || props.select || props.showCancelButton);

const emit = defineEmits<{
	(ev: 'done', v: MkDialogReturnType): void;
	(ev: 'closed'): void;
}>();

const modal = useTemplateRef('modal');

const inputValue = ref<string | number | null>(props.input?.default ?? null);

const okButtonDisabledReason = computed<null | 'charactersExceeded' | 'charactersBelow'>(() => {
	if (props.input) {
		if (props.input.minLength) {
			if (inputValue.value == null || (inputValue.value as string).length < props.input.minLength) {
				return 'charactersBelow';
			}
		}
		if (props.input.maxLength) {
			if (inputValue.value && (inputValue.value as string).length > props.input.maxLength) {
				return 'charactersExceeded';
			}
		}
	}

	return null;
});

const {
	def: selectDef,
	model: selectedValue,
} = useMkSelect({
	items: computed(() => props.select?.items ?? []),
	initialValue: props.select?.default ?? null,
});

// overload function を使いたいので lint エラーを無視する
function done(canceled: true): void;
function done(canceled: false, result: Result): void; // eslint-disable-line no-redeclare

function done(canceled: boolean, result?: Result): void { // eslint-disable-line no-redeclare
	emit('done', { canceled, result } as MkDialogReturnType);
	modal.value?.close();
}

async function ok() {
	if (!props.showOkButton) return;

	const result =
		props.input ? inputValue.value :
		props.select ? selectedValue.value :
		true;
	done(false, result);
}

function cancel() {
	done(true);
}

function onBgClick() {
	if (props.cancelableByBgClick) cancel();
}

function onInputKeydown(evt: KeyboardEvent) {
	if (evt.isComposing || evt.keyCode === 229 || evt.defaultPrevented) return;
	if (evt.key === 'Escape') {
		evt.stopPropagation();
		cancel();
		return;
	}
	if (evt.key === 'Enter' && okButtonDisabledReason.value === null) {
		evt.preventDefault();
		evt.stopPropagation();
		ok();
	}
}
</script>

<style lang="scss" module>
.root {
	position: relative;
	margin: auto;
	padding: 26px 24px;
	width: min(420px, 100%);
	max-height: calc(100dvh - 48px);
	overflow: auto;
	overflow-wrap: anywhere;
	--MI-formHeight: 49px;
	--MI-controlRadius: 12px;
	--MI-formFieldBg: var(--MI_THEME-bg);
	--MI-formBorder: var(--MI_THEME-divider);
	max-width: 480px;
	box-sizing: border-box;
	text-align: center;
	background: var(--MI_THEME-panel);
	border-radius: 16px;
}

.sheet {
	width: 100%;
	max-width: none;
	border-radius: 22px 22px 0 0;
	padding: 20px 20px max(22px, env(safe-area-inset-bottom));
	.title { padding-bottom: 14px; border-bottom: 1px solid var(--MI_THEME-divider); margin-bottom: 18px; }
}

.icon {
	font-size: 24px;

	& + .title {
		margin-top: 8px;
	}
}

.icon[data-type=warning], .icon[data-type=question] {
	display: grid;
	place-items: center;
	width: 56px;
	height: 56px;
	margin-inline: auto;
	border-radius: 50%;
	background: var(--MI_THEME-accentedBg);
	&[data-type=warning] { background: color-mix(in srgb, var(--MI_THEME-warn) 12%, transparent); }
}

.iconInner {
	width: 34px;
	max-width: 100%;
	display: block;
	margin: 0 auto;
}

.title {
	margin: 0 0 8px 0;
	font-weight: bold;
	font-size: var(--MI-sectionTitle);
	line-height: 1.5;
	text-wrap: balance;

	& + .text {
		margin-top: 8px;
	}
}

.text {
	margin: 16px 0 0;
	line-height: 1.65;
	text-wrap: pretty;
	overflow-wrap: anywhere;
}

.plainText {
	white-space: pre-wrap;
	overflow-wrap: anywhere;
	max-height: 40dvh;
	overflow-y: auto;
	text-align: start;
}

.buttons {
	margin-top: 22px;
	> * { flex: 1 1 100px; min-height: var(--MI-touchTarget); }
	display: flex;
	gap: 8px;
	flex-wrap: wrap;
	justify-content: center;
}
</style>
