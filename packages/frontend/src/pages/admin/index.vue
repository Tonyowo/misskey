<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="el" class="hiyeyicy" :class="{ wide: !narrow }">
	<nav v-if="!narrow || currentPage?.route.name == null" class="nav" :aria-label="i18n.ts.controlPanel">
		<div class="heading">
			<i class="ti ti-dashboard" aria-hidden="true"></i>
			<strong>{{ i18n.ts.controlPanel }}</strong>
			<span class="role">{{ iAmAdmin ? i18n.ts.administrator : i18n.ts._communityPanel.staff }}</span>
		</div>
		<MkA v-if="thereIsUnresolvedAbuseReport" to="/admin/abuses" class="pending">
			<i class="ti ti-message-circle" aria-hidden="true"></i>
			{{ i18n.ts._communityPanel.reportsPending }}
			<i class="ti ti-chevron-right" aria-hidden="true"></i>
		</MkA>
		<details v-if="warnings.length" class="warnings">
			<summary>
				<i class="ti ti-alert-triangle" aria-hidden="true"></i>
				{{ i18n.ts._communityPanel.attention }}
				<b>{{ warnings.length }}</b>
				<i class="ti ti-chevron-down" aria-hidden="true"></i>
			</summary>
			<MkA v-for="item in warnings" :key="item.text" :to="item.to" class="warning">
				<span>{{ item.text }}</span>
				<span class="_link">{{ i18n.ts.configure }}</span>
			</MkA>
		</details>
		<MkSuperMenu :def="menuDef" :searchIndex="searchIndex" :settingsList="narrow ? 'mobile' : 'desktop'"/>
	</nav>
	<div v-if="!(narrow && currentPage?.route.name == null)" class="main _pageContainer" style="height: 100%;">
		<NestedRouterView/>
	</div>
</div>
</template>

<script lang="ts" setup>
import { onActivated, onMounted, onUnmounted, provide, watch, ref, computed } from 'vue';
import type { SuperMenuDef } from '@/components/MkSuperMenu.vue';
import type { PageMetadata } from '@/page.js';
import { i18n } from '@/i18n.js';
import MkSuperMenu from '@/components/MkSuperMenu.vue';
import { iAmAdmin } from '@/i.js';
import { instance } from '@/instance.js';
import { lookup } from '@/utility/lookup.js';
import * as os from '@/os.js';
import { useGlobalEvent } from '@/events.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { lookupUser, lookupUserByEmail, lookupFile } from '@/utility/admin-lookup.js';
import { definePage, provideMetadataReceiver, provideReactiveMetadata } from '@/page.js';
import { useRouter } from '@/router.js';
import { showPanelEntry } from '@/utility/admin-access.js';
import { filterSearchIndexes, genSearchIndexes } from '@/utility/inapp-search.js';

const allowed = (path: string) => showPanelEntry(path, !!iAmAdmin);
const searchIndex = await import('search-index:admin').then(({ searchIndexes }) => filterSearchIndexes(genSearchIndexes(searchIndexes), item => !item.path || allowed(item.path)));

const isEmpty = (x: string | null) => x == null || x === '';

const router = useRouter();

const indexInfo = {
	title: i18n.ts.controlPanel,
	icon: 'ti ti-dashboard',
	hideHeader: true,
};

provide('shouldOmitHeaderTitle', false);

const INFO = ref<PageMetadata>(indexInfo);
const childInfo = ref<null | PageMetadata>(null);
const narrow = ref(false);
const view = ref(null);
const el = ref<HTMLDivElement | null>(null);
const pageProps = ref({});
const noMaintainerInformation = computed(() => isEmpty(instance.maintainerName) || isEmpty(instance.maintainerEmail));
const noBotProtection = computed(() => !instance.disableRegistration && !instance.enableHcaptcha && !instance.enableRecaptcha && !instance.enableTurnstile && !instance.enableMcaptcha);
const noEmailServer = computed(() => !instance.enableEmail);
const noInquiryUrl = computed(() => isEmpty(instance.inquiryUrl));
const warnings = computed(() => [
	{ visible: noMaintainerInformation.value, text: i18n.ts.noMaintainerInformationWarning, to: '/admin/settings' },
	{ visible: noInquiryUrl.value, text: i18n.ts.noInquiryUrlWarning, to: '/admin/settings' },
	{ visible: noBotProtection.value, text: i18n.ts.noBotProtectionWarning, to: '/admin/security' },
	{ visible: noEmailServer.value, text: i18n.ts.noEmailServerWarning, to: '/admin/email-settings' },
].filter(item => item.visible && allowed(item.to)));
const thereIsUnresolvedAbuseReport = ref<boolean | null>(null);
useGlobalEvent('abuseReportCount', count => {
	thereIsUnresolvedAbuseReport.value = count > 0;
});
const currentPage = computed(() => router.currentRef.value.child);

