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
		<button v-for="choice in choices" :key="choice" type="button" class="_button" :class="[$style.item, { [$style.active]: currentVisibility === choice }]" :aria-pressed="currentVisibility === choice" @click="choose(choice)">
			<i class="ti" :class="[$style.icon, audienceIcon[choice]]" aria-hidden="true"></i>
			<span :class="$style.body">
				<span :class="$style.itemTitle">{{ audienceLabel(choice) }}</span>
				<span :class="$style.itemDescription">{{ descriptions[choice] }}</span>
			</span>
			<i v-if="currentVisibility === choice" class="ti ti-check" aria-hidden="true"></i>
		</button>
	</div>
</MkModal>
</template>

<script lang="ts" setup>
import { computed, useTemplateRef } from 'vue';
import MkModal from '@/components/MkModal.vue';
import type { PostAudience } from '@/utility/post-audience.js';
import { restrictAudience } from '@/utility/post-audience.js';
import { audienceIcon, audienceLabel } from '@/utility/audience-label.js';
import { prefer } from '@/preferences.js';
import { i18n } from '@/i18n.js';

const compact = window.matchMedia('(max-width: 600px)').matches;
const modal = useTemplateRef('modal');
const props = defineProps<{
	currentVisibility: PostAudience;
	anchorElement?: HTMLElement | null;
	reply: boolean;
	audienceLimit: Exclude<PostAudience, 'friends' | 'self'>;
}>();
const emit = defineEmits<{
	(ev: 'changeVisibility', v: PostAudience): void;
	(ev: 'closed'): void;
}>();

const descriptions = {
	public: i18n.ts._visibility.publicDescription,
	home: i18n.ts._visibility.homeDescription,
	followers: i18n.ts._visibility.followersDescription,
	friends: i18n.ts._community.friendsHint,
	self: i18n.ts._community.selfHint,
};
const choices = computed(() => {
	const items: (keyof typeof descriptions)[] = [];
	if (props.audienceLimit === 'public' || props.audienceLimit === 'home') items.push(props.audienceLimit);
	if (restrictAudience('followers', props.audienceLimit) === 'followers') items.push('followers');
	if (!props.reply && props.audienceLimit !== 'specified') items.push('friends', 'self');
	return items;
});

function choose(choice: PostAudience) {
	emit('changeVisibility', choice);
	modal.value?.close();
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
	padding: 11px 14px;
	min-height: 68px;
	font-size: 14px;
	& + .item { border-top: 1px solid var(--MI_THEME-divider); }
	&:enabled:hover { background: var(--MI_THEME-panelHighlight); }
	&.active {
		background: var(--MI_THEME-accentedBg);
		border-radius: 14px;
		.icon, .itemTitle, > i { color: var(--MI_THEME-accent); }
	}
	&.active, &.active + .item { border-top-color: transparent; }
}
.icon { font-size: 21px; }
.body { flex: 1; overflow-wrap: anywhere; }
.itemTitle { display: block; font-weight: 600; margin-bottom: 3px; }
.itemDescription { color: var(--MI_THEME-muted, var(--MI_THEME-fg)); font-size: 13px; }
</style>
