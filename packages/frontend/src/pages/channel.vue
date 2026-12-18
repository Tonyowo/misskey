<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<MkProfileHeader :class="frame.bar" :title="tab === 'overview' ? labels.channelDetails : channel?.name ?? i18n.ts.channel" fallback="/channels">
			<button class="_button" :aria-label="i18n.ts.more" @click="menu"><i class="ti ti-dots" aria-hidden="true"></i></button>
		</MkProfileHeader>
	</template>
	<div :class="[frame.body, ui.body]">
		<MkError v-if="failed" @retry="load(channelId)"/>
		<MkLoading v-else-if="!channel"/>
		<template v-else>
			<div v-if="tab === 'overview'" :class="ui.hero">
				<img v-if="channel.bannerUrl && !channel.isSensitive && !prefer.s.dataSaver.media" :class="ui.cover" :src="channel.bannerUrl" alt="" referrerpolicy="no-referrer"/>
				<div :class="ui.info">
					<small>
						{{ i18n.ts.channel }} · <I18n :src="i18n.ts._channel.notesCount"><template #n>{{ channel.notesCount }}</template></I18n>
						· <I18n :src="i18n.ts._channel.usersCount"><template #n>{{ channel.usersCount }}</template></I18n>
						<template v-if="$i?.id === channel.userId"> · {{ i18n.ts.youAreAdmin }}</template>
						<template v-if="channel.isSensitive"> · {{ i18n.ts.sensitive }}</template>
					</small>
					<h2>{{ channel.name }}</h2>
					<div v-if="channel.description"><Mfm :text="channel.description" :isNote="false"/></div>
					<XChannelFollowButton v-if="$i" :key="channel.id" :channel="channel" full detail @change="channel.isFollowing = $event"/>
				</div>
			</div>
			<MkInfo v-if="channel.isArchived" warn>{{ i18n.ts.thisChannelArchived }}</MkInfo>
			<h2 :class="[frame.heading, ui.heading]">
				{{ tab === 'overview' ? labels.channelFeed : headerTabs.find(item => item.key === tab)?.title }}
				<button v-if="$i && !channel.isArchived" class="_button" @click="openPostForm">{{ i18n.ts.postToTheChannel }}</button>
			</h2>
			<template v-if="tab === 'overview' || tab === 'timeline'">
				<MkFoldableSection v-if="tab === 'overview' && channel.pinnedNotes?.length">
					<template #header><i class="ti ti-pin ti-fw"></i> {{ i18n.ts.pinnedNotes }}</template>
					<MkNote v-for="note in channel.pinnedNotes" :key="note.id" :note="note" homeCard withHardMute/>
				</MkFoldableSection>
				<MkPostForm v-if="$i && !channel.isArchived && prefer.r.showFixedPostFormInChannel.value" ref="fixedForm" :channel="channel" fixed :autofocus="false"/>
				<MkStreamingNotesTimeline :key="channelId" src="channel" :channel="channelId" homeCard/>
			</template>
			<div v-else-if="tab === 'featured'">
				<MkNotesTimeline homeCard :paginator="featuredPaginator"/>
			</div>
			<div v-else-if="tab === 'search'">
				<div v-if="notesSearchAvailable" class="_gaps">
					<div>
						<MkInput v-model="searchQuery" :ariaLabel="i18n.ts.search" @enter="search()">
							<template #prefix><i class="ti ti-search"></i></template>
						</MkInput>
						<MkButton primary rounded style="margin-top: 8px;" @click="search()">{{ i18n.ts.search }}</MkButton>
					</div>
					<MkNotesTimeline v-if="searchPaginator" :key="searchKey" homeCard :paginator="searchPaginator"/>
				</div>
				<div v-else>
					<MkInfo warn>{{ i18n.ts.notesSearchNotAvailable }}</MkInfo>
				</div>
			</div>
		</template>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, useTemplateRef, watch, ref, markRaw, shallowRef } from 'vue';
