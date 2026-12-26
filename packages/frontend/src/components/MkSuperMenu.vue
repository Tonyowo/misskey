<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="rrevdjwu" :class="{ grid, settings: settingsList, mobile: settingsList === 'mobile' }">
	<MkInput
		v-if="searchIndex && (searchIndex.length > 0 || def.some(group => group.items.some(item => 'to' in item)))"
		ref="searchField"
		v-model="searchQuery"
		class="searchField"
		:placeholder="settingsList ? i18n.ts._communityPanel.hint : i18n.ts.search"
		:ariaLabel="settingsList ? i18n.ts._communityPanel.hint : i18n.ts.search"
		type="search"
		@keydown="searchOnKeyDown"
	>
		<template #prefix><i class="ti ti-search" aria-hidden="true"></i></template>
		<template #suffix>
			<button v-if="searchQuery" type="button" class="_button clear" :aria-label="i18n.ts.clear" @click="clearSearch">
				<i class="ti ti-x" aria-hidden="true"></i>
			</button>
		</template>
	</MkInput>

	<template v-if="!query">
		<div v-for="(group, index) in def" :key="group.title ?? index" class="group">
			<button v-if="group.collapsible && group.title" type="button" class="_button title disclosure" :aria-expanded="isOpen(group)" @click="toggleGroup(group)">
				{{ group.title }}
				<i class="ti ti-chevron-down" aria-hidden="true"></i>
			</button>
			<div v-else-if="group.title" class="title">{{ group.title }}</div>

			<div v-show="isOpen(group)" class="items">
				<template v-for="item in group.items" :key="'to' in item ? item.to : item.text">
					<a v-if="item.type === 'a'" :href="item.href" :target="item.target" class="_button item" :class="{ danger: item.danger, active: item.active }">
						<span v-if="item.icon" class="icon"><i :class="item.icon" class="ti-fw"></i></span>
						<span class="text">{{ item.text }}</span>
					</a>
					<button v-else-if="item.type === 'button'" class="_button item" :class="{ danger: item.danger, active: item.active }" :disabled="item.active" @click="ev => item.action(ev)">
						<span v-if="item.icon" class="icon"><i :class="item.icon" class="ti-fw"></i></span>
						<span class="text">{{ item.text }}</span>
					</button>
					<MkA v-else :to="item.to" :aria-current="item.active ? 'page' : undefined" class="_button item" :class="{ danger: item.danger, active: item.active }">
						<span v-if="item.icon" class="icon"><i :class="item.icon" class="ti-fw"></i></span>
						<span class="text">{{ item.text }}</span>
						<span v-if="item.badge" class="badge">{{ item.badge }}</span>
					</MkA>
				</template>
			</div>
		</div>
	</template>
	<template v-else>
		<MkResult v-if="!searchResult.length" type="empty" :text="i18n.ts._communityPanel.none"/>
		<div v-for="item, index in searchResult" :key="resultPath(item)">
			<MkA
				:to="resultPath(item)"
				class="_button searchResultItem"
				:class="{ selected: searchSelectedIndex !== null && searchSelectedIndex === index }"
			>
				<span v-if="item.icon" class="icon"><i :class="item.icon" class="ti-fw"></i></span>
				<span class="text">
					<template v-if="item.isRoot">
						{{ item.label }}
					</template>
					<template v-else>
						<span style="color: var(--MI_THEME-muted, var(--MI_THEME-fg)); font-size: 90%; word-break: break-word;">{{ item.parentLabels.join(' > ') }}</span>
						<br>
						<span style="word-break: break-word;">{{ item.label }}</span>
					</template>
				</span>
			</MkA>
		</div>
	</template>
</div>
</template>

<script lang="ts">
import type { Awaitable } from '@/types/misc.js';

export type SuperMenuDef = {
	title?: string;
	collapsible?: boolean;
	items: ({
		type: 'a';
		href: string;
		target?: string;
		icon?: string;
		text: string;
		danger?: boolean;
		active?: boolean;
	} | {
		type: 'button';
		icon?: string;
		text: string;
		danger?: boolean;
		active?: boolean;
		action: (ev: PointerEvent) => Awaitable<void>;
	} | {
		type?: 'link';
		to: string;
		badge?: string;
		icon?: string;
		text: string;
		danger?: boolean;
		active?: boolean;
	})[];
};
</script>