misskeyApi('admin/abuse-user-reports', {
	state: 'unresolved',
	limit: 1,
}).then(reports => {
	thereIsUnresolvedAbuseReport.value ??= reports.length > 0;
}).catch(() => {
	// Keep the reports link available even if the initial badge request fails.
});

const NARROW_THRESHOLD = 720;
const ro = new ResizeObserver((entries, observer) => {
	if (entries.length === 0) return;
	narrow.value = entries[0].borderBoxSize[0].inlineSize < NARROW_THRESHOLD;
});

const allSections = computed<SuperMenuDef[]>(() => [{
	title: i18n.ts._communityPanel.daily,
	items: [{
		icon: 'ti ti-activity',
		text: i18n.ts._communityTools.overview,
		to: '/admin/overview',
		active: currentPage.value?.route.name === 'overview',
	}, {
		icon: 'ti ti-chart-line',
		text: i18n.ts._communityPulse.title,
		to: '/admin/community-pulse',
		active: currentPage.value?.route.name === 'community-pulse',
	}, {
		icon: 'ti ti-speakerphone',
		text: i18n.ts.announcements,
		to: '/admin/announcements',
		active: currentPage.value?.route.name === 'announcements',
	}, {
		type: 'button',
		icon: 'ti ti-file-search',
		text: i18n.ts._communityPanel.find,
		action: adminLookup,
	}],
}, {
	title: i18n.ts._communityPanel.governance,
	items: [{
		icon: 'ti ti-exclamation-circle',
		text: i18n.ts.abuseReports,
		to: '/admin/abuses',
		active: currentPage.value?.route.name === 'abuses',
	}, {
		icon: 'ti ti-checklist',
		text: i18n.ts._discipline.pending,
		to: '/admin/appeals',
		active: currentPage.value?.route.name === 'appeals',
	}, {
		icon: 'ti ti-messages',
		text: i18n.ts._roomModeration.title,
		to: '/admin/chat-rooms',
		active: currentPage.value?.route.name === 'chat-rooms',
	}, {
		icon: 'ti ti-file-stack',
		text: i18n.ts.files,
		to: '/admin/files',
		active: currentPage.value?.route.name === 'files',
	}, {
		icon: 'ti ti-bell',
		text: i18n.ts._communityPanel.recipients,
		to: '/admin/abuse-report-notification-recipient',
		active: currentPage.value?.route.name === 'abuse-report-notification-recipient',
	}, {
		icon: 'ti ti-list-search',
		text: i18n.ts.moderationLogs,
		to: '/admin/modlog',
		active: currentPage.value?.route.name === 'modlog',
	}],
}, {
	title: i18n.ts._communityPanel.people,
	items: [{
		icon: 'ti ti-users',
		text: i18n.ts.users,
		to: '/admin/users',
		active: currentPage.value?.route.name === 'users',
	}, {
		icon: 'ti ti-shield-check',
		text: i18n.ts._team.title,
		to: '/admin/team',
		active: currentPage.value?.route.name === 'team',
	}, {
		icon: 'ti ti-circle-check',
		text: i18n.ts._accountVerification.title,
		to: '/admin/verification',
		active: currentPage.value?.route.name === 'verification',
	}, {
		icon: 'ti ti-badges',
		text: i18n.ts.roles,
		to: '/admin/roles',
		active: currentPage.value?.route.name === 'roles',
	}, {
		icon: 'ti ti-user-plus',
		text: i18n.ts.invite,
		to: '/admin/invites',
		active: currentPage.value?.route.name === 'invites',
	}],
}, {
	title: i18n.ts._community.topic + ' · ' + i18n.ts._kuping.name,
	items: [{
		icon: 'ti ti-category',
		text: i18n.ts._interestDirectory.title,
		to: '/admin/interests',
		active: currentPage.value?.route.name === 'interests',
	}, {
		icon: 'ti ti-file-settings',
		text: i18n.ts._kuping.links,
		to: '/admin/work-links',
		active: currentPage.value?.route.name === 'work-links',
	}, {
		icon: 'ti ti-star',
		text: i18n.ts._kuping.scoreAudit,
		to: '/admin/work-scores',
		active: currentPage.value?.route.name === 'work-scores',
	}],
}, {
	title: i18n.ts.appearance,
	items: [{
		icon: 'ti ti-paint',
		text: i18n.ts.branding,
		to: '/admin/branding',
		active: currentPage.value?.route.name === 'branding',
	}, {
		icon: 'ti ti-icons',
		text: i18n.ts.customEmojis,
		to: '/admin/emojis',
		active: ['emojis', 'emojis2'].includes(currentPage.value?.route.name ?? ''),
	}, {
		icon: 'ti ti-sparkles',
		text: i18n.ts.avatarDecorations,
		to: '/admin/avatar-decorations',
		active: currentPage.value?.route.name === 'avatarDecorations',
	}],
}, {
	title: i18n.ts.settings,
	items: [{
		icon: 'ti ti-settings',
		text: i18n.ts.general,
		to: '/admin/settings',
		active: currentPage.value?.route.name === 'settings',
	}, {
		icon: 'ti ti-shield',
		text: i18n.ts._communityPanel.rules,
		to: '/admin/moderation',
		active: currentPage.value?.route.name === 'moderation',
	}, {
		icon: 'ti ti-lock',
		text: i18n.ts.security,
		to: '/admin/security',
		active: currentPage.value?.route.name === 'security',
	}, {
		icon: 'ti ti-mail',
		text: i18n.ts.emailServer,
		to: '/admin/email-settings',
		active: currentPage.value?.route.name === 'email-settings',
	}, {
		icon: 'ti ti-link',
		text: i18n.ts.externalServices,
		to: '/admin/external-services',
		active: currentPage.value?.route.name === 'external-services',
	}, {
		icon: 'ti ti-webhook',
		text: 'Webhook',
		to: '/admin/system-webhook',
		active: currentPage.value?.route.name === 'system-webhook',
	}],
}, {
	title: i18n.ts._communityPanel.infrastructure,
	items: [{
		icon: 'ti ti-bolt',
		text: i18n.ts.performance,
		to: '/admin/performance',
		active: currentPage.value?.route.name === 'performance',
	}, {
		icon: 'ti ti-server',
		text: i18n.ts._mediaManager.storage,
		to: '/admin/storage',
		active: currentPage.value?.route.name === 'storage',
	}, {
		icon: 'ti ti-cloud',
		text: i18n.ts.objectStorage,
		to: '/admin/object-storage',
		active: currentPage.value?.route.name === 'object-storage',
	}, {
		icon: 'ti ti-database',
		text: i18n.ts.database,
		to: '/admin/database',
		active: currentPage.value?.route.name === 'database',
	}, {
		icon: 'ti ti-list-check',
		text: i18n.ts.jobQueue,
		to: '/admin/job-queue',
		active: currentPage.value?.route.name === 'jobQueue',
	}, {
		icon: 'ti ti-whirl',
		text: i18n.ts.federation,
		to: '/admin/federation',
		active: currentPage.value?.route.name === 'federation',
	}, {
		icon: 'ti ti-clock-play',
		text: i18n.ts.federationJobs,
		to: '/admin/federation-job-queue',
		active: currentPage.value?.route.name === 'federationJobQueue',
	}],
}]);

