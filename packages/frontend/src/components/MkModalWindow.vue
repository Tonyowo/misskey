<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModal ref="modal" v-slot="{ type }" :returnFocusTo="opener" :preferType="!branded && (deviceKind === 'smartphone' || compact) ? 'drawer' : 'dialog'" @click="onBgClick" @closed="onClosed" @esc="emit('esc')">
	<div
		ref="rootEl"
		:data-auth-window="auth || undefined"
		role="dialog" aria-modal="true" :aria-label="authTitle" :aria-labelledby="authTitle ? undefined : titleId" tabindex="-1"
		:class="[$style.root, !branded ? $style.sheet : null, branded ? $style.branded : null, type === 'drawer' ? $style.asDrawer : null, height == null ? $style.autoHeight : null]"
		:style="{ width: type === 'drawer' ? '' : `${width}px`, height: type === 'drawer' ? '' : height == null ? 'auto' : `min(${height}px, 100%)` }"
		@keydown.esc="onEscape"
	>
		<div :class="$style.header">
			<button v-if="withCloseButton && closeButtonPosition === 'left'" :class="$style.headerButton" type="button" class="_button" :aria-label="i18n.ts.close" data-testid="modal-window-close" @click="emit('close')"><i class="ti ti-x"></i></button>
			<span :id="titleId" :class="[$style.title, withCloseButton && closeButtonPosition === 'left' ? $style.titleWithLeadingButton : null]">
				<img v-if="branded" :src="instance.iconUrl || '/vite/wowcool.png'" :alt="instanceName"/>
				<slot name="header"></slot>
			</span>
			<button v-if="withCloseButton && closeButtonPosition === 'right'" :class="$style.headerButton" type="button" class="_button" :aria-label="i18n.ts.close" data-testid="modal-window-close" @click="emit('close')"><i class="ti ti-x"></i></button>
		</div>
		<div ref="body" :class="$style.body">
			<slot></slot>
		</div>
		<div v-if="withOkButton" :class="$style.footer">
			<MkButton primary rounded full :disabled="okButtonDisabled" @click="emit('ok')">{{ editor ? i18n.ts._communityEditor.done : i18n.ts.done }}</MkButton>
		</div>
		<div v-else-if="$slots.footer" :class="$style.footer">
			<slot name="footer"></slot>
		</div>
	</div>
</MkModal>
</template>

<script lang="ts" setup>
import { nextTick, onMounted, onBeforeUnmount, useId, useTemplateRef } from 'vue';
import { instanceName } from '@@/js/config.js';
import { instance } from '@/instance.js';
import MkModal from '@/components/MkModal.vue';
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n';
import { deviceKind } from '@/utility/device-kind.js';

const props = withDefaults(defineProps<{
	editor?: boolean;
	branded?: boolean;
	auth?: boolean;
	authTitle?: string;
	returnFocusTo?: HTMLElement | null;
	withOkButton?: boolean;
	withCloseButton?: boolean;
	closeButtonPosition?: 'left' | 'right';
	okButtonDisabled?: boolean;
	width?: number;
	height?: number | null;
}>(), {
	withOkButton: false,
	withCloseButton: true,
	closeButtonPosition: 'right',
	okButtonDisabled: false,
	width: 400,
	height: 500,
});

const emit = defineEmits<{
	(event: 'click'): void;
	(event: 'close'): void;
	(event: 'closed'): void;
	(event: 'ok'): void;
	(event: 'esc'): void;
}>();

const compact = window.matchMedia('(max-width: 600px)').matches;
const modal = useTemplateRef('modal');

const rootEl = useTemplateRef('rootEl');
const titleId = useId();
const active = window.document.activeElement;
const opener = props.returnFocusTo ?? (active instanceof HTMLElement ? active : null);

