<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps_m" :class="tools.fields">
	<div :class="$style.banner" :style="{ backgroundImage: instance.bannerUrl ? `url(${ instance.bannerUrl })` : undefined }">
		<div style="overflow: clip;">
			<img v-if="instance.iconUrl" :src="instance.iconUrl" alt="" :class="$style.bannerIcon"/>
			<span v-else class="_communityMark" :class="$style.bannerIcon" aria-hidden="true"><i class="ti ti-sparkles"></i></span>
			<div :class="$style.bannerName">
				<b>{{ instance.name ?? host }}</b>
			</div>
		</div>
	</div>

	<MkKeyValue :class="$style.description">
		<template #key>{{ i18n.ts.description }}</template>
		<template #value><div v-if="instance.description" v-html="instance.description"></div><span v-else>{{ i18n.ts._communityLayout.tagline }}</span></template>
	</MkKeyValue>

	<FormLink to="/announcements">
		<template #icon><i class="ti ti-bell" aria-hidden="true"></i></template>
		{{ i18n.ts._communityGuide.news }}
	</FormLink>
	<FormLink to="/contact">
		<template #icon><i class="ti ti-mail" aria-hidden="true"></i></template>
		{{ i18n.ts._communityGuide.help }}
	</FormLink>

	<FormLink v-if="instance.impressumUrl" :to="instance.impressumUrl" external>
		<template #icon><i class="ti ti-user-shield"></i></template>
		<template #default>{{ i18n.ts.impressum }}</template>
	</FormLink>
	<MkFolder v-if="instance.serverRules.length > 0">
		<template #icon><i class="ti ti-checkup-list"></i></template>
		<template #label>{{ i18n.ts.serverRules }}</template>
		<ol class="_gaps_s" :class="$style.rules">
			<li v-for="item in localizedRules(instance.serverRules)" :key="item" :class="$style.rule">
				<div :class="$style.ruleText" v-html="item"></div>
			</li>
		</ol>
	</MkFolder>
	<FormLink v-if="instance.tosUrl" :to="policyUrl(instance.tosUrl, 'terms')" external>
		<template #icon><i class="ti ti-license"></i></template>
		<template #default>{{ i18n.ts.termsOfService }}</template>
	</FormLink>
	<FormLink v-if="instance.privacyPolicyUrl" :to="policyUrl(instance.privacyPolicyUrl, 'privacy')" external>
		<template #icon><i class="ti ti-shield-lock"></i></template>
		<template #default>{{ i18n.ts.privacyPolicy }}</template>
	</FormLink>

	<FormLink v-if="instance.ads.length" to="/ads">
		<template #icon><i class="ti ti-ad"></i></template>
		{{ i18n.ts._toolbox.adInfo }}
	</FormLink>

	<FormSection>
		<div class="_gaps_s">
			<FormLink to="/about-misskey">
				<template #icon><i class="ti ti-info-circle"></i></template>
				Powered by Misskey · {{ version }}
			</FormLink>
			<FormLink v-if="instance.repositoryUrl || instance.providesTarball" :to="instance.repositoryUrl || `/tarball/misskey-${version}.tar.gz`" external>
				<template #icon><i class="ti ti-code"></i></template>
				{{ i18n.ts.sourceCode }}
			</FormLink>
			<MkInfo v-else warn>
				{{ i18n.ts.sourceCodeIsNotYetProvided }}
			</MkInfo>
		</div>
	</FormSection>
</div>
</template>

<script lang="ts" setup>
import { host, version } from '@@/js/config.js';
import { i18n } from '@/i18n.js';
import { localizedRules, policyUrl } from '@/utility/community-copy.js';
import { instance } from '@/instance.js';
import tools from './tools.module.scss';
import FormLink from '@/components/form/link.vue';
import FormSection from '@/components/form/section.vue';
import MkFolder from '@/components/MkFolder.vue';
import MkKeyValue from '@/components/MkKeyValue.vue';
import MkInfo from '@/components/MkInfo.vue';

</script>

<style lang="scss" module>
.description {
	padding: 16px;
	background: var(--MI_THEME-bg);
	border-radius: 14px;
	line-height: 1.6;
}

.banner {
	text-align: center;
	border-radius: 14px;
	overflow: clip;
	background-color: var(--MI_THEME-accentedBg);
	background-image: url("/client-assets/wowcool-cover.jpg");
	background-size: cover;
	background-position: center center;
}

.bannerIcon {
	display: block;
	margin: 16px auto 0 auto;
	height: 64px;
	border-radius: 8px;
}

.bannerName {
	display: block;
	padding: 16px;
	color: #fff;
	text-shadow: 0 0 8px #000;
	background: linear-gradient(transparent, rgba(0, 0, 0, 0.7));
}

.rules {
	counter-reset: item;
	list-style: none;
	padding: 0;
	margin: 0;
}

.rule {
	display: flex;
	gap: 8px;
	word-break: break-word;

	&::before {
		flex-shrink: 0;
		display: flex;
		position: sticky;
		top: calc(var(--MI-stickyTop, 0px) + 8px);
		counter-increment: item;
		content: counter(item);
		width: 32px;
		height: 32px;
		line-height: 32px;
		background-color: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
		font-size: 13px;
		font-weight: bold;
		align-items: center;
		justify-content: center;
		border-radius: 999px;
	}
}

.ruleText {
	padding-top: 6px;
}
</style>