const menuDef = computed(() => allSections.value.map(section => ({
	...section,
	items: section.items.filter(item => !('to' in item) || allowed(item.to)),
})).filter(section => section.items.length));

onMounted(() => {
	if (el.value != null) {
		ro.observe(el.value);
		narrow.value = el.value.offsetWidth < NARROW_THRESHOLD;
	}
	if (currentPage.value?.route.name == null && !narrow.value) {
		router.replace('/admin/overview');
	}
});

onActivated(() => {
	if (el.value != null) {
		narrow.value = el.value.offsetWidth < NARROW_THRESHOLD;
	}
	if (currentPage.value?.route.name == null && !narrow.value) {
		router.replace('/admin/overview');
	}
});

onUnmounted(() => {
	ro.disconnect();
});

watch([router.currentRef, narrow], ([to, isNarrow]) => {
	if (to.route.path === '/admin' && to.child?.route.name == null && !isNarrow) {
		router.replace('/admin/overview');
	}
});

provideMetadataReceiver((metadataGetter) => {
	const info = metadataGetter();
	if (info == null) {
		childInfo.value = null;
	} else {
		childInfo.value = info;
		INFO.value.needWideArea = info.needWideArea ?? undefined;
	}
});
provideReactiveMetadata(INFO);

function adminLookup(ev: PointerEvent) {
	os.popupMenu([{
		text: i18n.ts.user,
		icon: 'ti ti-user-search',
		action: () => {
			lookupUser();
		},
	}, ...(iAmAdmin ? [{
		text: `${i18n.ts.user} (${i18n.ts.email})`,
		icon: 'ti ti-mail-search',
		action: () => {
			lookupUserByEmail();
		},
	}] : []), {
		text: i18n.ts.file,
		icon: 'ti ti-file-search',
		action: () => {
			lookupFile();
		},
	}, {
		text: i18n.ts._communityPanel.lookup,
		icon: 'ti ti-world-search',
		action: () => {
			lookup();
		},
	}], ev.currentTarget ?? ev.target);
}

