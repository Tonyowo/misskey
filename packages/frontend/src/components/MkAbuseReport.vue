<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkFolder :canPage="false" @opened="loadEvidence">
	<template #icon>
		<i v-if="report.resolved && report.resolvedAs === 'accept'" class="ti ti-check" style="color: var(--MI_THEME-success)"></i>
		<i v-else-if="report.resolved && report.resolvedAs === 'reject'" class="ti ti-x" style="color: var(--MI_THEME-error)"></i>
		<i v-else-if="report.resolved" class="ti ti-slash"></i>
		<i v-else class="ti ti-exclamation-circle" style="color: var(--MI_THEME-warn)"></i>
	</template>
	<template #label><MkAcct :user="report.targetUser"/> · {{ status }}</template>
	<template #caption>{{ reportSummary(report.comment) }}</template>
	<template #suffix><span class="_nowrap"><MkTime :time="report.createdAt"/></span></template>
	<template #footer>
		<div class="_buttons">
			<MkA v-if="iAmAdmin || !report.targetUser.isStaff" class="_link" style="align-self: center;" :to="'/admin/user/' + report.targetUserId">{{ i18n.ts._communityPanel.userActions }}</MkA>
			<MkButton v-if="!report.resolved || reviewable" primary rounded :disabled="!canSubmit" @click="submit">
				<i class="ti ti-check" aria-hidden="true"></i> {{ reviewable ? labels.saveReview : applying ? t.combined : labels.saveResolution }}
			</MkButton>
			<template v-if="iAmAdmin && report.targetUser.host != null && instance.federation !== 'none'">
				<MkButton :disabled="forwarded || saving" rounded @click="forward"><i class="ti ti-corner-up-right"></i> {{ i18n.ts._abuseUserReport.forward }}</MkButton>
				<button v-tooltip:dialog="i18n.ts._abuseUserReport.forwardDescription" type="button" class="_button _help" :aria-label="i18n.ts._abuseUserReport.forwardDescription"><i class="ti ti-help-circle" aria-hidden="true"></i></button>
			</template>
			<button class="_button" :aria-label="i18n.ts.more" style="margin-left: auto; width: 34px;" @click="showMenu"><i class="ti ti-dots"></i></button>
		</div>
	</template>

	<div class="_gaps_s">
		<MkFolder :withSpacer="false">
			<template #icon><MkAvatar :user="report.targetUser" style="width: 18px; height: 18px;"/></template>
			<template #label>{{ i18n.ts.target }}: <MkAcct :user="report.targetUser"/></template>
			<template #suffix><span :class="$style.identifier">#{{ report.targetUserId.toUpperCase() }}</span></template>

			<div style="height: 300px; --MI-stickyTop: 0; --MI-stickyBottom: 0;">
				<RouterView :router="targetRouter"/>
			</div>
		</MkFolder>

		<MkFolder :defaultOpen="true">
			<template #icon><i class="ti ti-message-2"></i></template>
			<template #label>{{ i18n.ts.details }}</template>
			<div class="_gaps_s">
				<Mfm :text="report.comment" :linkNavigationBehavior="'window'"/>
				<section v-if="noteId" :class="$style.history">
					<MkA v-if="note" :to="'/notes/' + noteId" class="_link">{{ t.evidence }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
					<MkLoading v-if="loading"/>
					<template v-else-if="note">
						<div :class="$style.meta"><MkAcct :user="note.user"/><MkTime :time="note.createdAt" mode="detail"/></div>
						<details v-if="note.cw != null">
							<summary>{{ note.cw || i18n.ts._cw.show }}</summary>
							<p>{{ note.text }}</p>
						</details>
						<p v-else-if="note.text">{{ note.text }}</p>
						<small v-if="note.files?.length">{{ i18n.ts.files }} · {{ note.files.length }}</small>
					</template>
					<p v-else>{{ t.unavailable }}</p>
				</section>
			</div>
		</MkFolder>

		<MkFolder :withSpacer="false">
			<template #icon><MkAvatar :user="report.reporter" style="width: 18px; height: 18px;"/></template>
			<template #label>{{ i18n.ts.reporter }}: <MkAcct :user="report.reporter"/></template>
			<template #suffix><span :class="$style.identifier">#{{ report.reporterId.toUpperCase() }}</span></template>

			<div style="height: 300px; --MI-stickyTop: 0; --MI-stickyBottom: 0;">
				<RouterView :router="reporterRouter"/>
			</div>
		</MkFolder>

		<MkFolder :defaultOpen="false">
			<template #icon><i class="ti ti-message-2"></i></template>
			<template #label>{{ i18n.ts.moderationNote }}</template>
			<template #suffix>{{ moderationNote.length > 0 ? '...' : i18n.ts.none }}</template>
			<div class="_gaps_s">
				<MkTextarea v-model="moderationNote" :disabled="saving || savingNote" :ariaLabel="i18n.ts.moderationNote">
					<template #caption>{{ i18n.ts._communityPanel.noteAccess }}</template>
				</MkTextarea>
			<small>{{ safety.noteHint }}</small>
			<div v-if="noteDirty" class="_buttons">
				<MkButton primary rounded :disabled="savingNote" @click="saveNote">{{ i18n.ts.save }}</MkButton>
				<MkButton rounded :disabled="savingNote" @click="moderationNote = savedNote">{{ i18n.ts.discard }}</MkButton>
			</div>
			</div>
		</MkFolder>

		<MkFolder v-if="localTarget" :defaultOpen="true" :canPage="false">
			<template #icon><i class="ti ti-history" aria-hidden="true"></i></template>
			<template #label>{{ t.history }}</template>
			<template #suffix><span v-if="active">{{ t.active }}</span></template>
			<MkDiscipline :userId="report.targetUserId" :reportId="report.id" @status="updateStatus"/>
		</MkFolder>
		<section v-if="report.resolved" :class="$style.history" class="_gaps_s">
			<div>
				<strong>{{ labels.original }} · {{ outcomeLabel(report.resolvedAt ? report.initialResolvedAs : report.resolvedAs) }}</strong>
				<div :class="$style.meta">
					<MkAcct v-if="report.assignee" :user="report.assignee"/>
					<time v-if="report.resolvedAt" :datetime="report.resolvedAt">{{ dateString(report.resolvedAt) }}</time>
					<span v-if="report.resolutionSeconds != null">{{ i18n.tsx._communityModeration.elapsed({ duration: durationLabel(report.resolutionSeconds) }) }}</span>
				</div>
				<p v-if="report.resolutionReason">{{ report.resolutionReason }}</p>
			</div>
			<div v-if="report.reviewedAt">
				<strong>{{ labels.review }} · {{ report.initialResolvedAs === report.resolvedAs ? labels.upheld : labels.changed }} · {{ outcomeLabel(report.resolvedAs) }}</strong>
				<div :class="$style.meta">
					<MkA v-if="report.reviewerId" :to="'/admin/user/' + report.reviewerId" class="_link">{{ labels.reviewer }} #{{ report.reviewerId }}</MkA>
					<time :datetime="report.reviewedAt">{{ dateString(report.reviewedAt) }}</time>
				</div>
				<p>{{ report.reviewReason }}</p>
			</div>
		</section>
		<section v-if="!report.resolved || reviewable" class="_gaps_s">
			<small v-if="noteDirty" role="status">{{ safety.pendingNote }}</small>
			<small v-if="reviewable && linked">{{ t.withdrawFirst }}</small>
			<strong>{{ reviewable ? labels.review : labels.decision }}</strong>
			<div :class="$style.choices" role="group" :aria-label="labels.decision">
				<button
					v-for="value in decisions" :key="value ?? 'other'" class="_button"
					type="button" :disabled="saving || (linked && value !== 'accept')" :aria-pressed="decision === value" @click="choose(value)"
				>{{ outcomeLabel(value) }}</button>
			</div>
			<label :class="$style.field">
				<span>{{ reviewable ? labels.reviewReason : t.internal }}</span>
				<textarea v-model="reason" rows="3" maxlength="1024" required :disabled="saving" :placeholder="labels.reasonHint"></textarea>
			</label>
			<div :class="$style.templates">
				<button v-for="item in templates" :key="item.title" type="button" class="_button" :disabled="saving || (linked && item.decision !== 'accept')" @click="applyTemplate(item)">{{ item.title }}</button>
				<small>{{ reason.length }} / 1024</small>
			</div>
			<template v-if="canApply">
				<strong>{{ t.manage }}</strong>
				<div :class="$style.choices" role="group" :aria-label="t.manage">
					<button v-for="k in kinds" :key="k" type="button" class="_button" :disabled="saving || ((!checked || active) && k !== 'only')" :aria-pressed="kind === k" @click="kind = k">{{ t[k] }}</button>
				</div>
				<small v-if="active">{{ t.active }}</small>
				<template v-if="applying">
					<small>{{ kind === 'mute' ? t.muteHint : kind === 'freeze' ? t.freezeHint : t.warnHint }}</small>
					<div v-if="kind !== 'warn'" :class="$style.choices">
						<button v-for="(h, i) in hours" :key="h" type="button" class="_button" :aria-pressed="duration === h" :disabled="saving" @click="duration = h">{{ periods[i] }}</button>
					</div>
					<label :class="$style.field">{{ t.reason }}
						<textarea v-model="notice" rows="3" maxlength="500" :placeholder="t.hint" :disabled="saving" required></textarea>
					</label>
				</template>
			</template>
		</section>
	</div>
</MkFolder>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import * as Misskey from 'misskey-js';
import { instance } from '@/instance.js';
import { url } from '@@/js/config.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import MkDiscipline from '@/components/MkDiscipline.vue';
import { reportedNoteId, reportSummary } from '@/utility/report-form.js';
import MkButton from '@/components/MkButton.vue';
import { $i, iAmAdmin } from '@/i.js';
import { canReviewReport, durationLabel, outcomeLabel } from '@/utility/abuse-report.js';
import type { Decision } from '@/utility/abuse-report.js';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
import { dateString } from '@/filters/date.js';
import MkFolder from '@/components/MkFolder.vue';
import RouterView from '@/components/global/RouterView.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { createRouter } from '@/router.js';

const props = defineProps<{
	report: Misskey.entities.AdminAbuseUserReportsResponse[number];
}>();

const emit = defineEmits<{
	(ev: 'resolved', reportId: string): void;
}>();

const targetRouter = createRouter(`/admin/user/${props.report.targetUserId}`);
targetRouter.init();
const reporterRouter = createRouter(`/admin/user/${props.report.reporterId}`);
reporterRouter.init();

const moderationNote = ref(props.report.moderationNote ?? '');

const savedNote = ref(moderationNote.value);
const noteDirty = computed(() => savedNote.value !== moderationNote.value);
const savingNote = ref(false);
const safety = i18n.ts._communityProtection;

async function saveNote() {
	if (savingNote.value || saving.value || !noteDirty.value) return;
	const note = moderationNote.value;
	savingNote.value = true;
	try {
		await os.apiWithDialog('admin/update-abuse-user-report', {
			reportId: props.report.id,
			moderationNote: note,
		});
		savedNote.value = note;
	} catch {
		// Keep the draft and retry action visible.
	} finally {
		savingNote.value = false;
	}
}

const t = i18n.ts._discipline;
const noteId = reportedNoteId(props.report.comment, url);
const note = ref<Misskey.entities.Note | null>(null);
const loading = ref(false);

async function loadEvidence() {
	if (!noteId || loading.value) return;
	loading.value = true;
	try {
		const result = await misskeyApi('notes/show', { noteId });
		note.value = result.userId === props.report.targetUserId && !result.isHidden ? result : null;
	} catch {
		note.value = null;
	} finally {
		loading.value = false;
	}
}

const localTarget = props.report.targetUser.host == null && !props.report.targetUser.isStaff;
const checked = ref(false);
const active = ref(false);
const linked = ref(false);

function updateStatus(restricted: boolean, associated: boolean) {
	checked.value = true;
	active.value = restricted;
	linked.value = associated;
}

const kinds = ['only', 'warn', 'mute', 'freeze'] as const;
const kind = ref<typeof kinds[number]>('only');
const hours = [1, 24, 72, 168];
const periods = [t.hour, t.day, t.threeDays, t.week];
const duration = ref(24);
const notice = ref('');
let request: { key: string; id: string } | undefined;
const canApply = computed(() => localTarget && !props.report.targetUser.isSuspended && !props.report.resolved && decision.value === 'accept');
const applying = computed(() => canApply.value && kind.value !== 'only');
const labels = i18n.ts._communityModeration;
const reviewable = computed(() => $i != null && canReviewReport(props.report, $i.id));
const status = computed(() => {
	if (!props.report.resolved) return labels.pending;
	if (props.report.reviewedAt) return props.report.initialResolvedAs === props.report.resolvedAs ? labels.upheld : labels.changed;
	return reviewable.value ? labels.reviewable : outcomeLabel(props.report.resolvedAs);
});
const decisions: Decision[] = ['accept', 'reject', null];
const decision = ref<Decision | undefined>(undefined);
const reason = ref('');
const saving = ref(false);
const submitted = ref(false);
const forwarded = ref(props.report.forwarded);
const canSubmit = computed(() => (!applying.value || (checked.value && !active.value && !!notice.value.trim())) &&
	(!linked.value || decision.value === 'accept') && !submitted.value && !noteDirty.value && !savingNote.value && !saving.value && decision.value !== undefined && !!reason.value.trim() && reason.value.length <= 1024);
const templates = [
	{ title: labels.spam, text: labels.spamText, decision: 'accept' },
	{ title: labels.harassment, text: labels.harassmentText, decision: 'accept' },
	{ title: labels.evidence, text: labels.evidenceText, decision: 'reject' },
	{ title: labels.duplicate, text: labels.duplicateText, decision: null },
] as const;

function choose(value: Decision) {
	if (templates.some(item => item.text === reason.value && item.decision !== value)) reason.value = '';
	if (value !== 'accept') kind.value = 'only';
	decision.value = value;
}

async function applyTemplate(item: typeof templates[number]) {
	if (reason.value.trim() && reason.value !== item.text && (await os.confirm({
		type: 'question', text: labels.replaceReason,
	})).canceled) return;
	choose(item.decision);
	reason.value = item.text;
}

async function submit() {
	if (!canSubmit.value || decision.value === undefined || (props.report.resolved && !reviewable.value)) return;
	const review = reviewable.value;
	const data = { reportId: props.report.id, resolvedAs: decision.value, reason: reason.value.trim() };
	const sanction = applying.value && kind.value !== 'only' ? {
		reportId: data.reportId, userId: props.report.targetUserId, action: kind.value,
		hours: kind.value === 'warn' ? undefined : duration.value, reason: notice.value.trim(), resolutionReason: data.reason,
	} : null;
	saving.value = true;
	try {
		const { canceled } = await os.confirm({
			type: 'question',
			title: sanction ? [t.combined, '@' + props.report.targetUser.username, t[sanction.action], sanction.hours && periods[hours.indexOf(sanction.hours)]].filter(Boolean).join(' · ')
				: (review ? labels.saveReview : labels.saveResolution) + ' · ' + outcomeLabel(data.resolvedAs),
			text: sanction ? t.internal + '\n' + data.reason + '\n\n' + t.reason + '\n' + sanction.reason : data.reason,
			plainText: true,
		});
		if (canceled) return;
		if (sanction) {
			const key = JSON.stringify(sanction);
			if (request?.key !== key) request = { key, id: crypto.randomUUID() };
			await os.apiWithDialog('admin/discipline', { ...sanction, requestId: request.id }, undefined, {
				'3b60a508-65a5-4521-985f-3f5bbc406b78': { text: t.error },
			});
		} else {
			await os.apiWithDialog(review ? 'admin/review-abuse-user-report' : 'admin/resolve-abuse-user-report', data, undefined, {
				'cd45d1fe-03cc-4a8c-a4cc-b41420c15e63': { text: labels.conflict },
				'e18b90cd-34a0-4a70-985a-427ebb0245f4': { text: labels.conflict },
			});
		}
		submitted.value = true;
		emit('resolved', props.report.id);
	} catch {
		// apiWithDialog reports errors. Keep the moderator's input for retry.
	} finally {
		saving.value = false;
	}
}

async function forward() {
	if (!iAmAdmin || instance.federation === 'none' || forwarded.value || saving.value) return;
	saving.value = true;
	try {
		if ((await os.confirm({ type: 'warning', text: i18n.ts._abuseUserReport.forwardDescription })).canceled) return;
		await os.apiWithDialog('admin/forward-abuse-user-report', { reportId: props.report.id });
		forwarded.value = true;
	} catch {
		// apiWithDialog already showed the error.
	} finally {
		saving.value = false;
	}
}

function showMenu(ev: PointerEvent) {
	os.popupMenu([{
		icon: 'ti ti-hash',
		text: labels.copyId,
		action: () => {
			copyToClipboard(props.report.id);
		},
	}, {
		icon: 'ti ti-json',
		text: labels.copyJson,
		action: () => {
			copyToClipboard(JSON.stringify({ ...props.report, moderationNote: savedNote.value, forwarded: forwarded.value }, null, '\t'));
		},
	}], ev.currentTarget ?? ev.target);
}
</script>

<style lang="scss" module>
.identifier {
	white-space: nowrap;
}

@media (max-width: 560px) {
	.identifier { display: none; }
}

.history {
	background: var(--MI_THEME-bg);
	border-radius: 12px;
	padding: 14px;
	overflow-wrap: anywhere;

	> div + div {
		border-top: 1px solid var(--MI_THEME-divider);
		padding-top: 12px;
	}

	p {
		margin: 8px 0 0;
		white-space: pre-wrap;
	}
}

.meta, .templates, .choices {
	display: flex;
	gap: 8px;
	flex-wrap: wrap;
	align-items: center;
}

.meta {
	font-size: .88em;
	margin-top: 6px;
	opacity: .8;
}

.choices button, .templates button {
	padding: 9px 12px;
	background: var(--MI_THEME-buttonBg);
	border-radius: 20px;

	&:hover {
		background: var(--MI_THEME-buttonHoverBg);
	}
}

.choices button {
	flex: 1 1 auto;

	&[aria-pressed=true] {
		background: var(--MI_THEME-accentedBg);
		box-shadow: inset 0 0 0 1px var(--MI_THEME-accent);
		font-weight: bold;
	}
}

.templates {
	font-size: .9em;

	small {
		margin-left: auto;
	}
}

.field {
	display: grid;
	gap: 8px;

	textarea {
		box-sizing: border-box;
		width: 100%;
		padding: 12px;
		resize: vertical;
		min-height: 88px;
		border-radius: 10px;
		font: inherit;
		line-height: 1.5;
		color: var(--MI_THEME-fg);
		background: var(--MI_THEME-bg);
		border: 1px solid var(--MI_THEME-divider);

		&:focus {
			outline: 2px solid var(--MI_THEME-focus);
		}
	}
}
</style>
