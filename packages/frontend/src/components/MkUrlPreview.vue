<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<template v-if="player.url && playerEnabled">
	<div
		:data-preview-url="url"
		:class="$style.player"
		:style="player.width ? `padding: ${(player.height || 0) / player.width * 100}% 0 0` : `padding: ${(player.height || 0)}px 0 0`"
	>
		<iframe
			v-if="player.url.startsWith('http://') || player.url.startsWith('https://')"
			sandbox="allow-popups allow-popups-to-escape-sandbox allow-scripts allow-storage-access-by-user-activation allow-same-origin"
			referrerpolicy="strict-origin-when-cross-origin"
			scrolling="no"
			:allow="player.allow == null ? 'autoplay;encrypted-media;fullscreen' : player.allow.filter(x => ['autoplay', 'clipboard-write', 'fullscreen', 'encrypted-media', 'picture-in-picture', 'web-share'].includes(x)).join(';')"
			:class="$style.playerIframe"
			:src="transformPlayerUrl(player.url)"
			:style="{ border: 0 }"
		></iframe>
		<span v-else>invalid url</span>
	</div>
	<div :class="$style.action">
		<MkButton :small="true" inline @click="playerEnabled = false">
			<i class="ti ti-x"></i> {{ i18n.ts.disablePlayer }}
		</MkButton>
	</div>
</template>
<template v-else-if="tweetId && tweetExpanded">
	<div ref="twitter" :data-preview-url="url" :class="$style.tweet">
		<iframe
			ref="tweet"
			allow="fullscreen;web-share"
			sandbox="allow-popups allow-popups-to-escape-sandbox allow-scripts allow-same-origin"
			referrerpolicy="strict-origin-when-cross-origin"
			scrolling="no"
			:style="{ height: `${tweetHeight}px` }"
			:src="`https://platform.twitter.com/embed/index.html?embedId=${embedId}&amp;hideCard=false&amp;hideThread=false&amp;lang=en&amp;theme=${store.s.darkMode ? 'dark' : 'light'}&amp;id=${tweetId}`"
		></iframe>
	</div>
	<div :class="$style.action">
		<MkButton :small="true" inline @click="setTweetExpanded(false)">
			<i class="ti ti-x"></i> {{ i18n.ts.close }}
		</MkButton>
	</div>
</template>
<div v-else-if="!disabled" :data-preview-url="url">
	<component :is="self ? 'MkA' : 'a'" :class="[$style.link, { [$style.compact]: compact && !newsCover, [$style.lead]: newsCover }]" :style="newsCover ? { '--news-ratio': newsRatio } : undefined" :[attr]="maybeRelativeUrl" rel="nofollow noopener" :target="target" :title="url">
		<div :class="$style.thumbnail" aria-hidden="true">
			<img v-if="cover" :key="cover" :src="cover" :class="$style.cover" alt="" loading="lazy" @error="rejectCover" @load="checkCover"/>
			<template v-else-if="siteImage">
				<img :key="siteImage" :src="siteImage" :class="$style.siteImage" :data-fit="iconFit" alt="" loading="lazy" @error="rejectIcon" @load="fitSiteImage"/>
				<img v-if="iconFit === 'wide' || iconFit === 'small'" :src="siteImage" :class="$style.iconBackdrop" alt="" loading="lazy"/>
			</template>
			<img v-if="newsCover && cover" :src="cover" :class="$style.iconBackdrop" alt="" loading="lazy"/>
			<i v-if="cover ? !coverLoaded : !siteImage || !iconFit" class="ti ti-link" :class="$style.linkIcon"></i>
		</div>
		<article :class="$style.body">
			<header :class="$style.header">
				<h1 v-if="fetching" :class="$style.title"><MkEllipsis/></h1>
				<h1 v-else :class="$style.title" :title="title">{{ title }}</h1>
			</header>
			<p v-if="fetching" :class="$style.text"><MkEllipsis/></p>
			<p v-else-if="description" :class="$style.text" :title="description">{{ description.length > 85 ? description.slice(0, 85) + '…' : description }}</p>
			<footer v-if="fetching || sourceLabel" :class="$style.footer">
				<img v-if="cover && usableIcon" :class="$style.siteIcon" :src="usableIcon" alt="" loading="lazy" @error="iconFailed = true" @load="checkIcon"/>
				<p v-if="fetching" :class="$style.siteName"><MkEllipsis/></p>
				<p v-else :class="$style.siteName" :title="sourceLabel ?? undefined">{{ sourceLabel }}</p>
			</footer>
		</article>
	</component>
	<template v-if="showActions">
		<div v-if="tweetId" :class="$style.action">
			<MkButton :small="true" inline @click="setTweetExpanded(true)">
				<i class="ti ti-brand-x"></i> {{ i18n.ts.expandTweet }}
			</MkButton>
		</div>
		<div v-if="!playerEnabled && player.url" :class="$style.action">
			<MkButton :small="true" inline @click="playerEnabled = true">
				<i class="ti ti-player-play"></i> {{ i18n.ts.enablePlayer }}
			</MkButton>
			<MkButton v-if="!isMobile" :small="true" inline @click="openPlayer()">
				<i class="ti ti-picture-in-picture"></i> {{ i18n.ts.openInWindow }}
			</MkButton>
		</div>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, defineAsyncComponent, onActivated, onDeactivated, onBeforeUnmount, ref } from 'vue';
