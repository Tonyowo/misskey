<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="root" :class="[$style.root, { [$style.mobile]: mobile }]" :style="bounds" :role="mobile ? 'dialog' : undefined" :aria-modal="mobile || undefined" :aria-label="mobile ? i18n.ts.search : undefined" @keydown="onKeydown" @focusout="onBlur">
	<div :class="$style.bar">
		<form role="search" :class="$style.field" @submit.prevent="submit(term)">
			<i class="ti ti-search" aria-hidden="true"></i>
			<input ref="field" v-model="input" type="search" enterkeyhint="search" autocomplete="off" maxlength="100" :aria-label="i18n.ts.search" :placeholder="i18n.ts._communityLayout.searchHint" @focus="show" @click="show" @input="show">
		</form>
		<button v-if="mobile" type="button" class="_textButton" :class="$style.cancel" @click="emit('cancel')">{{ i18n.ts.cancel }}</button>
	</div>
	<div v-if="open || mobile" class="_panel" :class="$style.panel" @mousedown.prevent>
		<button v-if="term" class="_button" data-suggestion :class="$style.row" @click="submit(term)">
			<i class="ti ti-search" aria-hidden="true"></i><strong class="_nowrap">{{ i18n.ts.search }} {{ term }}</strong>
		</button>
		<template v-if="!term || recent.length">
			<header>
				<strong>{{ labels.recent }}</strong>
				<button v-if="!term && recent.length" class="_textButton" @click="clear(labels.clearSearches)">{{ i18n.ts.clear }}</button>
			</header>
			<div v-if="!recent.length" :class="$style.empty">{{ failed ? i18n.ts.error : i18n.ts.noHistory }}</div>
			<div v-for="word in recent" :key="word" :class="$style.line">
				<button class="_button" data-suggestion :class="$style.row" @click="submit(word)">
					<i class="ti ti-history" aria-hidden="true"></i><span class="_nowrap">{{ word }}</span>
				</button>
				<button class="_button" :class="$style.remove" :aria-label="i18n.ts.remove + ' ' + word" @click="forget(word)"><i class="ti ti-x" aria-hidden="true"></i></button>
			</div>
		</template>
		<component :is="mobile ? 'button' : MkA" v-for="user in users" :key="user.id" data-suggestion :class="$style.row" class="_button" :to="mobile ? undefined : userPage(user)" @click="select(userPage(user))">
			<MkAvatar :user="user" :link="false" :class="$style.avatar"/>
			<span class="_nowrap"><strong class="_nowrap" :class="$style.name"><MkUserName :user="user"/></strong><MkAcct :user="user" class="_nowrap"/></span>
		</component>
		<header v-if="!term && topics.length"><strong>{{ labels.popular }}</strong></header>
		<component :is="mobile ? 'button' : MkA" v-for="tag in topics" :key="tag" class="_button" :to="mobile ? undefined : topicPath(tag)" data-suggestion :class="$style.row" @click="select(topicPath(tag))">
			<i class="ti ti-hash" aria-hidden="true"></i><span class="_nowrap">{{ tag }}</span>
		</component>
		<component :is="mobile ? 'button' : MkA" v-if="!term" class="_button" data-suggestion :class="$style.more" :to="mobile ? undefined : '/search'" @click="select('/search')">{{ i18n.ts.search }} <i class="ti ti-chevron-right" aria-hidden="true"></i></component>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, onBeforeUnmount, ref, shallowRef, useTemplateRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import { userPage } from '@@/js/user.js';
import * as os from '@/os.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { useRouter } from '@/router.js';
import { useCommunityHistory } from '@/composables/use-community-history.js';
import { usersSearchAvailable } from '@/utility/check-permissions.js';
import { normalizeQuery } from '@/utility/community-history.js';
import { viewportBounds } from '@/pages/chat/mobile-layout.js';
import { miLocalStorage } from '@/local-storage.js';
import MkA from '@/components/global/MkA.vue';
import { topicBoards, topicNames, topicPath } from '@/utility/community-topics.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { quickSearchTopics, stageSearch } from '@/utility/search-session.js';

const props = defineProps<{ tags: string[]; mobile?: boolean }>();
const emit = defineEmits<{ cancel: []; navigate: [path: string] }>();
const bounds = ref<ReturnType<typeof viewportBounds>>();
const mobileTags = ref<string[]>([]);
const labels = i18n.ts._communitySearch;
const router = useRouter();
const { items, enabled, failed, refresh, remove, clear } = useCommunityHistory($i?.id, 'searches');
const root = useTemplateRef('root');
const field = useTemplateRef('field');
const input = ref('');
const open = ref(false);
const term = computed(() => normalizeQuery(input.value));
const users = shallowRef<entities.UserLite[]>([]);
const recent = computed(() => enabled.value && !failed.value ? items.value.map(item => item.value)
	.filter(word => word.toLowerCase().includes(term.value.toLowerCase())).slice(0, 5) : []);
