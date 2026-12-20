<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModal ref="modal" v-slot="{ type }" :wallpaper="branded ? instance.backgroundImageUrl : null" :preferType="!branded && (deviceKind === 'smartphone' || compact) ? 'drawer' : 'dialog'" @click="onBgClick" @closed="emit('closed')" @esc="emit('esc')">
	<div v-if="branded && !hidePoweredBy" :class="$style.poweredBy" aria-hidden="true">
		<span>{{ i18n.ts._communityLayout.poweredBy }}</span>
		<img src="/client-assets/misskey.svg" alt=""/>
	</div>
	<div
		ref="rootEl"
		:class="[$style.root, !branded ? $style.sheet : null, branded ? $style.branded : null, type === 'drawer' ? $style.asDrawer : null, height == null ? $style.autoHeight : null]"
		:style="{ width: type === 'drawer' ? '' : `${width}px`, height: type === 'drawer' ? '' : height == null ? 'auto' : `min(${height}px, 100%)` }"
		@keydown.esc="onEscape"
	>
		<div :class="$style.header">
			<button v-if="withCloseButton && closeButtonPosition === 'left'" :class="$style.headerButton" type="button" class="_button" :aria-label="i18n.ts.close" data-testid="modal-window-close" @click="emit('close')"><i class="ti ti-x"></i></button>
			<span :class="[$style.title, withCloseButton && closeButtonPosition === 'left' ? $style.titleWithLeadingButton : null]">
				<img v-if="branded && instance.iconUrl" :src="instance.iconUrl" :alt="instanceName"/>
				<slot name="header"></slot>
			</span>
			<button v-if="withCloseButton && closeButtonPosition === 'right'" :class="$style.headerButton" type="button" class="_button" :aria-label="i18n.ts.close" data-testid="modal-window-close" @click="emit('close')"><i class="ti ti-x"></i></button>
		</div>
		<div :class="$style.body">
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
import { useTemplateRef } from 'vue';
import { instanceName } from '@@/js/config.js';
import { instance } from '@/instance.js';
import MkModal from '@/components/MkModal.vue';
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n';
import { deviceKind } from '@/utility/device-kind.js';

withDefaults(defineProps<{
	editor?: boolean;
	branded?: boolean;
	hidePoweredBy?: boolean;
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

function close() {
	modal.value?.close();
}

function onEscape(event: KeyboardEvent) {
	// The global hotkey handler skips text fields. Let IME candidates handle Escape first.
	if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return;
	if (!(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)) return;
	event.stopPropagation();
	emit('esc');
}

function onBgClick() {
	emit('click');
}

defineExpose({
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
	--MI_THEME-headerHeight: 56px;
	--MI_THEME-headerHeightNarrow: 54px;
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

	.header, .body, .footer { background: var(--MI_THEME-panel); }
	.header { border-bottom: 1px solid var(--MI_THEME-divider); }
	.title {
		text-align: center;
		padding-left: 54px;
		font-size: 1.08rem;

		&.titleWithLeadingButton { padding-inline: 0 54px; }
	}
	.footer {
		flex: none;
		padding: 12px 20px 18px;
		border: none;
		> button { min-height: 45px; }
	}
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

	.title {
		padding-inline: 120px;
		text-align: center;

		@media (max-width: 500px) {
			padding-inline: 104px 54px;
		}
	}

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
			padding-top: 22px;
			font-size: 1.43rem;

			img {
				width: 60px;
				height: 60px;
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

.poweredBy {
	position: fixed;
	top: max(32px, env(safe-area-inset-top));
	left: max(36px, env(safe-area-inset-left));
	display: grid;
	gap: 2px;
	font: 600 16px/1.15 system-ui, sans-serif;
	color: var(--MI_THEME-primaryButtonFg, var(--MI_THEME-fgOnAccent));
	filter: drop-shadow(0 1px 3px color-mix(in srgb, var(--MI_THEME-fgOnWhite) 36%, transparent));
	z-index: 1;
	pointer-events: none;

	img {
		width: 100px;
		height: auto;
		filter: brightness(0) invert(1);
	}

	@media (max-width: 500px) {
		top: calc(6px + env(safe-area-inset-top));
		left: max(18px, env(safe-area-inset-left));
		font-size: 13px;

		img { width: 88px; }
	}
}
</style>