import { url as local } from '@@/js/config.js';
import { versatileLang } from '@@/js/intl-const.js';
import { maybeMakeRelative } from '@@/js/url.js';
import type { SummalyResult } from '@misskey-dev/summaly';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { deviceKind } from '@/utility/device-kind.js';
import MkButton from '@/components/MkButton.vue';
import { getProxiedImageUrl } from '@/utility/media-proxy.js';
import { transformPlayerUrl } from '@/utility/url-preview.js';
import { store } from '@/store.js';
import { prefer } from '@/preferences.js';

const props = withDefaults(defineProps<{
	url: string;
	detail?: boolean;
	caption?: string;
	leadImage?: boolean;
	compact?: boolean;
	showActions?: boolean;
}>(), {
	detail: false,
	compact: false,
	showActions: true,
});

const emit = defineEmits<{ available: [value: boolean] }>();
let disposed = false;
const MOBILE_THRESHOLD = 500;
const isMobile = ref(deviceKind === 'smartphone' || window.innerWidth <= MOBILE_THRESHOLD);

const maybeRelativeUrl = maybeMakeRelative(props.url, local);
const self = maybeRelativeUrl !== props.url;
const attr = self ? 'to' : 'href';
const target = self ? null : '_blank';
const fetching = ref(true);
const disabled = ref(false);
const summalyResult = ref<SummalyResult | null>(null);
const thumbnail = computed(() => summalyResult.value?.thumbnail ?? null);
const icon = computed(() => summalyResult.value?.icon ?? null);
const sensitive = computed(() => summalyResult.value?.sensitive ?? false);
const player = computed(() => summalyResult.value?.player ?? { url: null, width: null, height: null });
const playerEnabled = ref(false); // 初期値はsummaly取り終わったあとに設定
const tweetId = ref<string | null>(null);
const tweetExpanded = ref(false); // 初期値はsummaly取り終わったあとに設定
let tweetExpandedByUser = false;
const embedId = `embed${Math.random().toString().replace(/\D/, '')}`;
const tweetHeight = ref(150);
let isDeactivated = false;

onActivated(() => {
	isDeactivated = false;
});

onDeactivated(() => {
	isDeactivated = true;
	playerEnabled.value = false;
});

const originalUrl = new URL(props.url, window.location.href);
const requestUrl = new URL(originalUrl);
if (!['http:', 'https:'].includes(requestUrl.protocol)) throw new Error('invalid url');

if (requestUrl.hostname === 'twitter.com' || requestUrl.hostname === 'mobile.twitter.com' || requestUrl.hostname === 'x.com' || requestUrl.hostname === 'mobile.x.com') {
	const m = requestUrl.pathname.match(/^\/.+\/status(?:es)?\/(\d+)/);
	if (m) tweetId.value = m[1];
}

