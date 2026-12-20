<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<template #header>
		<div :class="feed.bar">
			<button class="_button" :aria-label="i18n.ts.goBack" @click="back"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
			<strong>{{ kp.personTitle }}</strong>
			<button v-if="person" class="_button" :aria-label="i18n.ts.share" @click="shareUrl(url + '/works/' + workId + '/people/' + person.key)"><i class="ti ti-share" aria-hidden="true"></i></button>
		</div>
	</template>
	<div :class="feed.feed">
		<MkLoading v-if="loading"/>
		<MkError v-else-if="failed" @retry="load"/>
		<template v-else-if="work && person">
			<section class="_panel" :class="$style.panel">
				<div :class="$style.profile">
					<XFace :role="face" variant="portrait" :class="$style.portrait"/>
					<div :class="$style.profileCopy">
						<h1>{{ info.displayName }}</h1>
						<p v-if="info.originalName && info.originalName !== info.displayName">{{ kp.personOriginalName }} · {{ info.originalName }}</p>
						<p v-if="info.aliases.length">{{ kp.personAliases }} · {{ info.aliases.join('、') }}</p>
						<p v-if="info.birthDate">{{ kp.personBirthDate }} · {{ info.birthDate }}</p>
						<div :class="$style.jobChips">
							<span v-for="item in jobs" :key="item" :class="$style.jobChip">{{ creditLabel(item) }}</span>
						</div>
						<a v-if="info.sourceUrl" :href="info.sourceUrl" class="_link" target="_blank" rel="noopener noreferrer">Bangumi <i class="ti ti-external-link" aria-hidden="true"></i></a>
					</div>
				</div>
				<template v-if="info.summary">
					<h2>{{ kp.personSummary }}</h2>
					<p :class="[$style.summary, { [$style.clamped]: !bioOpen && info.summary.length > 220 }]">{{ info.summary }}</p>
					<button v-if="info.summary.length > 220" class="_textButton" :aria-expanded="bioOpen" @click="bioOpen = !bioOpen">{{ bioOpen ? i18n.ts.showLess : i18n.ts.showMore }}</button>
				</template>
				<div :class="$style.connection">
					<h2>{{ kp.personCurrentWork }}</h2>
					<MkA :class="$style.work" :to="'/works/' + work.id">
						<XCover :work="work"/>
						<span>{{ work.title }}<small>{{ [kp.castFrom, work.categoryName, work.year || ''].filter(Boolean).join(' · ') }}</small></span>
						<i class="ti ti-chevron-right" aria-hidden="true"></i>
					</MkA>
					<p v-for="credit in performances" :key="credit.character" :class="$style.performance">{{ kp.creditActor }} · {{ credit.character }}</p>
					<div v-if="roles.length" :class="$style.roles">
						<small>{{ kp.voiceCast }}</small>
						<div :class="$style.roleGrid">
							<MkA v-for="role in roles" :key="role.id" :class="$style.roleCard" :to="'/works/' + work.id + '/characters/' + role.id">
								<XFace :role="role" variant="portrait" :class="$style.rolePortrait"/>
								<span>
									{{ role.name }}
									<small v-if="role.original && role.original !== role.name">{{ role.original }}</small>
									<span v-if="role.actors.length > 1 || actorCreditLabels(role).length" :class="$style.roleMeta">
										<small v-for="label in actorCreditLabels(role)" :key="label" :class="[$style.creditType, { [$style.verifiedVoice]: actorVoiceVerified(role) }]" :title="actorVoiceVerified(role) ? kp.voiceEditionHint : undefined">{{ label }}</small>
										<small v-if="role.actors.length > 1" :class="$style.voiceCount">{{ fmt.voiceActorCount({ count: role.actors.length }) }}</small>
									</span>
								</span>
							</MkA>
						</div>
						<XCreditSource :actors="currentActors" compact/>
					</div>
				</div>
			</section>
			<section class="_panel" :class="$style.panel">
				<h2>{{ kp.personWorks }} <small v-if="profile">{{ profile.total }}</small></h2>
				<div v-if="profile && (profile.jobs.length > 1 || profile.years.length > 1 || profile.categories.length > 1)" :class="$style.filters">
					<label v-if="profile.jobs.length > 1">{{ kp.personFilterJob }}
						<select v-model="job" :disabled="profileLoading" @change="loadProfile">
							<option value="">{{ kp.personAllJobs }}</option>
							<option v-for="item in profile.jobs" :key="item" :value="item">{{ creditLabel(item) }}</option>
						</select>
					</label>
					<label v-if="profile.categories.length > 1">{{ kp.personFilterCategory }}
						<select v-model="category" :disabled="profileLoading" @change="loadProfile">
							<option value="">{{ kp.personAllCategories }}</option>
							<option v-for="item in profile.categories" :key="item.value" :value="item.value">{{ item.name }}</option>
						</select>
					</label>
					<label v-if="profile.years.length > 1">{{ kp.personFilterYear }}
						<select v-model="year" :disabled="profileLoading" @change="loadProfile">
							<option value="">{{ kp.personAllYears }}</option>
							<option v-for="item in profile.years" :key="item" :value="String(item)">{{ item }}</option>
						</select>
					</label>
				</div>
				<MkLoading v-if="profileLoading"/>
				<MkError v-else-if="profileFailed" @retry="loadProfile"/>
				<template v-else-if="profile">
					<MkA v-for="item in profile.works" :key="item.id" :class="$style.work" :to="'/works/' + item.id">
						<XCover :work="item"/>
						<span>{{ item.title }}<small>{{ [...item.jobs.map(creditLabel), item.categoryName, item.year || ''].filter(Boolean).join(' · ') }}</small></span>
						<i class="ti ti-chevron-right" aria-hidden="true"></i>
					</MkA>
					<p v-if="!profile.works.length">{{ kp.noMatch }}</p>
					<button v-if="profile.works.length < profile.total" class="_textButton" :class="$style.more" :disabled="moreLoading" @click="loadMore">
						{{ moreLoading ? i18n.ts.loading : i18n.ts.loadMore }}
					</button>
					<MkError v-if="moreFailed" @retry="loadMore"/>
					<small v-if="profile.truncated" :class="$style.note">{{ kp.personTruncated }}</small>
				</template>
			</section>
		</template>
		<section v-else class="_panel" :class="$style.panel">
			<p>{{ kp.personMissing }}</p>
			<MkA class="_link" :to="work ? '/works/' + work.id : '/works'">{{ work?.title ?? kp.explore }}</MkA>
		</section>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, onUnmounted, ref, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import XCover from './kuping-cover.vue';
