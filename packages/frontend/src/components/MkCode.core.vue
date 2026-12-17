<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- eslint-disable vue/no-v-html -->
<template>
<div
	:class="[$style.codeBlockRoot, {
		[$style.codeEditor]: codeEditor,
		[$style.outerStyle]: !codeEditor && withOuterStyle,
		[$style.dark]: darkMode,
		[$style.light]: !darkMode,
	}]"
>
	<div v-if="html != null" style="display: contents;" v-html="html"></div>
	<pre v-else class="shiki" :class="$style.plain"><code>{{ code }}</code></pre>
</div>
</template>

<script lang="ts" setup>
import { computed, shallowRef, watch } from 'vue';
import type { BundledLanguage } from 'shiki/langs';
import { store } from '@/store.js';

const props = withDefaults(defineProps<{
	code: string;
	lang?: string;
	codeEditor?: boolean;
	withOuterStyle?: boolean;
}>(), {
	codeEditor: false,
	withOuterStyle: true,
});

const darkMode = store.r.darkMode;
const renderer = shallowRef<((code: string) => string) | null>(null);
const html = computed(() => renderer.value?.(props.code) ?? null);

// The language and theme catalogues may be hosted outside the instance.
// Keep the editor usable while they load or when they are unreachable.
watch(() => props.lang, async (lang, _, onCleanup) => {
	let stale = false;
	onCleanup(() => { stale = true; });
	renderer.value = null;
	try {
		const { getHighlighter, getTheme, bundledLanguagesInfo } = await import('@/utility/code-highlighter.js');
		const highlighter = await getHighlighter();
		const [light, dark] = await Promise.all([getTheme('light', true), getTheme('dark', true)]);
		const language = (lang || 'js') as BundledLanguage | 'aiscript';
		if (!highlighter.getLoadedLanguages().includes(language)) {
			const bundle = bundledLanguagesInfo.find(item => item.id === language || item.aliases?.includes(language));
			if (!bundle) return;
			await highlighter.loadLanguage(bundle.import);
		}
		if (stale) return;
		renderer.value = code => highlighter.codeToHtml(code, {
			lang: language,
			themes: { fallback: 'dark-plus', light, dark },
			defaultColor: false,
			cssVariablePrefix: '--shiki-',
		});
	} catch {
		// Plain text is already visible, including the current unsaved draft.
	}
}, { immediate: true });
</script>

<style module lang="scss">
.codeBlockRoot .plain:global(.shiki) {
	color: var(--MI_THEME-fg);
	background-color: var(--MI_THEME-bg);
}

.codeBlockRoot :global(.shiki) {
	overflow: auto;
	font-family: Consolas, Monaco, Andale Mono, Ubuntu Mono, monospace;

	color: var(--shiki-fallback);

	& span {
		color: var(--shiki-fallback);
	}

	& pre,
	& code {
		font-family: Consolas, Monaco, Andale Mono, Ubuntu Mono, monospace;
	}
}

.outerStyle.codeBlockRoot :global(.shiki) {
	padding: 1em;
	margin: 0;
	border-radius: 8px;
	border: 1px solid var(--MI_THEME-divider);
	background-color: var(--shiki-fallback-bg);
}

.light.codeBlockRoot :global(.shiki) {
	color: var(--shiki-light);

	& span {
		color: var(--shiki-light);
	}
}

.light.outerStyle.codeBlockRoot :global(.shiki),
.light.codeEditor.codeBlockRoot :global(.shiki) {
	background-color: var(--shiki-light-bg);
}

.dark.codeBlockRoot :global(.shiki) {
	color: var(--shiki-dark);

	& span {
		color: var(--shiki-dark);
	}
}

.dark.outerStyle.codeBlockRoot :global(.shiki),
.dark.codeEditor.codeBlockRoot :global(.shiki) {
	background-color: var(--shiki-dark-bg);
}

.codeBlockRoot.codeEditor {
	min-width: 100%;
	height: 100%;

	& :global(.shiki) {
		padding: 12px;
		margin: 0;
		border-radius: 6px;
		border: none;
		min-height: 130px;
		pointer-events: none;
		min-width: calc(100% - 24px);
		height: 100%;
		display: inline-block;
		line-height: 1.5em;
		font-size: 1em;
		overflow: visible;
		text-rendering: inherit;
    text-transform: inherit;
    white-space: pre;

		& span {
			display: inline-block;
			min-height: 1em;
		}
	}
}
</style>