if (requestUrl.hostname === 'music.youtube.com' && requestUrl.pathname.match('^/(?:watch|channel)')) {
	requestUrl.hostname = 'www.youtube.com';
}

requestUrl.hash = '';

// A basic proxy response contains a generated title and a diagnostic, not article metadata.
const basic = computed(() => /^未获取到(?:详情(?:[， ]|$)|正文(?:，|$)|该词条的摘要$)/u.test(summalyResult.value?.description?.trim() ?? ''));
const articleTitle = computed(() => {
	const text = summalyResult.value?.title?.trim();
	return basic.value || !text || text === props.url || text === requestUrl.href || text === summalyResult.value?.url ? null : text;
});
const site = computed(() => summalyResult.value?.sitename?.trim() || originalUrl.host);
const title = computed(() => articleTitle.value ?? site.value);
const description = computed(() => basic.value ? null : summalyResult.value?.description?.trim());
const canReplaceSource = computed(() => !!articleTitle.value && !sensitive.value && !player.value.url && !tweetId.value);
const sourceLabel = computed(() => {
	if (props.caption && canReplaceSource.value) return props.caption + ' · ' + originalUrl.host;
	const label = articleTitle.value ? site.value : originalUrl.host;
	return label === title.value ? null : label;
});

const coverFailed = ref(false);
const coverLoaded = ref(false);
const newsRatio = ref(0);
const iconFailed = ref(false);
const iconFit = ref<'full' | 'wide' | 'small' | null>(null);
const faviconFailed = ref(false);
const largeFailed = ref(false);
const largeCover = computed(() => {
	if (!props.leadImage || largeFailed.value || !articleTitle.value || player.value.url || tweetId.value || !thumbnail.value) return null;
	// Only upgrade an existing proxy thumbnail. Never request the publisher's URL directly.
	if (!URL.canParse(thumbnail.value, local)) return null;
	const proxy = new URL(thumbnail.value, local);
	if (!proxy.pathname.endsWith('/preview.webp') || !proxy.searchParams.has('url') || proxy.searchParams.get('preview') !== '1') return null;
	proxy.pathname = proxy.pathname.replace(/preview\.webp$/u, 'static.webp');
	proxy.searchParams.delete('preview');
	proxy.searchParams.set('static', '1');
	return proxy.href;
});
const cover = computed(() => {
	if (basic.value || sensitive.value || prefer.s.dataSaver.urlPreviewThumbnail || coverFailed.value || thumbnail.value === icon.value) return null;
	return largeCover.value ?? thumbnail.value;
});
const newsCover = computed(() => !!(largeCover.value && cover.value && newsRatio.value && coverLoaded.value));
const usableIcon = computed(() => iconFailed.value || (sensitive.value && thumbnail.value === icon.value) ? null : icon.value);
const siteImage = computed(() => {
	if (fetching.value || disabled.value || prefer.s.dataSaver.urlPreviewThumbnail) return null;
	if (usableIcon.value) return usableIcon.value;
	if (faviconFailed.value) return null;
	const fallback = getProxiedImageUrl(new URL('/favicon.ico', originalUrl.origin).href, 'preview', false, true);
	return fallback === icon.value || fallback === thumbnail.value ? null : fallback;
});

function rejectCover() {
	coverLoaded.value = false;
	newsRatio.value = 0;
	if (largeCover.value) largeFailed.value = true;
	else coverFailed.value = true;
}

function checkCover(event: Event) {
	const image = event.target as HTMLImageElement;
	const ratio = image.naturalWidth / image.naturalHeight;
	if (image.naturalWidth <= 1 || image.naturalHeight <= 1 ||
		(largeCover.value && (Math.min(image.naturalWidth, image.naturalHeight) < 64 || ratio > 4 || ratio < 0.25))) {
		rejectCover();
	} else {
		newsRatio.value = Math.max(image.naturalWidth, image.naturalHeight) >= 320 ? ratio : 0;
		coverLoaded.value = true;
	}
}