<script lang="ts" setup>
import { useTemplateRef, ref, watch, nextTick, computed } from 'vue';
import { getScrollContainer } from '@@/js/scroll.js';
import type { SearchIndexItem } from '@/utility/inapp-search.js';
import MkInput from '@/components/MkInput.vue';
import { i18n } from '@/i18n.js';
import { useRouter } from '@/router.js';
import { initIntlString, compareStringIncludes } from '@/utility/intl-string.js';

const props = defineProps<{
	def: SuperMenuDef[];
	grid?: boolean;
	settingsList?: 'desktop' | 'mobile';
	searchIndex?: SearchIndexItem[];
}>();

type SearchResultItem = {
	id?: string;
	path: string;
	label: string;
	icon?: string;
	isRoot: boolean;
	parentLabels: string[];
};

initIntlString();

const maxSearchResult = 20;

const router = useRouter();
const rootEl = useTemplateRef('rootEl');

const searchQuery = ref('');
const query = computed(() => searchQuery.value.trim());
const searchField = useTemplateRef('searchField');
const expanded = ref(new Set<string>());
const activeGroup = computed(() => props.def.find(group => group.collapsible && group.items.some(item => item.active)));
watch(() => activeGroup.value?.items.find(item => item.active)?.text, () => {
	const title = activeGroup.value?.title;
	if (title) expanded.value.add(title);
}, { immediate: true });

function isOpen(group: SuperMenuDef) {
	return !group.collapsible || !group.title || expanded.value.has(group.title);
}

function toggleGroup(group: SuperMenuDef) {
	if (!group.title) return;
	if (expanded.value.has(group.title)) expanded.value.delete(group.title);
	else expanded.value.add(group.title);
}

function clearSearch() {
	searchQuery.value = '';
	searchField.value?.focus();
}

const searchSelectedIndex = ref<null | number>(null);
const searchResult = computed(() => query.value ? execSearch(query.value) : []);
const searchIndexItemByIdComputed = computed(() => props.searchIndex && new Map<string, SearchIndexItem>(props.searchIndex.map(i => [i.id, i])));

watch(searchResult, () => {
	searchSelectedIndex.value = null;
});

function resultPath(item: SearchResultItem): string {
	return item.id ? item.path + '#' + item.id : item.path;
}

function execSearch(value: string) {
	const newResult: SearchResultItem[] = [];

	// Some control panel pages do not contain searchable fields.
	const menuPaths = new Set<string>();
	for (const group of props.def) {
		for (const item of group.items) {
			if (newResult.length >= maxSearchResult) break;
			if (!('to' in item) || menuPaths.has(item.to) || !compareStringIncludes(item.text, value)) continue;
			menuPaths.add(item.to);
			newResult.push({ path: item.to, label: item.text, icon: item.icon, parentLabels: [], isRoot: true });
		}
	}

	const searchIndexItemById = searchIndexItemByIdComputed.value;
	if (searchIndexItemById != null) {
		const addSearchResult = (item: SearchIndexItem) => {
			let path: string | undefined = item.path;
			let icon: string | undefined = item.icon;
			const parentLabels: string[] = [];

			for (let current = searchIndexItemById.get(item.parentId ?? '');
				current != null;
				current = searchIndexItemById.get(current.parentId ?? '')) {
				path ??= current.path;
				icon ??= current.icon;
				parentLabels.push(current.label);
			}

			if (!path || (item.parentId == null && menuPaths.has(path))) return;
			newResult.push({
				id: item.id,
				path,
				label: item.label,
				parentLabels: parentLabels.toReversed(),
				icon,
				isRoot: item.parentId == null,
			});
		};

		// label, keywords, texts の順に優先して表示

		const items = Array.from(searchIndexItemById.values());
		const matchedIds = new Set<string>();

		for (const item of items) {
			if (newResult.length >= maxSearchResult) break;
			if (matchedIds.has(item.id)) continue;
			if (compareStringIncludes(item.label, value)) {
				addSearchResult(item);
				matchedIds.add(item.id);
			}
		}

		for (const item of items) {
			if (newResult.length >= maxSearchResult) break;
			if (matchedIds.has(item.id)) continue;
			if (item.keywords.some((x) => compareStringIncludes(x, value))) {
				addSearchResult(item);
				matchedIds.add(item.id);
			}
		}

		for (const item of items) {
			if (newResult.length >= maxSearchResult) break;
			if (matchedIds.has(item.id)) continue;
			if (item.texts.some((x) => compareStringIncludes(x, value))) {
				addSearchResult(item);
				matchedIds.add(item.id);
			}
		}
	}

	return newResult;
}

