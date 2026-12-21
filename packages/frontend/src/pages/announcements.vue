<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader v-model:tab="tab" :tabs="headerTabs" :swipable="true">
	<div :class="feed.feed">
		<MkPagination v-slot="{items}" :paginator="paginator">
			<article v-for="announcement in items" :key="announcement.id" :class="$style.card">
				<MkA :to="'/announcements/' + announcement.id" :class="$style.link">
					<div :class="$style.text">
						<div :class="$style.meta">
							<span v-if="unread(announcement)"><i class="ti ti-circle-filled" aria-hidden="true"></i> {{ i18n.ts.unread }}</span>
							<span v-if="announcement.forYou">{{ i18n.ts.forYou }}</span>
							<MkTime :time="announcement.createdAt"/>
						</div>
						<h2>{{ announcement.title }}</h2>
						<p>{{ announcement.text.replace(/\*\*(.+?)\*\*/g, '$1') }}</p>
					</div>
					<img v-if="announcement.imageUrl && !prefer.s.dataSaver.media" :src="announcement.imageUrl" alt="" loading="lazy" referrerpolicy="no-referrer"/>
					<i class="ti ti-chevron-right" aria-hidden="true"></i>
				</MkA>
				<button v-if="unread(announcement)" class="_textButton" :disabled="pendingAnnouncementReads.has(announcement.id)" @click="read(announcement)"><i class="ti ti-check" aria-hidden="true"></i> {{ i18n.ts._communityGuide.markRead }}</button>
			</article>
		</MkPagination>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, markRaw } from 'vue';
import * as Misskey from 'misskey-js';
import MkPagination from '@/components/MkPagination.vue';
import feed from './community-feed.module.scss';
import { prefer } from '@/preferences.js';
import { useRouter } from '@/router.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { $i } from '@/i.js';
import { acknowledgeAnnouncement, isAnnouncementRead, pendingAnnouncementReads } from '@/utility/announcement-read.js';
import { Paginator } from '@/utility/paginator.js';

const router = useRouter();
const props = defineProps<{ initialTab?: string }>();
const tab = computed({
	get: () => props.initialTab === 'past' ? 'past' : 'current',
	set: (value: string) => router.replace('/announcements', { hash: value === 'past' ? 'past' : undefined }),
});

const paginator = markRaw(new Paginator('announcements', {
	limit: 10,
	computedParams: computed(() => ({
		isActive: tab.value === 'current',
	})),
}));

function unread(item: Misskey.entities.Announcement) {
	return tab.value === 'current' && $i && !item.silence && !isAnnouncementRead(item);
}

async function read(target: Misskey.entities.Announcement) {
	if (!await acknowledgeAnnouncement(target)) return;
	paginator.updateItem(target.id, a => ({ ...a, isRead: true }));
}

const headerTabs = computed(() => [{
	key: 'current',
	title: i18n.ts.currentAnnouncements,
	icon: 'ti ti-speakerphone',
}, {
	key: 'past',
	title: i18n.ts.pastAnnouncements,
	icon: 'ti ti-archive',
}]);

definePage(() => ({
	title: i18n.ts._communityGuide.news,
	icon: 'ti ti-speakerphone',
}));
</script>

<style lang="scss" module>
.card {
	--inset: 20px;
	& + & { border-top: 1px solid var(--MI_THEME-divider); }
	@media (max-width: 600px) { --inset: 6px; }
	> button { margin: -8px var(--inset) 6px; min-height: 44px; }
}

.link {
	display: flex;
	align-items: center;
	gap: 14px;
	padding: 18px var(--inset);
	&:hover { text-decoration: none; }
	&:hover h2 { color: var(--MI_THEME-accent); }
	img { width: min(23%, 128px); aspect-ratio: 1.2; object-fit: cover; border-radius: var(--MI-radius); }
	> i { color: var(--MI_THEME-muted, var(--MI_THEME-fg)); }
	@media (max-width: 600px) {
		gap: 10px;
		img { width: 22%; border-radius: 10px; }
		> i { display: none; }
	}
}

.text {
	min-width: 0;
	flex: 1;
	overflow-wrap: anywhere;
	h2 { margin: 6px 0; font-size: 1.06rem; line-height: 1.45; text-wrap: balance; }
	p { margin: 0; color: var(--MI_THEME-muted, var(--MI_THEME-fg)); line-height: 1.65; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
}

.meta {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
	font-size: .85rem;
	color: var(--home-muted, var(--MI_THEME-fg));
	> span { color: var(--MI_THEME-accent); }
	i { font-size: .62em; vertical-align: middle; }
}
</style>