import XFace from './kuping-face.vue';
import XCreditSource from './kuping-credit-source.vue';
import { groupPeople } from './kuping-people.js';
import { creditLabel } from './kuping-media.js';
import { isVerifiedVoiceEdition, voiceEditionLabels } from './kuping-voice.js';
import feed from './community-feed.module.scss';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { mainRouter, useRouter } from '@/router.js';
import { definePage } from '@/page.js';
import { shareUrl } from '@/utility/share-url.js';
import { url } from '@@/js/config.js';

const props = defineProps<{ workId: string; personKey: string }>();
const kp = i18n.ts._kuping;
const fmt = i18n.tsx._kuping;
const router = useRouter();
const work = shallowRef<entities.WorksShowResponse>();
const profile = shallowRef<entities.WorksPersonResponse>();
const person = computed(() => groupPeople(work.value?.credits ?? []).find(p => p.key === props.personKey));
const roles = computed(() => work.value?.cast.filter(role => role.actors.some(actor => 'bgm-' + actor.id === props.personKey)) ?? []);
const currentActors = computed(() => roles.value.flatMap(role => {
	const actor = role.actors.find(actor => 'bgm-' + actor.id === props.personKey);
	return actor ? [actor] : [];
}));

function actorCreditLabels(role: entities.WorksShowResponse['cast'][number]) {
	const actor = role.actors.find(actor => 'bgm-' + actor.id === props.personKey);
	return actor ? voiceEditionLabels(actor, kp) : [];
}

function actorVoiceVerified(role: entities.WorksShowResponse['cast'][number]) {
	const actor = role.actors.find(actor => 'bgm-' + actor.id === props.personKey);
	return actor ? isVerifiedVoiceEdition(actor) : false;
}