function searchOnKeyDown(ev: KeyboardEvent) {
	if (ev.isComposing || ev.keyCode === 229) return;
	if (ev.key === 'Escape' && searchQuery.value) {
		ev.preventDefault();
		ev.stopPropagation();
		clearSearch();
		return;
	}
	if (!searchResult.value.length) return;

	if (ev.key === 'Enter') {
		ev.preventDefault();
		router.pushByPath(resultPath(searchResult.value[searchSelectedIndex.value ?? 0]));
	} else if (ev.key === 'ArrowDown') {
		ev.preventDefault();
		const current = searchSelectedIndex.value ?? -1;
		searchSelectedIndex.value = current + 1 >= searchResult.value.length ? 0 : current + 1;
	} else if (ev.key === 'ArrowUp') {
		ev.preventDefault();
		const current = searchSelectedIndex.value ?? 0;
		searchSelectedIndex.value = current - 1 < 0 ? searchResult.value.length - 1 : current - 1;
	}

	if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
		nextTick(() => {
			if (!rootEl.value) return;
			const selectedEl = rootEl.value.querySelector<HTMLElement>('.searchResultItem.selected');
			if (selectedEl != null) {
				const scrollContainer = getScrollContainer(selectedEl);
				if (!scrollContainer) return;
				const bounds = scrollContainer.getBoundingClientRect();
				const rect = selectedEl.getBoundingClientRect();
				const top = Math.max(bounds.top, rootEl.value.querySelector('.searchField')?.getBoundingClientRect().bottom ?? 0);
				if (rect.top < top) scrollContainer.scrollTop += rect.top - top;
				else if (rect.bottom > bounds.bottom) scrollContainer.scrollTop += rect.bottom - bounds.bottom;
			}
		});
	}
}
</script>

