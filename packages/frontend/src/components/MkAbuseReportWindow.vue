<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModal ref="uiWindow" :preferType="compact ? 'drawer' : 'dialog'" @closed="emit('closed')" @esc="close" @click="close">
	<section :class="$style.panel" role="dialog" aria-modal="true" :aria-label="title">
		<header :class="$style.header">
			<strong>{{ title }}</strong>
			<button class="_button" :disabled="sending" :aria-label="i18n.ts.close" @click="close"><i class="ti ti-x" aria-hidden="true"></i></button>
		</header>
		<div :class="$style.body">
			<template v-if="sent">
				<strong role="status"><i class="ti ti-circle-check" aria-hidden="true"></i> {{ labels.sent }}</strong>
				<div>{{ labels.sentHint }}</div>
				<MkButton primary full large rounded @click="showReports">{{ i18n.ts._communityGrowth.reports }}</MkButton>
				<template v-if="target">
					<MkButton full large :disabled="didHide" @click="hide">{{ didHide ? labels.savedHere : labels[target.kind] }}</MkButton>
					<small>{{ labels.scope }}</small>
				</template>
			</template>
			<template v-else>
				<details :class="$style.evidence">
					<summary>
						<img v-if="preview?.image" :src="preview.image" alt=""/>
						<span v-else :class="$style.icon"><i class="ti ti-shield" aria-hidden="true"></i></span>
						<span :class="$style.copy">
							<strong class="_nowrap">{{ user.name || '@' + account }}</strong>
							<small v-if="user.name" dir="ltr">@{{ account }}</small>
							<small class="_nowrap">{{ preview?.text || labels.evidence }}</small>
						</span>
						<i class="ti ti-chevron-right" aria-hidden="true"></i>
					</summary>
					<div class="_selectable">
						{{ labels.evidence }} · @{{ account }}
						<div v-for="link in links" :key="link">{{ link }}</div>
					</div>
				</details>
				<small v-if="evidence.kind !== 'note'">{{ hint }}</small>
				<strong>{{ labels.reason }}</strong>
				<div role="group" :aria-label="labels.reason" :class="$style.reasons">
					<button
						v-for="item in reasons" :key="item" class="_button" type="button" :disabled="sending"
						:aria-pressed="reason === item" @click="reason = item === reason ? undefined : item"
					>{{ item === 'spam' ? i18n.ts._communityProtection.spam : labels[item] }}</button>
				</div>
				<MkTextarea v-model="details" :placeholder="hint" :ariaLabel="labels.details" :disabled="sending" :required="required">
					<template #label>{{ required ? labels.required : labels.details }}</template>
					<template #caption>{{ comment.length }} / {{ reportLimit }} <span v-if="tooLong" role="alert">{{ labels.tooLong }}</span></template>
				</MkTextarea>
				<div v-if="failed" role="alert">
					{{ labels.reportFailed }}
					<a class="_link" style="display: inline-block;" href="/my/reports" target="_blank" rel="noopener">{{ i18n.ts._communityGrowth.reports }}</a>
				</div>
				<label v-if="evidence.kind === 'note' && !didHide" :class="$style.hideOption">
					<input v-model="alsoHide" type="checkbox" :disabled="sending"/>
					<span>{{ i18n.ts._postTools.alsoHide }}<small>{{ labels.scope }}</small></span>
				</label>
				<MkButton primary full large rounded :disabled="!valid || sending" @click="send">{{ sending ? labels.sending : labels.submit }}</MkButton>
			</template>
		</div>
	</section>
</MkModal>
</template>

<script setup lang="ts">
import * as os from '@/os.js';
import { recordSignal } from '@/utility/community-pulse.js';
import { computed, onUnmounted, ref, useTemplateRef } from 'vue';
import * as Misskey from 'misskey-js';
import { url } from '@@/js/config.js';
import { userPage } from '@@/js/user.js';
import type { ReportEvidence, ReportReason } from '@/utility/report-form.js';
import type { HideTarget } from '@/utility/temporary-hide.js';
import MkModal from '@/components/MkModal.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import MkButton from '@/components/MkButton.vue';
import { composeReport, evidenceLinks, reasons, reportLimit } from '@/utility/report-form.js';
import { hideList } from '@/utility/temporary-hide.js';
import { hideTemporarily } from '@/utility/hide-actions.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { globalEvents } from '@/events.js';
import { mainRouter } from '@/router.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{
	user: Misskey.entities.UserLite;
	evidence?: ReportEvidence;
	commentTarget?: boolean;
	preview?: { text?: string; image?: string | null };
}>();

const emit = defineEmits<{ closed: [] }>();
const uiWindow = useTemplateRef('uiWindow');
const media = window.matchMedia('(max-width: 600px)');
const compact = ref(media.matches);

function resize() {
	compact.value = media.matches;
}

media.addEventListener('change', resize);
onUnmounted(() => media.removeEventListener('change', resize));

const confirming = ref(false);

async function close() {
	if (sending.value || confirming.value) return;
	if (!sent.value && (reason.value || details.value.trim() || alsoHide.value)) {
		confirming.value = true;
		try {
			const { canceled } = await os.confirm({ type: 'warning', text: i18n.ts._communityProtection.discardReport, danger: true, okText: i18n.ts.discard });
			if (canceled) return;
		} finally {
			confirming.value = false;
		}
	}
	uiWindow.value?.close();
}