function cycleFocus(event: KeyboardEvent) {
	const root = rootEl.value;
	if (!root || event.key !== 'Tab' || event.isComposing || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
		root.closest('[inert]') || !root.getClientRects().length) return;
	// Registration steps and recovery replace controls while the same window stays open.
	const controls = [...root.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], iframe, summary, [tabindex], [contenteditable="true"]')]
		.filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert]') &&
			el.getClientRects().length && window.getComputedStyle(el).visibility === 'visible');
	const current = window.document.activeElement;
	const first = controls[0] ?? root;
	const last = controls.at(-1) ?? root;
	if (!root.contains(current) || current === root || current === (event.shiftKey ? first : last)) {
		event.preventDefault();
		(event.shiftKey ? last : first).focus();
	}
}

onMounted(() => {
	window.document.addEventListener('keydown', cycleFocus);
	void nextTick(() => {
		const root = rootEl.value;
		if (root && !root.contains(window.document.activeElement) && !root.closest('[inert]')) {
			if (props.auth) root.querySelector<HTMLInputElement>('input:enabled:not([type="hidden"])')?.focus({ preventScroll: true });
			if (!root.contains(window.document.activeElement)) root.focus({ preventScroll: true });
		}
	});
});

onBeforeUnmount(() => {
	window.document.removeEventListener('keydown', cycleFocus);
});

function onClosed() {
	emit('closed');
	if (props.auth && opener) void nextTick(() => {
		if (opener.isConnected && !opener.closest('[inert]')) opener.focus({ preventScroll: true });
	});
}

function close() {
	window.document.removeEventListener('keydown', cycleFocus);
	modal.value?.close();
}

function onEscape(event: KeyboardEvent) {
	// The global hotkey handler skips text fields. Let IME candidates handle Escape first.
	if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return;
	if (!props.auth && !(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)) return;
	event.stopPropagation();
	emit('esc');
}

function onBgClick() {
	emit('click');
}

const body = useTemplateRef('body');

defineExpose({
	body,
	close,
});
</script>

<style lang="scss" module>
.root {
	margin: auto;
	overflow: hidden;
	display: flex;
	flex-direction: column;
	contain: content;
	border-radius: var(--MI-radius);

	--root-margin: 24px;

	--MI_THEME-headerHeight: 46px;
	--MI_THEME-headerHeightNarrow: 42px;

	@media (max-width: 500px) {
		--root-margin: 16px;
	}

	&.asDrawer {
		height: calc(100dvh - 30px);
		border-radius: 0;

		.body {
			padding-bottom: env(safe-area-inset-bottom, 0px);
		}

		.footer {
			padding-bottom: max(12px, env(safe-area-inset-bottom, 0px));
		}
	}

	&.autoHeight {
		.body {
			flex: 0 0 auto;
			container-type: inline-size;
		}
	}
}

.header {
	display: flex;
	flex-shrink: 0;
	background: var(--MI_THEME-windowHeader);
	-webkit-backdrop-filter: var(--MI-blur, blur(15px));
	backdrop-filter: var(--MI-blur, blur(15px));
}

.headerButton {
	height: var(--MI_THEME-headerHeight);
	width: var(--MI_THEME-headerHeight);

	@media (max-width: 500px) {
		height: var(--MI_THEME-headerHeightNarrow);
		width: var(--MI_THEME-headerHeightNarrow);
	}
}

.title {
	flex: 1;
	line-height: var(--MI_THEME-headerHeight);
	padding-left: 32px;
	font-weight: bold;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
	pointer-events: none;

	@media (max-width: 500px) {
		line-height: var(--MI_THEME-headerHeightNarrow);
		padding-left: 16px;
	}
}

.titleWithLeadingButton {
	padding-left: 0;
}

.body {
	flex: 1;
	overflow: auto;
	background: var(--MI_THEME-bg);
	container-type: size;
}

.footer {
	padding: 12px 16px;
	overflow: auto;
	background: var(--MI_THEME-bg);
	border-top: 1px solid var(--MI_THEME-divider);
}

