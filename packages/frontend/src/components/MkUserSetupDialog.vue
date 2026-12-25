<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModalWindow
	ref="dialog"
	:width="480"
	branded
	:height="null"
	data-testid="user-setup-dialog"
	@close="close"
	@esc="close"
	@closed="emit('closed')"
>
	<template #header>{{ title }}</template>
	<div :class="[$style.pageRoot, { [$style.privacy]: privacyVisible }]">
		<button v-if="!privacyVisible" type="button" class="_button" :class="$style.more" :disabled="busy" :aria-label="i18n.ts.more" data-testid="user-setup-more" @click="more">
			<i class="ti ti-dots" aria-hidden="true"></i>
		</button>
		<template v-if="privacyVisible">
			<XPrivacy ref="privacy"/>
			<MkButton primary full rounded large :class="$style.primary" :disabled="busy" data-testid="user-setup-continue" @click="leavePrivacy">{{ i18n.ts.done }}</MkButton>
		</template>
		<div v-show="!privacyVisible" v-if="page !== 2" :key="page">
			<div :class="$style.steps" aria-hidden="true">
				<span v-for="step in 2" :key="step" :class="{ [$style.current]: step === 1 || page !== 0 }"></span>
			</div>
			<XProfile v-if="page === 1" ref="profile"/>
			<XFollow v-else :people="page === 3" @selection="selectTopic" @compose="compose"/>
		</div>
	</div>
	<template v-if="!privacyVisible" #footer>
		<div :class="$style.actions">
			<MkButton full large primary rounded :class="$style.primary" :disabled="busy" data-testid="user-setup-continue" @click="advance">
				{{ page === 3 ? labels.enterHome : page === 1 ? i18n.ts.save : labels.meet }}
			</MkButton>
			<button v-if="page === 0" type="button" class="_textButton" :class="$style.link" :disabled="busy" data-testid="user-setup-browse" @click="browse">{{ labels.enterHome }}</button>
			<button v-else-if="page === 1" type="button" class="_textButton" :class="$style.link" :disabled="busy" data-testid="user-setup-skip" @click="skipProfile">{{ i18n.ts.cancel }}</button>
			<div v-else :class="$style.links">
				<button type="button" class="_textButton" :class="$style.link" :disabled="busy" data-testid="user-setup-back" @click="back">{{ labels.reselect }}</button>
				<button type="button" class="_textButton" :class="$style.link" :disabled="busy" data-testid="user-setup-profile" @click="page = 1">{{ i18n.ts.editProfile }}</button>
			</div>
		</div>
	</template>
</MkModalWindow>
</template>

<script lang="ts" setup>
import { computed, ref, useTemplateRef, watch } from 'vue';
import { $i } from '@/i.js';
import { discussionPost } from '@/utility/discussion-post.js';
import { mainRouter } from '@/router.js';
import { topicPath } from '@/utility/community-topics.js';
import MkModalWindow from '@/components/MkModalWindow.vue';
import MkButton from '@/components/MkButton.vue';
import XProfile from '@/components/MkUserSetupDialog.Profile.vue';
import XFollow from '@/components/MkUserSetupDialog.Follow.vue';
import XPrivacy from '@/components/MkUserSetupDialog.Privacy.vue';
import { i18n } from '@/i18n.js';
import { store } from '@/store.js';
import * as os from '@/os.js';

const emit = defineEmits<{
	(ev: 'closed'): void;
}>();

const profile = useTemplateRef('profile');
const submitting = ref(false);
const dialog = useTemplateRef('dialog');

// Keep legacy value 2 for users resuming privacy. Step 3 is the recommendation page.
const page = ref([1, 2, 3].includes(store.s.accountSetupWizard) ? store.s.accountSetupWizard : 0);
const privacy = useTemplateRef('privacy');
const editingPrivacy = ref(false);
const privacyVisible = computed(() => editingPrivacy.value || page.value === 2);
const labels = i18n.ts._communityLayout;
const title = computed(() => privacyVisible.value ? i18n.ts._initialAccountSetting.privacySetting
	: page.value === 1 ? labels.introProfile : page.value === 3 ? labels.meet : labels.chooseInterests);
const topic = ref<string>();
const saving = ref(false);
const busy = computed(() => submitting.value || saving.value || profile.value?.saving === true || privacy.value?.saving === true);

