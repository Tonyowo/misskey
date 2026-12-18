<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div class="_spacer">
		<section class="_panel" :class="$style.card" data-testid="login-required">
			<i class="ti ti-lock" :class="$style.lock" aria-hidden="true"></i>
			<h1>{{ title }}</h1>
			<p>{{ i18n.ts.signinRequired }}</p>
			<MkButton primary rounded :class="$style.button" @click="openLogin">{{ i18n.ts.login }}</MkButton>
			<MkA class="_link" :class="$style.browse" :to="isWork ? '/works' : '/explore'">
				{{ isWork ? kp.explore : i18n.ts.explore }} <i class="ti ti-chevron-right" aria-hidden="true"></i>
			</MkA>
		</section>
	</div>
</PageWithHeader>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue';
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { pleaseLogin } from '@/utility/please-login.js';

const props = defineProps<{ loginRoute: string }>();
const kp = i18n.ts._kuping;
const isWork = computed(() => props.loginRoute.startsWith('/works/'));
const titles = new Map([
	['/works/library', kp.library],
	['/works/calendar', kp.calendarTitle],
	['/works/peers', kp.peersTitle],
	['/settings', i18n.ts.settings],
	['/my/drafts', i18n.ts.drafts],
	['/my/favorites', i18n.ts.favorites],
	['/my/notifications', i18n.ts.notifications],
]);
const title = computed(() => titles.get(props.loginRoute) ?? i18n.ts.login);

function openLogin() {
	void pleaseLogin();
}

onMounted(openLogin);
definePage(() => ({ title: title.value, icon: 'ti ti-lock' }));
</script>

<style module lang="scss">
.card {
	box-sizing: border-box;
	max-width: 420px;
	margin: clamp(24px, 9vh, 96px) auto 0;
	padding: 32px 20px 16px;
	text-align: center;
	overflow-wrap: anywhere;
	h1 { margin: 16px 0 6px; font-size: 20px; }
	p { margin: 0 0 20px; line-height: 1.65; font-size: 14px; }
}
.lock {
	display: grid;
	place-items: center;
	margin-inline: auto;
	width: 56px;
	height: 56px;
	border-radius: 50%;
	color: var(--MI_THEME-accent);
	background: var(--MI_THEME-accentedBg);
	font-size: 26px;
}
.button { margin-inline: auto; min-width: min(180px, 100%); min-height: 44px; }
.browse { display: inline-flex; align-items: center; gap: 4px; min-height: 44px; margin-top: 6px; font-size: 14px; }
</style>