const performances = computed(() => person.value?.credits.filter(c => c.job === 'actor' && c.character) ?? []);
const jobs = computed(() => [...new Set([...(profile.value?.jobs ?? []), ...(person.value?.jobs ?? [])])]);
const info = computed(() => {
	const row = profile.value?.person;
	const name = row?.name || person.value?.name || '';
	return {
		displayName: row?.localizedName || name,
		name,
		originalName: row?.originalName || '',
		aliases: row?.aliases ?? [],
		birthDate: row?.birthDate || '',
		summary: row?.summary || '',
		image: row?.image || person.value?.image || '',
		sourceUrl: row?.sourceUrl || (props.personKey.startsWith('bgm-') ? 'https://bgm.tv/person/' + props.personKey.slice(4) : ''),
	};
});
const face = computed(() => ({ name: info.value.displayName || info.value.name, image: info.value.image }));
const loading = ref(true);
const failed = ref(false);
const profileLoading = ref(false);
const profileFailed = ref(false);
const moreLoading = ref(false);
const moreFailed = ref(false);
const job = ref('');
const category = ref('');
const year = ref('');
const bioOpen = ref(false);
let request: AbortController | undefined;
let profileRequest: AbortController | undefined;

function back() {
	if (router === mainRouter && window.history.state?.fromApp) window.history.back();
	else if (work.value) router.replace('/works/:workId', { params: { workId: work.value.id } });
	else router.replace('/works');
}

async function load() {
	request?.abort();
	const current = new AbortController();
	request = current;
	const timeout = window.setTimeout(() => current.abort(), 15000);
	work.value = undefined;
	failed.value = false;
	loading.value = true;
	try {
		const result = await misskeyApi('works/show', { workId: props.workId, personKey: props.personKey }, undefined, current.signal);
		if (request === current) {
			work.value = result;
			if (result.credits.some(credit => credit.key === props.personKey)) void loadProfile();
		}
	} catch (err) {
		if (request === current) failed.value = !(err && typeof err === 'object' && 'code' in err && ['NO_SUCH_WORK', 'INVALID_PARAM'].includes(String(err.code)));
	} finally {
		window.clearTimeout(timeout);
		if (request === current) loading.value = false;
	}
}

async function loadProfile() {
	await requestProfile(0);
}

async function loadMore() {
	if (!profile.value || moreLoading.value || profile.value.works.length >= profile.value.total) return;
	await requestProfile(profile.value.works.length);
}

async function requestProfile(offset: number) {
	profileRequest?.abort();
	const current = new AbortController();
	profileRequest = current;
	const timeout = window.setTimeout(() => current.abort(), 15000);
	const append = offset > 0 && profile.value != null;
	moreLoading.value = append;
	moreFailed.value = false;
	if (!append) profileLoading.value = true;
	profileFailed.value = false;
	try {
		const result = await misskeyApi('works/person', {
			personKey: props.personKey,
			...(job.value ? { job: job.value } : {}),
			...(year.value ? { year: Number(year.value) } : {}),
			...(category.value ? { category: category.value } : {}),
			offset,
			limit: 100,
		}, undefined, current.signal);
		if (profileRequest !== current) return;
		if (append && profile.value) {
			const seen = new Set(profile.value.works.map(item => item.id));
			profile.value = { ...result, works: [...profile.value.works, ...result.works.filter(item => !seen.has(item.id))] };
		} else {
			profile.value = result;
		}
	} catch {
		if (profileRequest !== current) return;
		if (append) {
			moreFailed.value = true;
		} else {
			profile.value = undefined;
			profileFailed.value = true;
		}
	} finally {
		window.clearTimeout(timeout);
		if (profileRequest === current) {
			profileLoading.value = false;
			moreLoading.value = false;
		}
	}
}

watch(() => [props.workId, props.personKey], () => {
	profileRequest?.abort();
	profileRequest = undefined;
	profile.value = undefined;
	profileFailed.value = false;
	profileLoading.value = false;
	moreLoading.value = false;
	moreFailed.value = false;
	job.value = '';
	category.value = '';
	year.value = '';
	bioOpen.value = false;
	void load();
}, { immediate: true });
onUnmounted(() => {
	request?.abort();
	profileRequest?.abort();
});
definePage(() => ({ title: info.value.displayName || kp.personTitle, icon: 'ti ti-id-badge' }));
</script>