<style lang="scss" scoped>
.rrevdjwu {
	.searchField {
		margin-bottom: 16px;
		:deep(input::-webkit-search-cancel-button) { appearance: none; }
	}

	.clear {
		pointer-events: auto;
		width: 36px;
		height: 36px;
		display: grid;
		place-items: center;
		border-radius: 50%;
		color: var(--MI_THEME-muted, var(--MI_THEME-fg));
		&:hover { color: var(--MI_THEME-accent); }
	}

	.badge {
		margin-inline-start: auto;
		padding: 3px 7px;
		border-radius: 1em;
		font-size: .8em;
		color: var(--MI_THEME-infoWarnFg);
		background: var(--MI_THEME-infoWarnBg);
		overflow-wrap: anywhere;
	}

	> .group {
		& + .group {
			margin-top: 16px;
			padding-top: 16px;
			border-top: solid 0.5px var(--MI_THEME-divider);
		}

		> .title {
			color: var(--MI_THEME-muted, var(--MI_THEME-fg));
			margin: 0 0 8px 0;
			font-size: 1em;
		}

		> .items {
			> .item {
				display: flex;
				align-items: center;
				width: 100%;
				box-sizing: border-box;
				min-height: 44px;
				padding: 9px 16px 9px 8px;
				border-radius: 9px;
				font-size: 1em;

				&:hover {
					text-decoration: none;
					background: var(--MI_THEME-panelHighlight);
				}

				&:focus-visible {
					outline-offset: -2px;
				}

				&.active {
					color: var(--MI_THEME-accent);
					background: var(--MI_THEME-accentedBg);
				}

				&.danger {
					color: var(--MI_THEME-error);
				}

				> .icon {
					width: 32px;
					margin-right: 2px;
					flex-shrink: 0;
					text-align: center;
					opacity: 0.8;
				}

				> .text {
					white-space: normal;
					padding-right: 12px;
					flex-shrink: 1;
				}

			}
		}
	}

	&.grid {
		> .group {
			margin-left: 0;
			margin-right: 0;

			& + .group {
				padding-top: 0;
				border-top: none;
			}

			> .title {
				font-size: 1.07em;
				font-weight: 600;
				color: var(--MI_THEME-muted, var(--MI_THEME-fg));
				margin: 0 0 8px 16px;
			}

			> .items {
				display: grid;
				grid-template-columns: repeat(auto-fit, minmax(70px, 1fr));
				gap: 16px 8px;
				padding: 0 4px;

				> .item {
					flex-direction: column;
					text-align: center;
					padding: 0;

					&:hover {
						text-decoration: none;
						background: none;
						color: var(--MI_THEME-accent);

						> .icon {
							background: var(--MI_THEME-accentedBg);
						}
					}

					> .icon {
						display: grid;
						place-content: center;
						margin-right: 0;
						margin-bottom: 6px;
						font-size: 1.5em;
						width: 48px;
						height: 48px;
						aspect-ratio: 1;
						background: var(--MI_THEME-panel);
						border-radius: 100%;
					}

					> .text {
						padding-right: 0;
						width: 100%;
						font-size: .93em;
					}
				}
			}
		}
	}

	.searchResultItem {
		display: flex;
		align-items: center;
		width: 100%;
		box-sizing: border-box;
		min-height: 44px;
				padding: 9px 16px 9px 8px;
		border-radius: 9px;
		font-size: 1em;

		&:hover {
			text-decoration: none;
			background: var(--MI_THEME-panelHighlight);
		}

		&.selected {
			background: var(--MI_THEME-accentedBg);
			outline: 2px solid var(--MI_THEME-focus);
		}

		&:focus-visible,
		&.selected {
			outline-offset: -2px;
		}

		&.active {
			color: var(--MI_THEME-accent);
			background: var(--MI_THEME-accentedBg);
		}

		&.danger {
			color: var(--MI_THEME-error);
		}

		> .icon {
			width: 32px;
			margin-right: 2px;
			flex-shrink: 0;
			text-align: center;
			opacity: 0.8;
		}

		> .text {
			white-space: normal;
			padding-right: 12px;
			flex-shrink: 1;
		}
	}
}
.rrevdjwu.settings {
	--MI-formHeight: 40px;
	--MI-controlRadius: 99px;
	--MI-formBorder: transparent;
	--MI-formFieldBg: var(--MI_THEME-bg);
	color: var(--home-ink, var(--MI_THEME-fg));

	> .group {
		& + .group { margin-top: 18px; padding-top: 0; border: 0; }
		> .title { font-size: .93rem; line-height: 20px; margin-bottom: 10px; }
		> .items {
			background: var(--MI_THEME-panel);
			border-radius: 11px;
			overflow: clip;

			> .item {
				border-radius: 0;
				padding-inline: 8px 16px;
				> .icon { font-size: 18px; }
				> .text { overflow-wrap: anywhere; }

				&::after {
					content: '';
					margin-left: auto;
					width: 6px;
					height: 6px;
					border: solid currentColor;
					border-width: 1.5px 1.5px 0 0;
					transform: rotate(45deg);
					flex: none;
					opacity: .8;
				}
			}
		}
	}

	&:not(.mobile) .searchField {
		position: sticky;
		top: 0;
		z-index: 1;
		background: var(--MI_THEME-panel);
		box-shadow: 0 -16px var(--MI_THEME-panel), 0 6px var(--MI_THEME-panel);
	}

	&:not(.mobile) > .group {
		& + .group { margin-top: 14px; }
		> .title { margin-bottom: 6px; }
		> .items > .item {
			min-height: 40px;
			padding-block: 6px;
			&::after { display: none; }
		}
	}

	&.mobile {
		--MI-formHeight: 42px;
		--MI-formFieldBg: var(--MI_THEME-panel);
		> .group {
			> .title { margin-left: 8px; font-size: 1rem; }
			> .items > .item {
				min-height: 48px;
				padding-inline: 14px 22px;
				& + .item { border-top: 1px solid var(--MI_THEME-divider); }
			}
		}
	}
}
</style>
