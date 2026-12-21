<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="[$style.root, { [$style.split]: split && showTimeline }]">
	<div :class="$style.intro">
		<h1 :class="$style.brand">
			<span>
				<img v-if="!iconFailed" draggable="false" :src="instance.iconUrl || '/vite/wowcool.png'" :alt="instanceName" :class="$style.icon" @error="iconFailed = true"/>
				<span v-else :class="$style.name">{{ instanceName }}</span>
			</span>
		</h1>
		<p :class="$style.description">{{ labels.tagline }}</p>
		<MkInfo :class="$style.registrationNotice">{{ instance.disableRegistration ? i18n.ts.invitationRequiredToRegister : i18n.ts._communityLayout.publicTestingNotice }}</MkInfo>
		<div :class="$style.actions">
			<MkButton primary full rounded data-testid="signup" @click="signup()">{{ lang === 'en-US' ? i18n.ts.signup : labels.newAccount }}</MkButton>
			<MkButton full rounded data-testid="signin" :class="$style.signin" @click="signin()">{{ i18n.ts.login }}</MkButton>
		</div>
		<footer :class="$style.footer">
			<button
				ref="trigger" type="button" class="_button" :class="$style.language" data-testid="guest-language"
				aria-haspopup="menu" :aria-expanded="languageOpen" :aria-label="i18n.ts.language + ' · ' + languageName"
				@click="languageOpen = true" @keydown.down.prevent="languageOpen = true"
			>
				<i class="ti ti-world" aria-hidden="true"></i>
				{{ languageName }}
				<i class="ti ti-chevron-down" aria-hidden="true"></i>
			</button>
		</footer>
		<Teleport to="body">
			<MkModal
				v-if="languageOpen" ref="dropdown" v-slot="{ maxHeight }" preferType="popup"
				:anchorElement="trigger" :preferMoreSpace="true" :transparentBg="true" zPriority="high"
				@click="dropdown?.close()" @esc="dropdown?.close()" @closed="languageOpen = false"
				@opened="focusOption(Math.max(0, languages.findIndex(([code]) => code === lang)))"
			>
				<div ref="options" role="menu" :aria-label="i18n.ts.language" :class="$style.options" :style="{ maxHeight: maxHeight && maxHeight + 'px' }">
					<button
						v-for="([code, name], index) in languages" :key="code" class="_button" type="button"
						role="menuitemradio" :aria-checked="code === lang" :lang="code"
						@click="changeLanguage(code)" @keydown.down.prevent="focusOption(index + 1)" @keydown.up.prevent="focusOption(index - 1)"
					>
						{{ name }}<i v-if="lang === code" class="ti ti-check" aria-hidden="true"></i>
					</button>
				</div>
			</MkModal>
		</Teleport>
		<span v-if="!entrance" :class="$style.credit">{{ labels.poweredBy }} Misskey</span>
	</div>
	<section v-if="entrance && showTimeline" :class="$style.feed">
		<div :class="$style.heading">
			<i class="ti ti-notes" aria-hidden="true"></i>
			{{ labels.seePosts }}
		</div>
		<div :class="$style.timeline">
			<MkStreamingNotesTimeline src="local" visitorPreview groupReplies :withRenotes="false" :sound="false"/>
		</div>
	</section>
</div>
</template>

<script lang="ts" setup>
import { computed, ref, useTemplateRef } from 'vue';
import { lang, instanceName } from '@@/js/config.js';
import MkModal from '@/components/MkModal.vue';
import { miLocalStorage } from '@/local-storage.js';
import MkButton from '@/components/MkButton.vue';
import MkStreamingNotesTimeline from '@/components/MkStreamingNotesTimeline.vue';
import MkInfo from '@/components/MkInfo.vue';
import { signin, signup } from '@/utility/please-login.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';

defineProps<{ entrance?: boolean; split?: boolean }>();
const labels = i18n.ts._communityLayout;
const showTimeline = computed(() => instance.policies.ltlAvailable && instance.clientOptions.showTimelineForVisitor !== false);
const iconFailed = ref(false);
const languages = [
	['zh-CN', '简体中文'],
	['zh-TW', '繁體中文'],
	['en-US', 'English'],
	['ja-JP', '日本語'],
] as const;

const languageName = languages.find(([code]) => code === lang)?.[1] ?? lang;
const languageOpen = ref(false);

const trigger = useTemplateRef('trigger');
const dropdown = useTemplateRef('dropdown');
const options = useTemplateRef('options');

function focusOption(index: number) {
	options.value?.querySelectorAll('button')[(index + languages.length) % languages.length].focus();
}

function changeLanguage(code: typeof languages[number][0]) {
	dropdown.value?.close();
	if (lang === code) return;
	miLocalStorage.setItem('lang', code);
	window.location.reload();
}

</script>

<style lang="scss" module>
.root {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	max-width: 580px;
	align-items: start;
	gap: 14px;
	container-type: inline-size;
	font-family: system-ui, "PingFang SC", "Microsoft YaHei", sans-serif;
	-webkit-font-smoothing: antialiased;
}

.intro {
	--iconSize: clamp(76px, 8vw, 91px);
	--MI_THEME-buttonBg: var(--MI_THEME-bg);
	background: var(--MI_THEME-panel);
	border-radius: var(--MI-radius);
	padding: 0 clamp(16px, 2.4vw, 34px) 6px;
	text-align: center;
	box-shadow: 0 12px 32px color-mix(in srgb, var(--MI_THEME-fgOnWhite) 15%, transparent);
}

.brand {
	display: flex;
	justify-content: center;
	margin: 0;
	font-size: 1.4rem;
	line-height: 1.3;

	> span {
		min-width: 0;
	}
}

