<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div v-if="parked && !deleted" ref="spacer" :data-scroll-anchor="$attrs['data-scroll-anchor']" :style="{ height: height + 'px' }" tabindex="0" @focus="focusCard"></div>
<MkNote v-else-if="!deleted" ref="card" :fresh="fresh" :windowed="windowed" v-bind="$attrs" :note="snapshot ?? note"/>
</template>

<script lang="ts" setup>
import { nextTick, onActivated, onDeactivated, provide, ref, shallowRef, useTemplateRef, watch } from 'vue';
import * as Misskey from 'misskey-js';
import { useFeedUpdate } from '@/composables/use-feed-updates.js';
import MkNote from '@/components/MkNote.vue';
import { observeTimelineItem, timelineMediaState } from '@/composables/timeline-window.js';
import { prefer } from '@/preferences.js';
import { getPluginHandlers } from '@/plugin.js';
import { useGlobalEvent } from '@/events.js';

defineOptions({ inheritAttrs: false });
const props = defineProps<{ note: Misskey.entities.Note }>();
const card = useTemplateRef('card');
const fresh = useFeedUpdate(props.note, () => card.value?.rootEl);
const spacer = useTemplateRef('spacer');
// Don't re-run user plugins or interrupt live unlocks. Respect the render-skipping preference.
const windowed = prefer.s.skipNoteRender && typeof IntersectionObserver !== 'undefined' &&
	!props.note.hasReplyVisibleContent && !props.note.renote?.hasReplyVisibleContent && getPluginHandlers('note_view_interruptor').length === 0;
const pinned = ref(false);
const mediaMenus = ref(0);
provide(timelineMediaState, {
	menu: open => { mediaMenus.value += open ? 1 : -1; },
	keep: () => { pinned.value = true; },
});
const active = ref(true);
const deleted = ref(false);
const parked = ref(false);
const snapshot = shallowRef<Misskey.entities.Note>();
let height = 0;

onActivated(() => active.value = true);
onDeactivated(() => active.value = false);

async function focusCard() {
	parked.value = false;
	await nextTick();
	card.value?.rootEl?.focus({ preventScroll: true });
}

// Keep local edits and deletions received while the full card is unmounted.
useGlobalEvent('noteUpdated', updated => {
	const note = snapshot.value;
	if (!parked.value || !note) return;
	for (const target of [note, note.reply, note.renote]) {
		if (target?.id === updated.id) Object.assign(target, updated);
	}
});
useGlobalEvent('noteDeleted', id => {
	const note = snapshot.value;
	if (!parked.value || !note) return;
	if (id === note.id || (Misskey.note.isPureRenote(note) && id === note.renoteId)) {
		deleted.value = true;
	} else if (note.renote?.id === id) {
		note.renote = null;
	}
});

const focusVersion = ref(0);
watch([() => card.value?.rootEl, spacer, active, () => card.value?.keepMenuState || mediaMenus.value > 0, focusVersion, pinned], ([root, stub, enabled, menuActive], _, cleanup) => {
	const element = root ?? stub;
	if (!windowed || pinned.value || menuActive || !enabled || !element) return;
	const stop = observeTimelineItem(element, entry => {
		if (!element.isConnected || !entry.boundingClientRect.width) return;
		if (stub && entry.isIntersecting) {
			parked.value = false;
		} else if (root && !entry.isIntersecting && entry.boundingClientRect.height > 0 && card.value) {
			if (root.contains(window.document.activeElement) || root.querySelector('video, audio, iframe')) return;
			height = entry.boundingClientRect.height;
			snapshot.value = card.value.timelineSnapshot();
			parked.value = true;
		}
	});

	// Expanded threads, revealed spoilers and other interactive state live inside MkNote.
	function keepState(event: Event) {
		if (event.target instanceof Element && !event.target.closest('[data-timeline-menu]') && event.target.closest('button, [role="button"], input, textarea')) {
			pinned.value = true;
		}
	}

	// A focused card can leave the viewport before the menu returns focus.
	// Re-observe on blur, as IntersectionObserver won't fire twice outside.
	function onBlur() {
		focusVersion.value++;
	}

	root?.addEventListener('focusout', onBlur);
	root?.addEventListener('click', keepState, true);
	cleanup(() => {
		root?.removeEventListener('focusout', onBlur);
		root?.removeEventListener('click', keepState, true);
		stop();
	});
}, { flush: 'post' });
</script>
