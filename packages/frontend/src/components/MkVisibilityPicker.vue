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
		<button key="public" :disabled="isSilenced || restrictAudience('public', audienceLimit) !== 'public'" class="_button" :class="[$style.item, { [$style.active]: v === 'public' }]" :aria-pressed="v === 'public'" data-index="1" @click="choose('public')">
			<div :class="$style.icon"><i class="ti ti-world"></i></div>
			<div :class="$style.body">
				<span :class="$style.itemTitle">{{ i18n.ts._visibility.public }}</span>
				<span :class="$style.itemDescription">{{ i18n.ts._visibility.publicDescription }}</span>
			</div>
		</button>
		<button key="home" :disabled="restrictAudience('home', audienceLimit) !== 'home'" class="_button" :class="[$style.item, { [$style.active]: v === 'home' }]" :aria-pressed="v === 'home'" data-index="2" @click="choose('home')">
			<div :class="$style.icon"><i class="ti ti-home"></i></div>
			<div :class="$style.body">
				<span :class="$style.itemTitle">{{ i18n.ts._community.publicHomeVisibility }}</span>
				<span :class="$style.itemDescription">{{ i18n.ts._communityLayout.homeHint }}</span>
			</div>
		</button>
		<button key="followers" :disabled="restrictAudience('followers', audienceLimit) !== 'followers'" class="_button" :class="[$style.item, { [$style.active]: v === 'followers' }]" :aria-pressed="v === 'followers'" data-index="3" @click="choose('followers')">
			<div :class="$style.icon"><i class="ti ti-users"></i></div>
			<div :class="$style.body">
				<span :class="$style.itemTitle">{{ i18n.ts._visibility.followers }}</span>
				<span :class="$style.itemDescription">{{ i18n.ts._visibility.followersDescription }}</span>
			</div>
		</button>
		<button key="specified" class="_button" :class="[$style.item, { [$style.active]: v === 'specified' }]" :aria-pressed="v === 'specified'" data-index="4" @click="choose('specified')">
			<div :class="$style.icon"><i class="ti ti-mail"></i></div>
			<div :class="$style.body">
				<span :class="$style.itemTitle">{{ i18n.ts._visibility.specified }}</span>
				<span :class="$style.itemDescription">{{ i18n.ts._visibility.specifiedDescription }}</span>
			</div>
		</button>
	</div>
</MkModal>
</template>

<script lang="ts" setup>
import { nextTick, useTemplateRef, ref } from 'vue';
import * as Misskey from 'misskey-js';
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

const v = ref(props.currentVisibility);

function choose(visibility: typeof Misskey.noteVisibilities[number]): void {
	v.value = visibility;
	emit('changeVisibility', visibility);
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
	padding: 12px 6px;
	min-height: 76px;
	font-size: 14px;
	& + .item { border-top: 1px solid var(--MI_THEME-divider); }
	&:enabled:hover { background: var(--MI_THEME-panelHighlight); }
	&.active::after { content: '✓'; color: var(--MI_THEME-accent); font-weight: bold; }
}
.icon { font-size: 18px; }
.body { flex: 1; overflow-wrap: anywhere; }
.itemTitle { display: block; font-weight: 600; margin-bottom: 5px; }
.itemDescription { color: var(--MI_THEME-muted, var(--MI_THEME-fg)); font-size: 13px; }
</style>