function fitSiteImage(event: Event) {
	const { naturalWidth: width, naturalHeight: height } = event.target as HTMLImageElement;
	if (width <= 1 || height <= 1) return rejectIcon();
	if (Math.max(width, height) < 64) {
		iconFit.value = 'small';
	} else {
		iconFit.value = width === height ? 'full' : 'wide';
	}
}

function rejectIcon() {
	iconFit.value = null;
	if (usableIcon.value) iconFailed.value = true;
	else faviconFailed.value = true;
}

function checkIcon(event: Event) {
	const image = event.target as HTMLImageElement;
	if (image.naturalWidth <= 1 || image.naturalHeight <= 1) rejectIcon();
}

// Keep the old immutable browser cache of retired fallback cards out of this layout.
window.fetch(`/url?url=${encodeURIComponent(requestUrl.href)}&lang=${versatileLang}&preview=3`)
	.then(res => {
		if (!res.ok) {
			if (res.status === 403) disabled.value = true;
			if (_DEV_) {
				console.warn(`[HTTP${res.status}] Failed to fetch url preview`);
			}
			return null;
		}

		return res.json();
	})
	.catch(err => {
		if (_DEV_) {
			console.warn('Failed to fetch url preview', err);
		}
		return null;
	})
	.then((info: SummalyResult | null) => {
		if (disposed) return;
		if (!info || info.url == null || /^(?:验证码|安全验证|人机验证|just a moment\.{3}|access denied)(?:$|[_ |—-])/iu.test(info.title?.trim() ?? '')) {
			fetching.value = false;
			if (!disabled.value) autoExpandTweet();
			return;
		}

		fetching.value = false;

		summalyResult.value = info;
		if (canReplaceSource.value) emit('available', true);

		if (!info.sensitive) {
			autoExpandTweet();
			if (!isDeactivated) {
				playerEnabled.value = (props.showActions && prefer.s.expandUrlPreviewAutomatically);
			}
		}
	});

function setTweetExpanded(expanded: boolean) {
	tweetExpandedByUser = true;
	tweetExpanded.value = expanded;
}

function autoExpandTweet() {
	if (props.detail && !tweetExpandedByUser) tweetExpanded.value = true;
}

function adjustTweetHeight(message: MessageEvent) {
	if (message.origin !== 'https://platform.twitter.com') return;
	const embed = message.data?.['twttr.embed'];
	if (embed?.method !== 'twttr.private.resize') return;
	if (embed?.id !== embedId) return;
	const height = embed?.params[0]?.height;
	if (height) tweetHeight.value = height;
}

function openPlayer(): void {
	if (!summalyResult.value) return;

	const { dispose } = os.popup(defineAsyncComponent(() => import('@/components/MkYouTubePlayer.vue')), {
		urlOrSummalyResult: summalyResult.value,
	}, {
		closed: () => {
			dispose();
		},
	});
}

window.addEventListener('message', adjustTweetHeight);

onBeforeUnmount(() => {
	disposed = true;
	emit('available', false);
	window.removeEventListener('message', adjustTweetHeight);
});
</script>

<style lang="scss" module>
.tweet {
	// X limits the post to 550px even inside a wider iframe.
	max-width: 550px;
	border-radius: 12px;
	overflow: hidden;

	> iframe {
		display: block;
		width: 100%;
		border: 0;
		// The embed paints its own dark theme inside a light document.
		color-scheme: light;
		background: transparent;
	}
}

.player {
	position: relative;
	width: 100%;
}

.disablePlayer {
	position: absolute;
	top: -1.5em;
	right: 0;
	font-size: 1em;
	width: 1.5em;
	height: 1.5em;
	padding: 0;
	margin: 0;
	color: var(--MI_THEME-fg);
	background: rgba(128, 128, 128, 0.2);
	opacity: 0.7;

	&:hover {
		opacity: 0.9;
	}
}

.playerIframe {
	height: 100%;
	left: 0;
	position: absolute;
	top: 0;
	width: 100%;
}

