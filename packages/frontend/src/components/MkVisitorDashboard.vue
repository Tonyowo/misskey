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
		<MkInfo v-if="instance.disableRegistration" :class="$style.registrationNotice">{{ i18n.ts.invitationRequiredToRegister }}</MkInfo>
		<div :class="$style.actions">
			<MkButton primary full rounded data-testid="signup" @click="signup()">{{ labels.newAccount }}</MkButton>
			<MkButton full rounded data-testid="signin" :class="$style.signin" @click="signin()">{{ i18n.ts.login }}</MkButton>
		</div>
		<footer :class="$style.footer">
			<label :class="$style.language">
				<i class="ti ti-world" aria-hidden="true"></i>
				<span aria-hidden="true">{{ languageName }}</span>
				<select :value="lang" :aria-label="i18n.ts.language" @change="changeLanguage">
					<option v-for="[code, name] in languages" :key="code" :value="code" :lang="code">{{ name }}</option>
				</select>
				<i class="ti ti-chevron-down" aria-hidden="true"></i>
			</label>
		</footer>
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
import { computed, ref } from 'vue';
import { lang, langs, instanceName } from '@@/js/config.js';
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
const languages = langs;
const languageName = languages.find(([code]) => code === lang)?.[1] ?? lang;

function changeLanguage(event: Event) {
	const code = (event.currentTarget as HTMLSelectElement).value;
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

.footer, .links, .links > a, .language {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	justify-content: center;
	gap: 0 5px;
}

.footer {
	justify-content: center;
	border-top: 1px solid var(--MI_THEME-divider);
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	font-size: .93rem;
	padding-top: 2px;

	i {
		font-size: 1.1em;
	}
}

.language {
	position: relative;
	min-height: var(--MI-touchTarget);
	flex-wrap: nowrap;
	padding: 0 12px;
	border: 1px solid color-mix(in srgb, var(--MI_THEME-divider) 75%, transparent);
	border-radius: 999px;
	background: color-mix(in srgb, var(--MI_THEME-bg) 72%, transparent);
	transition: background .15s ease, border-color .15s ease;

	&:hover {
		background: var(--MI_THEME-accentedBg);
		border-color: var(--MI_THEME-accent);
	}

	select {
		position: absolute;
		inset: 0;
		width: 100%;
		opacity: 0;
		cursor: pointer;
		font-size: 16px;
	}

	&:focus-within {
		outline: 2px solid var(--MI_THEME-accent);
		border-radius: 6px;
	}

	i:last-child {
		font-size: 1em;
	}
}

.credit {
	display: inline-block;
	font-size: .86rem;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	padding-block: 6px;
}

.feed {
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
	border-radius: 0 0 var(--MI-radius) var(--MI-radius);
	min-height: 0;
	overflow: auto;
	overscroll-behavior: contain;
	flex: 1;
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
	border-radius: var(--MI-radius) var(--MI-radius) 0 0;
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
			max-height: calc(100cqh - 48px);
		overflow: hidden;
			overscroll-behavior: contain;
			padding-bottom: 24px;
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

	.footer {
		font-size: .86rem;
	}

}

@container (max-width: 315px) {
	.footer {
		justify-content: center;
		column-gap: 12px;
	}
}
</style>
