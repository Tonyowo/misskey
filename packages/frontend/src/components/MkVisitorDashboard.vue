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
		<!-- eslint-disable-next-line vue/no-v-html -->
		<div v-if="instance.description" :class="$style.description" v-html="instance.description"></div>
		<p v-else :class="$style.description">{{ labels.tagline }}</p>
		<MkInfo v-if="instance.disableRegistration">{{ i18n.ts.invitationRequiredToRegister }}</MkInfo>
		<div :class="$style.actions">
			<MkButton type="routerLink" primary rounded large full :class="$style.browse" :to="showTimeline ? '/timeline' : '/explore'">
				<i class="ti ti-arrow-right" aria-hidden="true"></i> {{ labels.browse }}
			</MkButton>
			<MkButton full rounded data-testid="signup" @click="signup()">{{ labels.register }}</MkButton>
			<MkButton full rounded data-testid="signin" @click="signin()">{{ i18n.ts.login }}</MkButton>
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
			<div :class="$style.links">
				<MkA to="/about"><i class="ti ti-info-circle" aria-hidden="true"></i>{{ labels.about }}</MkA>
				<template v-if="source">
					<span aria-hidden="true">|</span>
					<a :href="source" target="_blank" rel="noopener noreferrer"><i class="ti ti-code" aria-hidden="true"></i>{{ i18n.ts.sourceCode }}</a>
				</template>
			</div>
		</footer>
		<MkA v-if="!entrance" to="/about-misskey" :class="$style.credit">{{ labels.poweredBy }} Misskey</MkA>
	</div>
	<section v-if="entrance && showTimeline" :class="$style.feed">
		<MkA to="/timeline" :class="$style.heading">
			<i class="ti ti-world" aria-hidden="true"></i>
			{{ labels.seePosts }}
			<span>{{ i18n.ts.all }} <i class="ti ti-chevron-right" aria-hidden="true"></i></span>
		</MkA>
		<div :class="$style.timeline">
			<MkStreamingNotesTimeline src="local" visitorPreview groupReplies :withRenotes="false" :sound="false"/>
		</div>
	</section>
	<details v-if="stats" class="_panel" :class="$style.stats" @toggle="chartOpen = ($event.target as HTMLDetailsElement).open">
		<summary>
			{{ i18n.ts.users }} <MkNumber :value="stats.originalUsersCount"/>
			{{ i18n.ts.notes }} <MkNumber :value="stats.originalNotesCount"/>
		</summary>
		<XActiveUsersChart v-if="chartOpen"/>
	</details>
</div>
</template>

<script lang="ts" setup>
import { computed, defineAsyncComponent, ref } from 'vue';
import type { entities } from 'misskey-js';
import { lang, langs, instanceName, version } from '@@/js/config.js';
import { miLocalStorage } from '@/local-storage.js';
import MkButton from '@/components/MkButton.vue';
import MkStreamingNotesTimeline from '@/components/MkStreamingNotesTimeline.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkNumber from '@/components/MkNumber.vue';
import { signin, signup } from '@/utility/please-login.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';

const props = defineProps<{ entrance?: boolean; split?: boolean }>();
const labels = i18n.ts._communityLayout;
const source = computed(() => instance.repositoryUrl || (instance.providesTarball ? '/tarball/misskey-' + version + '.tar.gz' : null));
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

const XActiveUsersChart = defineAsyncComponent(() => import('@/components/MkVisitorDashboard.ActiveUsersChart.vue'));
const chartOpen = ref(false);
const stats = ref<entities.StatsResponse | null>(null);
if (props.entrance && instance.clientOptions.showActivitiesForVisitor !== false) {
	misskeyApi('stats', {}).then(res => {
		if (res.originalUsersCount > 0 && res.originalNotesCount > 0) stats.value = res;
	}).catch(() => { /* Optional statistics. */ });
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

	.browse:global(._button) {
		--MI_THEME-primaryButton: var(--MI_THEME-guestButton, var(--MI_THEME-brand, var(--MI_THEME-accent)));
		display: grid;
		place-items: center;
		grid-column: 1 / -1;
		min-height: 46px;
		font-size: 1.14rem;
		text-shadow: 0 1px 2px color-mix(in srgb, var(--MI_THEME-fgOnWhite) 32%, transparent);

		@media (prefers-contrast: more) {
			--MI_THEME-primaryButton: inherit;
			text-shadow: none;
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
	justify-content: space-between;
	border-top: 1px solid var(--MI_THEME-divider);
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	font-size: .93rem;
	padding-top: 2px;

	i {
		font-size: 1.1em;
	}
}

.links {
	column-gap: 9px;

	> a {
		min-height: var(--MI-touchTarget);
	}

	span {
		color: var(--MI_THEME-inputBorder);
	}
}

.language {
	position: relative;
	min-height: var(--MI-touchTarget);
	flex-wrap: nowrap;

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
}

.timeline {
	border-radius: 0 0 var(--MI-radius) var(--MI-radius);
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

.stats {
	font-size: .93rem;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));

	summary {
		padding: 14px;
		text-align: center;
		cursor: pointer;
	}
}

@media (min-width: 961px) {
	.split {
		.stats {
			grid-row: 2;
		}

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

	.actions .browse:global(._button) {
		font-size: 1.07rem;
	}

	.heading {
		padding-inline: 14px;
		min-height: 46px;
	}

	.footer {
		font-size: .86rem;
	}

	.links {
		column-gap: 6px;
	}
}

@container (max-width: 315px) {
	.footer {
		justify-content: center;
		column-gap: 12px;
	}
}
</style>