const labels = i18n.ts._communitySafety;
const evidence: ReportEvidence = props.evidence ?? { kind: 'user' };
const title = props.commentTarget && evidence.kind === 'note' ? i18n.ts._postTools.reportComment : labels[`${evidence.kind}Report`];
const hint = props.commentTarget && evidence.kind === 'note' ? labels.details : labels[`${evidence.kind}Hint`];
const account = Misskey.acct.toString(props.user);
const links = evidenceLinks(evidence, url, userPage(props.user));
const details = ref('');
const reason = ref<ReportReason>();
const sending = ref(false);
const alsoHide = ref(false);
const sent = ref(false);
const failed = ref(false);

const required = computed(() => !reason.value || reason.value === 'other' || evidence.kind === 'user');
const comment = computed(() => composeReport(title, reason.value === 'spam' ? i18n.ts._communityProtection.spam : reason.value && labels[reason.value], account, links, details.value));
const tooLong = computed(() => comment.value.length > reportLimit);
const valid = computed(() => !tooLong.value && (!required.value || !!details.value.trim()));

function hideTarget(): HideTarget | null {
	switch (evidence.kind) {
		case 'note': return { kind: 'post', value: evidence.id };
		case 'chat': return { kind: 'message', value: evidence.id };
		case 'user': return { kind: 'author', value: props.user.id, author: account };
		case 'content': return null;
	}
}

const target = hideTarget();
const didHide = computed(() => !!target && !!hideList()?.rules.value.some(rule => rule.kind === target.kind && rule.value === target.value));

function hide() {
	if (target && !didHide.value) hideTemporarily(target);
}

function showReports() {
	mainRouter.push('/my/reports');
	uiWindow.value?.close();
}

async function send() {
	if (confirming.value || sending.value || sent.value || !valid.value) return;
	sending.value = true;
	failed.value = false;
	const controller = new AbortController();
	const timeout = window.setTimeout(() => controller.abort(), 20000);
	try {
		await misskeyApi('users/report-abuse', { userId: props.user.id, comment: comment.value }, undefined, controller.signal);
		sent.value = true;
	} catch {
		failed.value = true;
	} finally {
		window.clearTimeout(timeout);
		sending.value = false;
	}
	if (sent.value) {
		if (alsoHide.value) hide();
		globalEvents.emit('abuseReportSubmitted');
		if (evidence.kind === 'note') recordSignal(evidence.id, 'reports');
	}
}
</script>

<style lang="scss" module>
.panel {
	width: min(464px, 100%);
	max-height: calc(100dvh - 32px);
	display: flex;
	flex-direction: column;
	margin: auto;
	border-radius: 18px;
	background: var(--MI_THEME-panel);
	overflow: hidden;
	overflow-wrap: anywhere;

	@media (max-width: 600px) {
		width: 100%;
		max-height: calc(100dvh - 20px);
		border-radius: 22px 22px 0 0;
	}
}

.header {
	position: relative;
	display: grid;
	place-items: center;
	min-height: 55px;
	flex-shrink: 0;
	padding-inline: 52px;
	border-bottom: 1px solid var(--MI_THEME-divider);
	font-size: 1.14rem;

	button {
		position: absolute;
		right: 10px;
		width: 44px;
		height: 44px;
		font-size: 1.3rem;
	}
}

.body {
	display: flex;
	flex-direction: column;
	gap: 16px;
	padding: 0 24px max(20px, env(safe-area-inset-bottom));
	overflow: auto;
	overscroll-behavior: contain;

	> * { flex-shrink: 0; }
	> :first-child:not(.evidence) { margin-top: 20px; }
	textarea {
		min-height: 100px;
		height: 100px;
		background: var(--MI_THEME-bg);
		border-radius: 12px;
		padding: 14px;
	}
}

.hideOption {
	display: flex;
	align-items: center;
	gap: 10px;
	min-height: 44px;
	cursor: pointer;

	input { width: 18px; height: 18px; flex: none; accent-color: var(--MI_THEME-accent); }
	small { display: block; margin-top: 4px; color: var(--MI_THEME-muted, var(--MI_THEME-fg)); }
}

.evidence {
	border-bottom: 1px solid var(--MI_THEME-divider);

	summary {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 81px;
		cursor: pointer;
		&::-webkit-details-marker { display: none; }
		> i { color: var(--MI_THEME-accent); }
	}

	&[open] summary > i { transform: rotate(90deg); }
	img, .icon {
		display: grid;
		place-items: center;
		width: 53px;
		height: 53px;
		object-fit: cover;
		border-radius: 12px;
		background: var(--MI_THEME-bg);
		color: var(--MI_THEME-accent);
	}
	> div { padding-bottom: 12px; font-size: .93rem; }
}

.copy {
	display: grid;
	gap: 6px;
	min-width: 0;
	flex: 1;
	small { font-size: .93rem; color: var(--MI_THEME-muted, var(--MI_THEME-fg)); }
}

.reasons {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	button {
		min-height: 38px;
		padding: 0 12px;
		border-radius: 99px;
		background: var(--MI_THEME-bg);
		&[aria-pressed="true"] {
			box-shadow: inset 0 0 0 1px var(--MI_THEME-brand, var(--MI_THEME-accent));
			color: var(--MI_THEME-accent);
			background: var(--MI_THEME-accentedBg);
		}
	}
}
</style>