.link {
	--preview-size: 100px;
	position: relative;
	display: block;
	font-size: 14px;
	// Keep the stroke inside the card when an ancestor clips horizontal overflow.
	&::after {
		content: '';
		position: absolute;
		inset: 0;
		border: 1px solid var(--MI_THEME-divider);
		border-radius: inherit;
		pointer-events: none;
	}

	border-radius: 12px;
	overflow: clip;
	text-align: left;

	&:hover {
		text-decoration: none;

		> .body > .header > .title {
			text-decoration: underline;
		}
	}

	&.compact, &.lead {
		height: var(--preview-size);

		> .body {
			display: flex;
			flex-direction: column;
			justify-content: center;
			gap: 6px;
			height: 100%;
			padding-block: 0;
			line-height: 1.4;

			> .header, > .footer {
				margin: 0;
			}

			.title, .text, .siteName {
				overflow: hidden;
				white-space: nowrap;
				text-overflow: ellipsis;
			}

			.title {
				display: -webkit-box;
				-webkit-box-orient: vertical;
				-webkit-line-clamp: 2;
				white-space: normal;
				overflow-wrap: anywhere;
			}
		}
	}
}

.link.lead .cover {
	object-fit: contain;
}

@container (min-width: 280px) {
	.link.lead {
		--preview-width: clamp(var(--preview-size), calc(var(--preview-size) * var(--news-ratio)), min(39cqi, 200px));
	}
}

.thumbnail {
	position: absolute;
	overflow: hidden;
	isolation: isolate;
	width: var(--preview-width, var(--preview-size));
	height: 100%;
	background: color-mix(in srgb, var(--MI_THEME-accent) 8%, var(--MI_THEME-bg));
	display: flex;
	justify-content: center;
	align-items: center;

	& + .body {
		left: var(--preview-width, var(--preview-size));
		width: calc(100% - var(--preview-width, var(--preview-size)));
	}
}

.cover {
	width: 100%;
	height: 100%;
	object-fit: cover;
}

.siteImage {
	width: 100%;
	height: 100%;
	object-fit: contain;

	&[data-fit="wide"] {
		width: 94%;
		height: 94%;
		filter: drop-shadow(0 1px 2px var(--MI_THEME-shadow));
	}

	&[data-fit="small"] {
		width: 58%;
		height: 58%;
		border-radius: 18%;
	}
}

.iconBackdrop {
	position: absolute;
	inset: 0;
	z-index: -1;
	width: 100%;
	height: 100%;
	object-fit: cover;
	transform: scale(1.45);
	filter: blur(16px) brightness(0.7);
	pointer-events: none;
}

.linkIcon {
	position: absolute;
	font-size: 1.65em;
	color: var(--MI_THEME-accent);
}

.body {
	position: relative;
	box-sizing: border-box;
	padding: 16px;
}

.header {
	margin-bottom: 8px;
}

.title {
	margin: 0;
	font-size: 1em;
}

.text {
	margin: 0;
	font-size: 0.8em;
}

.footer {
	display: flex;
	align-items: center;
	margin-top: 8px;
	height: 16px;
}

.siteIcon {
	flex-shrink: 0;
	width: 16px;
	height: 16px;
	margin-right: 4px;
	vertical-align: top;
}

.siteName {
	display: inline-block;
	margin: 0;
	font-size: 0.8em;
	line-height: 16px;
	vertical-align: top;
}

.action {
	display: flex;
	gap: 6px;
	flex-wrap: wrap;
	margin-top: 6px;
}

@container (max-width: 400px) {
	.link:is(.compact, .lead) > .body:has(> .text) .title {
		display: block;
		white-space: nowrap;
	}

	.link {
		--preview-size: 84px;
		font-size: 12px;
	}

	.body {
		padding: 12px;
	}
}

@container (max-width: 350px) {
	.link {
		--preview-size: 76px;

		&.compact > .body, &.lead > .body {
			gap: 4px;
		}
	}

	.body {
		padding: 8px;
	}

	.header {
		margin-bottom: 4px;
	}

	.footer {
		margin-top: 4px;
	}

	.siteIcon {
		width: 12px;
		height: 12px;
	}
}
</style>