import * as Misskey from 'misskey-js';
import { url } from '@@/js/config.js';
import { useInterval } from '@@/js/use-interval.js';
import type { MenuItem } from '@/types/menu.js';
import MkPostForm from '@/components/MkPostForm.vue';
import MkStreamingNotesTimeline from '@/components/MkStreamingNotesTimeline.vue';
import XChannelFollowButton from '@/components/MkChannelFollowButton.vue';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { $i, iAmModerator } from '@/i.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import ui from './discovery.module.scss';
import frame from './library/library.module.scss';
import MkProfileHeader from '@/components/MkProfileHeader.vue';
import MkNotesTimeline from '@/components/MkNotesTimeline.vue';
import { favoritedChannelsCache } from '@/cache.js';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import { prefer } from '@/preferences.js';
import MkNote from '@/components/MkNote.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkFoldableSection from '@/components/MkFoldableSection.vue';
import { isSupportShare } from '@/utility/navigator.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { notesSearchAvailable } from '@/utility/check-permissions.js';
import { miLocalStorage } from '@/local-storage.js';
import { useRouter } from '@/router.js';
import { Paginator } from '@/utility/paginator.js';

const labels = i18n.ts._communityDiscovery;
const router = useRouter();

const props = defineProps<{
	channelId: string;
}>();

const tab = ref('overview');

const channel = ref<Misskey.entities.Channel | null>(null);
const favorited = ref(false);
const searchQuery = ref('');
const searchPaginator = shallowRef();
const searchKey = ref('');
const featuredPaginator = markRaw(new Paginator('notes/featured', {
	limit: 10,
	computedParams: computed(() => ({
		channelId: props.channelId,
	})),
}));

useInterval(() => {
	if (channel.value == null) return;
	miLocalStorage.setItemAsJson(`channelLastReadedAt:${channel.value.id}`, Date.now());
}, 3000, {
	immediate: true,
	afterMounted: true,
});

const failed = ref(false);
watch(() => props.channelId, load, { immediate: true });

async function load(channelId: string) {
	channel.value = null;
	failed.value = false;
	tab.value = 'overview';
	searchQuery.value = '';
	searchPaginator.value = null;
	const _channel = await misskeyApi('channels/show', { channelId }).catch(() => null);
	if (channelId !== props.channelId) return;
	if (!_channel) {
		failed.value = true;
		return;
	}
	favorited.value = _channel.isFavorited ?? false;

	if ((favorited.value || _channel.isFollowing) && _channel.lastNotedAt) {
		const lastReadedAt: number = miLocalStorage.getItemAsJson(`channelLastReadedAt:${_channel.id}`) ?? 0;
		const lastNotedAt = Date.parse(_channel.lastNotedAt);

		if (lastNotedAt > lastReadedAt) {
			miLocalStorage.setItemAsJson(`channelLastReadedAt:${_channel.id}`, lastNotedAt);
		}
	}

	channel.value = _channel;
}

function edit() {
	router.push('/channels/:channelId/edit', {
		params: {
			channelId: props.channelId,
		},
	});
}

const fixedForm = useTemplateRef('fixedForm');

function openPostForm() {
	if (!$i || !channel.value || channel.value.isArchived) return;
	if (fixedForm.value) return fixedForm.value.focus();
	os.post({
		channel: channel.value,
	});
}

function favorite() {
	if (!channel.value) return;

	os.apiWithDialog('channels/favorite', {
		channelId: channel.value.id,
	}).then(() => {
		favorited.value = true;
		favoritedChannelsCache.delete();
	});
}

async function unfavorite() {
	if (!channel.value) return;

	const confirm = await os.confirm({
		type: 'warning',
		text: i18n.ts.unfavoriteConfirm,
	});
	if (confirm.canceled) return;
	os.apiWithDialog('channels/unfavorite', {
		channelId: channel.value.id,
	}).then(() => {
		favorited.value = false;
		favoritedChannelsCache.delete();
	});
}