function more(ev: PointerEvent) {
	os.popupMenu([
		page.value === 1 ? {
			icon: 'ti ti-arrow-left', text: labels.reselect, action: back,
		} : null,
		{
			icon: 'ti ti-lock', text: i18n.ts._initialAccountSetting.privacySetting,
			action: () => { editingPrivacy.value = true; },
		},
		page.value === 0 && topic.value ? {
			icon: 'ti ti-hash', text: i18n.tsx._communityContent.visitTopic({ tag: topic.value }), action: visitTopic,
		} : null,
		{
			icon: 'ti ti-help-circle', text: i18n.ts._firstSteps.guide,
			action: launchTutorial,
		},
	], ev.currentTarget ?? ev.target);
}

async function leavePrivacy() {
	if (busy.value) return;
	if (page.value === 2) await setupComplete();
	else editingPrivacy.value = false;
}

async function skipProfile() {
	if (await canLeave()) page.value = 3;
}

function selectTopic(tag: string | undefined, busy: boolean) {
	topic.value = tag;
	saving.value = busy;
}

async function compose(tag?: string) {
	if (!$i || !await setupComplete()) return;
	mainRouter.push('/');
	await os.post(tag ? discussionPost(tag, $i.id) : {});
}

async function browse() {
	if (await setupComplete()) mainRouter.push('/');
}

async function visitTopic() {
	const selected = topic.value;
	if (!selected || !await setupComplete()) return;
	mainRouter.pushByPath(topicPath(selected));
}

watch(page, () => {
	void store.set('accountSetupWizard', page.value).catch(() => { /* The next step retries persistence. */ });
});

async function advance() {
	if (busy.value) return;
	if (page.value === 0) {
		page.value = 3;
		return;
	}
	if (page.value === 3) {
		if (await setupComplete()) mainRouter.push('/');
		return;
	}
	if (!profile.value) return;
	submitting.value = true;
	try {
		if (!await profile.value.save()) return;
		page.value = 3;
	} catch {
		// apiWithDialog reports the error. Keep the form and all unsaved inputs.
	} finally {
		submitting.value = false;
	}
}

async function canLeave() {
	if (busy.value) return false;
	if (!profile.value?.dirty) return true;
	const { canceled } = await os.confirm({ type: 'warning', danger: true, text: i18n.ts._imageEffector.discardChangesConfirm, okText: i18n.ts.discard });
	return !canceled;
}

async function back() {
	if (await canLeave()) page.value = 0;
}

async function close() {
	if (privacyVisible.value) return leavePrivacy();
	if (await canLeave()) await setupComplete();
}

async function setupComplete(): Promise<boolean> {
	if (busy.value) return false;
	submitting.value = true;
	try {
		// Persist completion before the next page or tab reads the account registry.
		await store.set('accountSetupWizard', -1);
	} catch {
		// The registry may be offline. The optional wizard must still be dismissible.
		os.toast(labels.setupSyncFailed);
	}
	dialog.value?.close();
	return true;
}

async function launchTutorial() {
	const { dispose } = await os.popupAsyncWithDialog(import('@/components/MkTutorialDialog.vue').then(x => x.default), {
		initialPage: 1,
	}, {
		closed: () => dispose(),
	});
}
</script>

<style lang="scss" module>
.pageRoot {
	padding: 14px var(--MI-authPadding) 0;
}

.privacy { padding-bottom: var(--MI-authBottom); }

.more {
	position: absolute;
	inset: 10px auto auto 10px;
	width: 44px;
	height: 44px;
	color: var(--MI_THEME-muted, var(--MI_THEME-fg));
	font-size: 18px;
}

.steps {
	display: flex;
	justify-content: center;
	gap: 5px;
	margin-bottom: 17px;

	@media (max-width: 600px) {
		margin-bottom: 7px;
	}

	> span {
		width: 22px;
		height: 4px;
		background: var(--MI_THEME-divider);
		border-radius: 4px;
	}

	.current {
		background: var(--MI_THEME-brand, var(--MI_THEME-accent));
	}
}

.actions {
	padding: 0 var(--MI-authPadding) var(--MI-authBottom);
}

.primary {
	margin-block: 12px 4px;
	min-height: 45px;
}

.links {
	display: flex;
	justify-content: space-evenly;
	gap: 12px;
}

.link {
	display: block;
	min-height: 42px;
	margin: 0 auto;
	font-weight: 500;
}
</style>
