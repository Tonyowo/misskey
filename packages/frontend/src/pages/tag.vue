<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader :actions="headerActions" :tabs="headerTabs">
	<div class="_spacer _gaps" style="--MI_SPACER-w: 740px;">
		<section v-if="tagName" class="_panel _gaps_s" :class="$style.panel">
			<div :class="$style.heading">
				<h2>#{{ tag }}</h2>
				<MkButton v-if="$i" rounded :primary="!followed" :disabled="loading || saving || failed" :aria-pressed="followed" :aria-label="followed ? i18n.ts._community.stopFollowingTopic : i18n.ts._community.followTopic" @click="toggle(tagName)">
					<i :class="followed ? 'ti ti-check' : 'ti ti-plus'" aria-hidden="true"></i>
					{{ followed ? i18n.ts._community.followingTopic : i18n.ts._community.followTopic }}
				</MkButton>
			</div>
			<div v-if="failed" class="_buttons" role="alert">
				{{ i18n.ts._community.topicSyncError }}
				<MkButton small rounded @click="refresh">{{ i18n.ts.retry }}</MkButton>
			</div>
			<MkA v-if="$i" to="/explore#subscriptions" :class="$style.link">{{ i18n.ts._community.myTopics }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
			<MkA v-else to="/explore#topics" :class="$style.link">{{ i18n.ts._community.findTopics }} <i class="ti ti-chevron-right" aria-hidden="true"></i></MkA>
		</section>
		<MkTab
			v-model="filter"
			:tabs="[
				{ key: 'latest', label: i18n.ts._community.latestPosts },
				{ key: 'media', label: i18n.ts._community.topicMedia },
				{ key: 'polls', label: i18n.ts.poll },
			]"
		/>
		<MkNotesTimeline :key="filter + ':' + tag" :paginator="paginator" :withControl="false"/>
	</div>
	<template v-if="$i && tagName" #footer>
		<div :class="$style.footer">
			<div class="_spacer" style="--MI_SPACER-w: 800px; --MI_SPACER-min: 16px; --MI_SPACER-max: 16px;">
				<MkButton rounded primary :class="$style.button" @click="post()"><i class="ti ti-pencil" aria-hidden="true"></i> {{ i18n.ts._community.topicPost }}</MkButton>
			</div>
		</div>
	</template>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import type { PageHeaderItem } from '@/types/page-header.js';
import MkNotesTimeline from '@/components/MkNotesTimeline.vue';
import MkButton from '@/components/MkButton.vue';
import { definePage } from '@/page.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import { useTopicSubscriptions } from '@/composables/use-topic-subscriptions.js';
import { topicName } from '@/utility/community-topics.js';
import MkTab from '@/components/MkTab.vue';
import * as os from '@/os.js';
import { genEmbedCode } from '@/utility/get-embed-code.js';
import { Paginator } from '@/utility/paginator.js';

const props = defineProps<{
	tag: string;
}>();

const { topics, loading, saving, failed, refresh, toggle } = useTopicSubscriptions();
const tagName = computed(() => topicName(props.tag));
const followed = computed(() => tagName.value != null && topics.value.includes(tagName.value));
const filter = ref<'latest' | 'media' | 'polls'>('latest');
const paginator = computed(() => new Paginator('notes/search-by-tag', {
	limit: 15,
	params: {
		tag: props.tag,
		...(filter.value === 'media' ? { withFiles: true } : {}),
		...(filter.value === 'polls' ? { poll: true } : {}),
	},
}));

async function post() {
	if (!$i || !tagName.value) return;
	await os.post({
		initialText: '#' + tagName.value + ' ',
		localDraftKey: `topic:${encodeURIComponent(tagName.value)}:${$i.id}`,
	});
	await paginator.value.reload();
}

const headerActions = computed<PageHeaderItem[]>(() => [{
	icon: 'ti ti-dots',
	text: i18n.ts.more,
	handler: (ev) => {
		os.popupMenu([{
			text: i18n.ts.embed,
			icon: 'ti ti-code',
			action: () => {
				genEmbedCode('tags', props.tag);
			},
		}], ev.currentTarget ?? ev.target);
	},
}]);

const headerTabs = computed(() => []);

definePage(() => ({
	title: props.tag,
	icon: 'ti ti-hash',
}));
</script>

<style lang="scss" module>
.panel {
	padding: 16px;
	background: linear-gradient(120deg, var(--MI_THEME-accentedBg), transparent), var(--MI_THEME-panel);
}

.heading {
	display: flex;
	gap: 10px;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;

	h2 {
		font-size: 1.2em;
		margin: 0;
		overflow-wrap: anywhere;
	}
}

.link {
	font-size: .9em;
	width: fit-content;
}

.footer {
	-webkit-backdrop-filter: var(--MI-blur, blur(15px));
	backdrop-filter: var(--MI-blur, blur(15px));
	background: color(from var(--MI_THEME-bg) srgb r g b / 0.5);
	border-top: solid 0.5px var(--MI_THEME-divider);
	display: flex;
}

.button {
	margin: 0 auto;
}
</style>