const headerActions = computed(() => []);

const headerTabs = computed(() => []);

definePage(() => INFO.value);
</script>

<style lang="scss" scoped>
.hiyeyicy {
	height: 100%;

	> .main {
		container: adminForm / inline-size;
		--MI-adminPanelWidth: 100%;
		--MI-formFieldBg: var(--MI_THEME-bg);
		--MI-formLabelSize: .94rem;
		--MI-formFontSize: 16px;
		--MI-formHeight: 49px;
		--MI-formLabelGap: 7px;
		--MI-formBorder: var(--MI_THEME-divider);
		--MI-controlRadius: 12px;
		--MI-touchTarget: 44px;
	}

	> .nav {
		max-height: 100%;
		box-sizing: border-box;
		padding: 16px 14px calc(84px + env(safe-area-inset-bottom));
		overflow-y: auto;
		scrollbar-width: thin;
	}

	.heading {
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: 1.16rem;
		margin-bottom: 14px;

		i {
			background: var(--MI_THEME-accentedBg);
			color: var(--MI_THEME-accent);
			padding: 8px;
			border-radius: 12px;
		}
	}

	.role {
		margin-inline-start: auto;
		border-radius: 20px;
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
		font-size: .85rem;
		padding: 5px 10px;
	}

	.pending {
		display: flex;
		align-items: center;
		gap: 9px;
		margin-bottom: 10px;
		padding: 0 12px;
		min-height: 44px;
		font-size: .94rem;
		color: var(--MI_THEME-infoWarnFg);
		background: var(--MI_THEME-infoWarnBg);
		border-radius: var(--MI-radius);
		i:last-child { margin-inline-start: auto; }
	}

	.warnings {
		margin: 10px 0 14px;
		border-radius: var(--MI-radius);
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
		font-size: .93rem;

		summary {
			display: flex;
			align-items: center;
			gap: 8px;
			min-height: 44px;
			cursor: pointer;
			padding-inline: 12px;
			list-style: none;

			&::-webkit-details-marker { display: none; }
			b { margin-inline-start: auto; }
		}

		&[open] summary i:last-child { transform: rotate(180deg); }
	}

	.warning {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 10px 12px;
		gap: 10px;
		border-top: 1px solid var(--MI_THEME-divider);
		line-height: 1.5;

		span:last-child { flex: none; }
	}

	.nav :deep(.rrevdjwu.settings > .group) {
		> .title {
			font-weight: 600;
			font-size: .9rem;
			color: var(--MI_THEME-fgTransparentWeak, var(--MI_THEME-fg));
			margin: 0 0 7px 8px;
		}

		> .items {
			display: grid;
			gap: 3px;
			background: transparent;
			overflow: visible;

			> .item {
				border: 0;
				min-height: 42px;
				border-radius: 12px;
				padding: 7px 8px;
				gap: 6px;

				&::after { display: none; }
				> .icon { flex: none; width: 24px; opacity: 1; }
				> .text { padding: 0; min-width: 0; }
				&.active { font-weight: 600; }
			}
		}
	}

	.nav :deep(.rrevdjwu.mobile > .group > .items) {
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 134px), 1fr));
		gap: 8px;

		> .item {
			background: var(--MI_THEME-panel);
			padding: 10px;
			min-height: 56px;
			box-shadow: var(--home-shadow);
			> .icon {
				background: var(--MI_THEME-accentedBg);
				color: var(--MI_THEME-accent);
				width: 32px;
				line-height: 32px;
				border-radius: 10px;
			}
			&:active { background: var(--MI_THEME-accentedBg); }
		}
	}

	&.wide {
		display: flex;
		margin: 0 auto;
		max-width: 1160px;
		gap: 20px;

		> .nav {
			position: sticky;
			top: 0;
			width: 32%;
			padding-bottom: 16px;
			max-width: 256px;
			box-sizing: border-box;
			background: var(--MI_THEME-panel);
			border-radius: var(--MI-radius);
			margin-top: 16px;
			box-shadow: var(--home-shadow);
			overflow: auto;
			height: calc(100cqh - 32px);
			overscroll-behavior: contain;
		}

		> .main {
			flex: 1;
			min-width: 0;
		}
	}
}
</style>