async function mute() {
	if (!channel.value) return;
	const _channel = channel.value;

	const { canceled, result: period } = await os.select({
		title: i18n.ts.mutePeriod,
		items: [{
			value: 'indefinitely', label: i18n.ts.indefinitely,
		}, {
			value: 'tenMinutes', label: i18n.ts.tenMinutes,
		}, {
			value: 'oneHour', label: i18n.ts.oneHour,
		}, {
			value: 'oneDay', label: i18n.ts.oneDay,
		}, {
			value: 'oneWeek', label: i18n.ts.oneWeek,
		}],
		default: 'indefinitely',
	});
	if (canceled) return;

	const expiresAt = period === 'indefinitely' ? null
		: period === 'tenMinutes' ? Date.now() + (1000 * 60 * 10)
		: period === 'oneHour' ? Date.now() + (1000 * 60 * 60)
		: period === 'oneDay' ? Date.now() + (1000 * 60 * 60 * 24)
		: period === 'oneWeek' ? Date.now() + (1000 * 60 * 60 * 24 * 7)
		: null;

	os.apiWithDialog('channels/mute/create', {
		channelId: _channel.id,
		expiresAt,
	}).then(() => {
		_channel.isMuting = true;
	});
}

async function unmute() {
	if (!channel.value) return;
	const _channel = channel.value;

	os.apiWithDialog('channels/mute/delete', {
		channelId: _channel.id,
	}).then(() => {
		_channel.isMuting = false;
	});
}

async function search() {
	if (!channel.value) return;

	const query = searchQuery.value.toString().trim();

	if (!query) return;

	searchPaginator.value = markRaw(new Paginator('notes/search', {
		limit: 10,
		params: {
			query: query,
			channelId: channel.value.id,
		},
	}));

	searchKey.value = query;
}

function menu(ev: MouseEvent) {
	if (!channel.value) return;
	const headerItems: MenuItem[] = headerTabs.value.filter(item => item.key !== tab.value).map(item => ({
		text: item.title, icon: item.icon, action: () => { tab.value = item.key; },
	}));
	if ($i) {
		headerItems.push({
			icon: favorited.value ? 'ti ti-bookmark-off' : 'ti ti-bookmark',
			text: favorited.value ? i18n.ts.unfavorite : i18n.ts.favorite,
			action: favorited.value ? unfavorite : favorite,
		});
	}
	headerItems.push({
		icon: 'ti ti-link',
		text: i18n.ts.copyUrl,
		action: async (): Promise<void> => {
			if (!channel.value) {
				console.warn('failed to copy channel URL. channel.value is null.');
				return;
			}
			copyToClipboard(`${url}/channels/${channel.value.id}`);
		},
	});

	if (isSupportShare()) {
		headerItems.push({
			icon: 'ti ti-share',
			text: i18n.ts.share,
			action: async (): Promise<void> => {
				if (!channel.value) {
					console.warn('failed to share channel. channel.value is null.');
					return;
				}

				navigator.share({
					title: channel.value.name,
					text: channel.value.description ?? undefined,
					url: `${url}/channels/${channel.value.id}`,
				});
			},
		});
	}

	if ($i && !channel.value.isMuting) {
		headerItems.push({
			icon: 'ti ti-volume',
			text: i18n.ts.mute,
			action: async (): Promise<void> => {
				await mute();
			},
		});
	} else if ($i) {
		headerItems.push({
			icon: 'ti ti-volume-off',
			text: i18n.ts.unmute,
			action: async (): Promise<void> => {
				await unmute();
			},
		});
	}

	if (($i && $i.id === channel.value.userId) || iAmModerator) {
		headerItems.push({
			icon: 'ti ti-settings',
			text: i18n.ts.edit,
			action: edit,
		});
	}

	os.popupMenu(headerItems, ev.currentTarget as HTMLElement);
}

const headerTabs = computed(() => [{
	key: 'overview',
	title: i18n.ts.overview,
	icon: 'ti ti-info-circle',
}, {
	key: 'timeline',
	title: i18n.ts.timeline,
	icon: 'ti ti-home',
}, {
	key: 'featured',
	title: i18n.ts.featured,
	icon: 'ti ti-bolt',
}, {
	key: 'search',
	title: i18n.ts.search,
	icon: 'ti ti-search',
}]);

definePage(() => ({
	title: channel.value ? channel.value.name : i18n.ts.channel,
	icon: 'ti ti-device-tv',
}));
</script>