const topics = computed(() => (props.mobile ? mobileTags.value : props.tags).filter(tag => tag.toLowerCase().includes(term.value.replace(/^#/u, '').toLowerCase())).slice(0, 3));

onMounted(() => {
	if (!props.mobile) return;
	field.value?.focus({ preventScroll: true });
	show();
	const view = window.visualViewport;
	if (view) {
		const update = () => { bounds.value = viewportBounds(view); };
		update();
		view.addEventListener('resize', update);
		view.addEventListener('scroll', update);
		onBeforeUnmount(() => {
			view.removeEventListener('resize', update);
			view.removeEventListener('scroll', update);
		});
	}
	if (!$i) return;
	const controller = new AbortController();
	onBeforeUnmount(() => controller.abort());
	void quickSearchTopics($i.id, async () => {
		const rows = await misskeyApi('hashtags/discover', {}, undefined, controller.signal);
		return topicBoards(rows, []).hot.map(row => row.tag);
	}, controller.signal).then(tags => {
		if (controller.signal.aborted) return;
		const hidden = miLocalStorage.getItemAsJson(`topicPicks:${$i?.id}`)?.hidden;
		const excluded = new Set(Array.isArray(hidden) ? topicNames(hidden) : []);
		mobileTags.value = tags.filter(tag => !excluded.has(tag));
	}).catch(() => { mobileTags.value = []; });
});

function select(path: string) {
	if (props.mobile) emit('navigate', path);
	else close();
}

function show() {
	if (!open.value) refresh();
	open.value = true;
}

function forget(word: string) {
	field.value?.focus();
	remove(word);
}

function onKeydown(event: KeyboardEvent) {
	if (event.isComposing || event.defaultPrevented) return;
	if (event.key === 'Escape') {
		event.preventDefault();
		dismiss();
		return;
	}
	if (props.mobile || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
	if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
	const rows = Array.from(root.value?.querySelectorAll<HTMLElement>('[data-suggestion]') ?? []);
	if (!open.value || !rows.length || !field.value) return;
	const targets = [field.value, ...rows];
	const index = targets.indexOf(event.target as HTMLElement);
	if (index < 0) return;
	event.preventDefault();
	const step = event.key === 'ArrowDown' ? 1 : -1;
	targets[(index + step + targets.length) % targets.length].focus();
}

function dismiss() {
	if (props.mobile) return emit('cancel');
	field.value?.focus();
	open.value = false;
}

function close() {
	open.value = false;
	input.value = '';
	field.value?.blur();
}

function onBlur(event: FocusEvent) {
	if (!props.mobile && !root.value?.contains(event.relatedTarget as Node | null)) close();
}

function submit(word: string) {
	if (!word) return;
	if (word.length > 100) {
		os.toast(i18n.ts.tooLong);
		return;
	}
	if (props.mobile) emit('navigate', '/search');
	else router.push('/search');
	if (router.current.route.path === '/search') stageSearch(router.current, word);
	close();
}

watch([open, term, usersSearchAvailable], ([visible, value, allowed], _, onCleanup) => {
	users.value = [];
	const query = value.replace(/^@/u, '');
	if (!visible || !allowed || !query || value.startsWith('#') || query.length > 100) return;
	const controller = new AbortController();
	const timer = window.setTimeout(async () => {
		try {
			const rows = await misskeyApi('users/search', { query, origin: 'local', limit: 3 }, undefined, controller.signal);
			if (!controller.signal.aborted) users.value = rows.filter(user => user.host == null);
		} catch {
			// The full search and local history remain usable when suggestions fail.
		}
	}, 300);
	onCleanup(() => {
		window.clearTimeout(timer);
		controller.abort();
	});
});
</script>

<style lang="scss" module>
.root {
	position: relative;
}

.field, .row, .line, .panel header, .more {
	display: flex;
	align-items: center;
	gap: 10px;
}

.field {
	border-radius: 999px;
	padding-inline: 18px;
	min-height: 45px;
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-muted);
	font-size: .95rem;

	&:focus-within {
		box-shadow: inset 0 0 0 2px var(--MI_THEME-accent);
		color: var(--MI_THEME-accent);
	}

	input {
		flex: 1;
		min-width: 0;
		background: transparent;
		border: 0;
		outline: none;
		font: inherit;
		color: var(--MI_THEME-fg);

		&::placeholder { color: var(--MI_THEME-muted); }
	}
}

.panel {
	position: absolute;
	inset: calc(100% + 8px) 0 auto;
	z-index: 5;
	max-height: min(480px, 70dvh);
	overflow-y: auto;
	overscroll-behavior: contain;
	padding: 8px;
	border: 1px solid var(--MI_THEME-divider);
	box-shadow: 0 6px 24px var(--MI_THEME-shadow);

	header {
		justify-content: space-between;
		padding: 10px;
		font-size: .9em;
	}
}

.row, .remove, .more {
	min-height: 42px;
	border-radius: 10px;

	&:hover, &:focus-visible { background: var(--MI_THEME-buttonHoverBg); }
}

.row {
	flex: 1;
	min-width: 0;
	width: 100%;
	padding: 6px 10px;
	box-sizing: border-box;
	text-align: start;

	i { color: var(--MI_THEME-muted); }
}

.name {
	display: block;
}

.avatar {
	flex: none;
	width: 34px;
	height: 34px;
}

.remove {
	width: 42px;
	color: var(--MI_THEME-muted);
}

.empty, .more {
	padding: 8px 10px;
	font-size: .9em;
	color: var(--MI_THEME-muted);
}

.more {
	width: 100%;
	box-sizing: border-box;
	justify-content: center;
	color: var(--MI_THEME-accent);
}

.mobile {
	position: fixed;
	inset: 0 0 auto;
	height: 100dvh;
	box-sizing: border-box;
	z-index: 100;
	display: flex;
	flex-direction: column;
	padding: calc(10px + env(safe-area-inset-top)) 12px max(12px, env(safe-area-inset-bottom));
	background: var(--MI_THEME-bg);
	gap: 12px;

	.bar {
		display: flex;
		gap: 8px;
	}

	.field {
		flex: 1;
		min-width: 0;
		font-size: 16px;
		padding-inline: 14px;
	}

	.cancel {
		flex: none;
		padding-inline: 6px;
		min-height: 44px;
	}

	.panel {
		position: static;
		min-height: 0;
		max-height: none;
		border: 0;
		box-shadow: none;
	}

	.row, .remove { min-height: 46px; }
}
</style>