<style lang="scss" module>
.panel {
	padding: clamp(14px, 3vw, 22px);
	overflow-wrap: anywhere;
	box-shadow: var(--home-shadow);

	h1, h2 { margin: 0; }
	h1 { font-size: 1.4rem; }
	h2 { font-size: 1.08rem; }
	p { margin: 6px 0; }
	small { display: block; color: var(--MI_THEME-fgTransparentWeak); margin-top: 4px; }
	a:hover, a:focus-visible { color: var(--MI_THEME-accent); }
}
.profile {
	display: grid;
	grid-template-columns: 132px minmax(0, 1fr);
	align-items: start;
	gap: 20px;
	padding-block: 6px 20px;
}
.profile .portrait { width: 132px; height: auto; aspect-ratio: 2 / 3; font-size: 2.7rem; }
.profileCopy {
	h1 { line-height: 1.3; margin-bottom: 8px; }
	p { line-height: 1.55; }
	> a { display: inline-flex; align-items: center; gap: 4px; margin-top: 2px; }
}
.jobChips {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
	margin: 10px 0 8px;
}
.jobChip {
	padding: 3px 9px;
	border-radius: 999px;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	font-size: .8rem;
	font-weight: 600;
}
.summary { white-space: pre-line; line-height: 1.65; }
.clamped { display: -webkit-box; -webkit-line-clamp: 6; -webkit-box-orient: vertical; overflow: hidden; }
.connection {
	margin-top: 18px;
	padding-top: 18px;
	border-top: 1px solid var(--MI_THEME-divider);

	> h2 { margin-bottom: 0; }
}
.performance { color: var(--MI_THEME-fgTransparentWeak); }
.work {
	display: grid;
	align-items: center;
	grid-template-columns: 54px minmax(0, 1fr) auto;
	gap: 12px;
	padding-block: 12px;
	border-top: 1px solid var(--MI_THEME-divider);
	&:last-child { padding-bottom: 0; }
}
.panel h2 + .work { border-top: none; }
.filters {
	display: flex;
	flex-wrap: wrap;
	gap: 10px 14px;
	margin-top: 12px;
	label { color: var(--MI_THEME-fgTransparentWeak); font-size: .84rem; }
	select {
		display: block;
		min-width: 130px;
		height: 40px;
		margin-top: 4px;
		padding-inline: 10px;
		border: 1px solid var(--MI_THEME-divider);
		border-radius: 10px;
		background: var(--MI_THEME-bg);
		color: inherit;
		font-size: 14px;
	}
}
.note { margin-top: 12px; }
.more { display: block; margin: 12px auto 0; min-height: 40px; }
.roles {
	margin-top: 12px;

	> small { margin-bottom: 7px; }
}
.roleGrid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
	gap: 8px;
}
.roleCard {
	display: grid;
	grid-template-columns: 54px minmax(0, 1fr);
	align-items: center;
	gap: 10px;
	min-width: 0;
	padding: 7px 10px 7px 7px;
	border: 1px solid var(--MI_THEME-divider);
	border-radius: var(--MI-radius);
	background: var(--MI_THEME-bg);
	color: inherit;

	> span {
		min-width: 0;
		font-weight: 600;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}
	small { margin-top: 3px; font-size: .76rem; }
	.roleMeta {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		margin-top: 5px;
	}
	.roleMeta small { margin: 0; }
	.creditType, .voiceCount {
		display: inline-block;
		padding: 1px 6px;
		border-radius: 999px;
		background: var(--MI_THEME-buttonBg);
		color: var(--MI_THEME-fgTransparentWeak);
		line-height: 1.45;
	}
	.creditType {
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
		font-weight: 600;
	}
	.verifiedVoice {
		box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 30%, transparent);
	}
	&:hover, &:focus-visible {
		border-color: var(--MI_THEME-accent);
		color: var(--MI_THEME-accent);
	}
}
.rolePortrait.rolePortrait {
	width: 54px;
	height: auto;
	aspect-ratio: 2 / 3;
	font-size: 20px;
}
@media (max-width: 600px) {
	.profile {
		grid-template-columns: 96px minmax(0, 1fr);
		gap: 14px;
	}
	.profile .portrait { width: 96px; font-size: 2rem; }
	.roleGrid { grid-template-columns: 1fr; }
}
</style>
