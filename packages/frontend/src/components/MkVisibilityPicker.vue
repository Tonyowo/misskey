<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModal ref="modal" v-slot="{ type }" :preferType="compact && prefer.s.menuStyle === 'auto' ? 'drawer' : 'auto'" :zPriority="'high'" :anchorElement="anchorElement" @click="modal?.close()" @closed="emit('closed')" @esc="modal?.close()">
	<div class="_popup" :class="{ [$style.root]: true, [$style.asDrawer]: type === 'drawer' }">
		<div :class="$style.label">
			<strong>{{ i18n.ts._community.audience }}</strong>
			<button class="_button" :aria-label="i18n.ts.close" @click="modal?.close()"><i class="ti ti-x" aria-hidden="true"></i></button>
		</div>
		<button v-if="canShowPublic" class="_button" :class="[$style.item, { [$style.active]: isPublic }]" :aria-pressed="isPublic" @click="v = skipSquare ? 'home' : 'public'">
			<div :class="$style.icon"><i class="ti ti-world"></i></div>
			<div :class="$style.body">
				<span :class="$style.itemTitle">{{ i18n.ts._visibility.public }}</span>
				<span :class="$style.itemDescription">{{ i18n.ts._visibility.publicDescription }}</span>
			</div>
		</button>
		<label v-if="canShowPublic && isPublic" :class="$style.distribution">
			<input v-model="skipSquare" type="checkbox" :disabled="publicRestricted"/>
			{{ i18n.ts._community.publicHomeVisibility }}
		</label>
		<button v-if="restrictAudience('followers', audienceLimit) === 'followers'" class="_button" :class="[$style.item, { [$style.active]: v === 'followers' }]" :aria-pressed="v === 'followers'" @click="v = 'followers'">
			<div :class="$style.icon"><i class="ti ti-users"></i></div>
			<div :class="$style.body">
				<span :class="$style.itemTitle">{{ i18n.ts._visibility.followers }}</span>
				<span :class="$style.itemDescription">{{ i18n.ts._visibility.followersDescription }}</span>
			</div>
		</button>
		<button key="specified" class="_button" :class="[$style.item, { [$style.active]: v === 'specified' }]" :aria-pressed="v === 'specified'" @click="v = 'specified'">
			<div :class="$style.icon"><i class="ti ti-mail"></i></div>
			<div :class="$style.body">
				<span :class="$style.itemTitle">{{ i18n.ts._visibility.specified }}</span>
				<span :class="$style.itemDescription">{{ i18n.ts._visibility.specifiedDescription }}</span>
			</div>
		</button>
		<MkButton full primary rounded @click="choose">{{ i18n.ts.done }}</MkButton>
	</div>
</MkModal>
</template>

<script lang="ts" setup>
import { computed, nextTick, useTemplateRef, ref } from 'vue';
import * as Misskey from 'misskey-js';
import MkButton from '@/components/MkButton.vue';
import MkModal from '@/components/MkModal.vue';
import { restrictAudience } from '@/utility/post-audience.js';
import { prefer } from '@/preferences.js';
import { i18n } from '@/i18n.js';

const compact = window.matchMedia('(max-width: 600px)').matches;
const modal = useTemplateRef('modal');

const props = withDefaults(defineProps<{
	currentVisibility: typeof Misskey.noteVisibilities[number];
	isSilenced: boolean;
	anchorElement?: HTMLElement | null;
	audienceLimit?: typeof Misskey.noteVisibilities[number];
}>(), {
});

const emit = defineEmits<{
	(ev: 'changeVisibility', v: typeof Misskey.noteVisibilities[number]): void;
	(ev: 'closed'): void;
}>();

const publicRestricted = computed(() => props.isSilenced || restrictAudience('public', props.audienceLimit) !== 'public');
const canShowPublic = computed(() => restrictAudience('home', props.audienceLimit) === 'home');
const v = ref(restrictAudience(props.currentVisibility, props.audienceLimit, props.isSilenced ? 'home' : 'public'));
const isPublic = computed(() => v.value === 'public' || v.value === 'home');
const skipSquare = ref(publicRestricted.value || v.value === 'home');

function choose(): void {
	const choice = isPublic.value ? (skipSquare.value ? 'home' : 'public') : v.value;
	emit('changeVisibility', restrictAudience(choice, props.audienceLimit, props.isSilenced ? 'home' : 'public'));
	nextTick(() => {
		if (modal.value) modal.value.close();
	});
}
</script>

<style lang="scss" module>
.root {
	box-sizing: border-box;
	width: min(340px, 100vw - 16px);
	max-height: 90dvh;
	overflow: auto;
	padding: 0 18px 12px;
	&.asDrawer {
		width: 100%;
		border-radius: 24px 24px 0 0;
		padding-bottom: max(env(safe-area-inset-bottom, 0px), 12px);
	}
}
.label {
	display: grid;
	align-items: center;
	grid-template-columns: 44px 1fr 44px;
	text-align: center;
	font-size: 16px;
	min-height: 56px;
	strong { grid-column: 2; }
	button { height: 44px; font-size: 18px; }
}
.item {
	display: flex;
	align-items: center;
	gap: 12px;
	text-align: start;
	width: 100%;
	padding: 8px 6px;
	min-height: 58px;
	font-size: 14px;
	& + .item { border-top: 1px solid var(--MI_THEME-divider); }
	&:enabled:hover { background: var(--MI_THEME-panelHighlight); }
	&.active::after { content: '✓'; color: var(--MI_THEME-accent); font-weight: bold; }
}
.distribution {
	display: flex;
	align-items: center;
	gap: 8px;
	min-height: 44px;
	margin: 0 0 6px 28px;
	padding-inline: 10px;
	background: var(--MI_THEME-bg);
	border-radius: 10px;
	font-size: 13px;
	input { accent-color: var(--MI_THEME-accent); width: 16px; height: 16px; }
}
.icon { font-size: 18px; }
.body { flex: 1; overflow-wrap: anywhere; }
.itemTitle { display: block; font-weight: 600; margin-bottom: 3px; }
.itemDescription { color: var(--MI_THEME-muted, var(--MI_THEME-fg)); font-size: 13px; }
</style>