.icon {
	display: block;
	width: var(--iconSize);
	height: var(--iconSize);
	box-sizing: border-box;
	padding: calc(var(--iconSize) * .06);
	margin-top: calc(var(--iconSize) / -2);
	background: var(--MI_THEME-logoSurface, var(--MI_THEME-panel));
	border-radius: 50%;
	object-fit: contain;
	box-shadow: 0 3px 12px color-mix(in srgb, var(--MI_THEME-fgOnWhite) 14%, transparent);
}

.name {
	display: block;
	padding-top: 24px;
	overflow-wrap: anywhere;
}

.description {
	color: var(--MI_THEME-communityHeading, var(--MI_THEME-fg));
	letter-spacing: .02em;
	margin: 20px 0 25px;
	font-size: 1.14rem;
	font-weight: 500;
	line-height: 1.55;
	overflow-wrap: anywhere;

	p {
		margin: .5em 0;
	}

	img {
		max-width: 100%;
	}
}

.actions {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 11px 12px;
	margin-block: 18px;

	> :global(._button) {
		min-width: 0;
		min-height: 46px;
		font-size: 1.07rem;
		font-weight: 600;
		color: color-mix(in srgb, var(--MI_THEME-fg) 86%, var(--MI_THEME-panel));
	}

	.signin:global(._button) {
		color: var(--MI_THEME-accent) !important;
		background: var(--MI_THEME-panel);
		border: 1px solid var(--MI_THEME-accent);

		&:not(:disabled):is(:hover, :active) {
			background: var(--MI_THEME-accentedBg);
		}
	}
}

.footer {
	display: flex;
	justify-content: center;
	border-top: 1px solid var(--MI_THEME-divider);
	padding-top: 2px;
}

.language {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 7px;
	padding-inline: 14px;
	min-height: var(--MI-touchTarget);
	font-size: .93rem;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	border-radius: 22px;

	i:first-child {
		font-size: 1.2em;
	}

	&[aria-expanded='true'] {
		color: var(--MI_THEME-accent);

		i:last-child {
			transform: rotate(180deg);
		}
	}

	&:focus-visible {
		outline: 2px solid var(--MI_THEME-accent);
		outline-offset: -2px;
	}

	@media (hover: hover) {
		&:hover {
			color: var(--MI_THEME-accent);
		}
	}
}

.options {
	width: 174px;
	padding: 6px;
	overflow-y: auto;
	box-sizing: border-box;
	border-radius: var(--MI-radius);
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	box-shadow: 0 4px 20px var(--MI_THEME-shadow), 0 0 0 1px var(--MI_THEME-divider);

	> button {
		display: flex;
		align-items: center;
		justify-content: space-between;
		width: 100%;
		min-height: var(--MI-touchTarget);
		padding-inline: 14px;
		border-radius: 10px;
		font-size: .95rem;

		&:hover, &:focus-visible {
			background: var(--MI_THEME-buttonHoverBg);
		}

		&[aria-checked=true] {
			background: var(--MI_THEME-accentedBg);
			color: var(--MI_THEME-accent);
		}
	}
}

.credit {
	display: inline-block;
	font-size: .86rem;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	padding-block: 6px;
}

.feed {
	background: var(--MI_THEME-panel);
	border-radius: var(--MI-radius);
	overflow: clip;
	min-width: 0;
	display: flex;
	flex-direction: column;
	min-height: 0;
}

.registrationNotice {
	margin-block: 16px;
	text-align: start;
}

.timeline {
	min-height: 0;
	flex: 1;

	// Narrow screens scroll the entire entrance, including gestures started on posts.
	@media (min-width: 961px) {
		overflow-y: auto;
		scrollbar-width: thin;
		scrollbar-color: var(--MI_THEME-divider) transparent;
		overscroll-behavior: contain;
	}
}

.heading {
	display: flex;
	align-items: center;
	gap: 8px;
	min-height: 56px;
	font-size: 1.14rem;
	font-weight: 600;
	color: color-mix(in srgb, var(--MI_THEME-fg) 86%, var(--MI_THEME-panel));
	padding: 0 22px;
	background: var(--MI_THEME-panel);
	border-bottom: 1px solid var(--MI_THEME-divider);

	> i {
		font-size: 1.15em;
		color: var(--MI_THEME-brand, var(--MI_THEME-accent));
	}

	span {
		margin-inline-start: auto;
		font-weight: normal;
		font-size: .93rem;
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	}
}

@media (min-width: 961px) {
	.split {
		max-width: 1230px;
		grid-template-columns: minmax(320px, 35%) minmax(0, 47%);
		grid-template-rows: auto 1fr;
		justify-content: space-between;
		column-gap: 24px;

		.intro {
			margin-top: clamp(96px, 19vh, 196px);
		}

		.feed {
			grid-area: 1 / 2 / 3;
			max-height: calc(100cqh - var(--entrance-top, 98px) - max(24px, env(safe-area-inset-bottom)));
		}
	}

	.root:not(.split) {
		padding-top: 62px;
	}
}

@container (max-width: 420px) {
	.intro {
		padding-inline: clamp(14px, 6.4cqw, 24px);
		padding-bottom: 2px;
	}

	.actions {
		gap: 9px 12px;
		margin-block: 15px 13px;

		> :global(._button) {
			min-height: var(--MI-touchTarget);
		}
	}

	.description {
		margin-block: 16px 19px;
		font-size: 1rem;
	}

	.heading {
		position: sticky;
		top: 0;
		z-index: 2;
		background: var(--MI_THEME-panel);
		box-shadow: 0 1px 0 var(--MI_THEME-divider);
		padding-inline: 14px;
		min-height: 46px;
	}

}
</style>