.sheet {
	--MI-formFieldBg: var(--MI_THEME-bg);
	--MI-formHeight: 48px;
	--MI-formBorder: var(--MI_THEME-divider);
	--MI-controlRadius: 12px;
	--MI-touchTarget: 44px;
	--MI_THEME-headerHeight: var(--MI-sheetHeader);
	--MI_THEME-headerHeightNarrow: var(--MI-sheetHeader);
	border-radius: 20px;
	max-width: 100%;

	&.asDrawer {
		height: min(100dvh - 16px, max(520px, 75dvh));
		border-radius: 22px 22px 0 0;
		&:has(.footer) .body { padding-bottom: 0; }
	}

	&.autoHeight {
		height: auto;
		max-height: min(100%, 100dvh - 16px);
		.body { flex: 0 1 auto; min-height: 0; }
	}

	&.asDrawer {
		max-height: var(--drawer-height, calc(100dvh - 16px));
	}

	.header, .body, .footer { background: var(--MI_THEME-panel); }
	.header { border-bottom: 1px solid var(--MI_THEME-divider); }
	.header:not(:has(.headerButton)) .title { padding-inline: 16px; }
	.headerButton {
		flex: none;
		font-size: 18px;
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
		@media (hover: hover) { &:hover { color: var(--MI_THEME-accent); } }
	}
	.title {
		text-align: center;
		padding-left: var(--MI-sheetHeader);
		font-size: var(--MI-sectionTitle);

		&.titleWithLeadingButton { padding-inline: 0 var(--MI-sheetHeader); }
	}
	.footer {
		flex: none;
		padding: 12px 20px 18px;
		border: none;
		> button { min-height: 45px; }
	}
}

.branded .footer {
	background: var(--MI_THEME-panel);
	border: 0;
	padding: 0;
	flex-shrink: 0;
}

.branded {
	font-family: system-ui, "PingFang SC", "Microsoft YaHei", sans-serif;
	-webkit-font-smoothing: antialiased;
	--MI-formFieldBg: var(--MI_THEME-bg);
	--MI-authPadding: 32px;
	--MI-authBottom: 24px;
	--MI-authHintGap: 12px;
	--MI-formHeight: 49px;
	--MI-formLabelGap: 6px;
	--MI-controlRadius: 12px;
	--MI-touchTarget: 45px;
	line-height: 1.55;

	box-shadow: 0 0 0 1px var(--MI_THEME-divider), 0 12px 40px var(--MI_THEME-shadow);

	@media (max-width: 600px) {
		--MI-authPadding: 20px;
		--MI-authBottom: 19px;
		--MI-formHeight: 50.8px;
		--MI-authHintGap: 8px;
	}
	--MI-formLabelSize: 1rem;
	--MI-formFontSize: 16px;
	--MI-formBorder: var(--MI_THEME-divider);
	position: relative;
	max-width: 100%;
	max-height: 100%;
	border-radius: 19px;
	background: var(--MI_THEME-panel);

	.header {
		background: var(--MI_THEME-panel);
	}

	.title {
		padding: 27px 52px 0;
		color: var(--MI_THEME-communityHeading, var(--MI_THEME-fg));
		text-align: center;
		font-size: 1.57rem;
		line-height: 1.55;
		font-weight: 600;

		img {
			display: block;
			margin: 0 auto 7px;
			width: 64px;
			height: 64px;
			object-fit: contain;
		}

		@media (max-width: 600px) {
			padding-top: var(--MI-authTop, 22px);
			font-size: 1.43rem;

			img {
				width: var(--MI-authLogo, 60px);
				height: var(--MI-authLogo, 60px);
			}
		}
	}

	.headerButton {
		position: absolute;
		top: 10px;
		right: 10px;
		width: 44px;
		height: 44px;
		font-size: 17px;
	}

	.body {
		background: var(--MI_THEME-panel);
		min-height: 0;
	}

	&.autoHeight .body {
		flex: 0 1 auto;
	}

	@media (max-height: 540px) {
		.title {
			padding-block: 10px;
			font-size: 1.15rem;

			img {
				display: none;
			}
		}

		.headerButton {
			top: 0;
		}
	}
}
</style>
