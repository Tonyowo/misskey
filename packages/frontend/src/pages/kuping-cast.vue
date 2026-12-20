<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section v-if="people.length" class="_panel" :class="$style.card">
	<div :class="$style.row">
		<h2><i class="ti ti-microphone" aria-hidden="true"></i> {{ current ? kp.sameCast : kp.castTitle }} <small>{{ people.length }}</small></h2>
		<button v-if="people.length > previewLimit" class="_textButton" :aria-expanded="expanded" @click="expanded = !expanded">
			{{ expanded ? i18n.ts.showLess : kp.castMore }} <i class="ti" :class="expanded ? 'ti-chevron-up' : 'ti-chevron-down'" aria-hidden="true"></i>
		</button>
	</div>
	<div :class="$style.castGrid">
		<article v-for="role in visiblePeople" :key="role.id" :class="$style.castCard">
			<MkA :class="$style.portraitLink" :to="'/works/' + work.id + '/characters/' + role.id" :aria-label="role.name" :title="role.name">
				<XFace :role="role" variant="portrait" :class="$style.rolePortrait"/>
			</MkA>
			<div :class="$style.castCopy">
				<MkA :class="$style.roleName" :to="'/works/' + work.id + '/characters/' + role.id">
					<strong>{{ role.name }}</strong>
					<small v-if="role.original && role.original !== role.name">{{ role.original }}</small>
				</MkA>
				<div :class="$style.roleFlags">
					<small v-if="role.main" :class="$style.roleBadge">{{ kp.leadRole }}</small>
					<small v-else :class="[$style.roleBadge, $style.otherRole]">{{ kp.otherRole }}</small>
				</div>
				<div v-if="role.actors.length" :class="$style.voiceGroup">
					<div :class="$style.voiceHeading">
						<small :class="$style.voiceLabel">{{ kp.voiceCast }}</small>
						<span v-if="role.actors.length > 1" :class="$style.voiceCount">{{ fmt.voiceActorCount({ count: role.actors.length }) }}</span>
					</div>
					<div :class="$style.voices">
						<MkA
							v-for="actor in role.actors"
							:key="actor.id"
							:class="[$style.voiceLink, { [$style.currentVoice]: isCurrentVoice(actor) }]"
							:to="'/works/' + work.id + '/people/bgm-' + actor.id"
							:aria-label="actorLabel(actor)"
							:title="actorLabel(actor)"
						>
							<XFace :role="actor" :class="$style.voiceFace"/>
							<span :class="$style.voiceIdentity">
								<span :class="$style.voiceName">{{ actor.name }}</span>
								<small v-for="label in voiceEditionLabels(actor, kp)" :key="label" :class="[$style.voiceType, { [$style.verifiedVoice]: isVerifiedVoiceEdition(actor) }]">{{ label }}</small>
							</span>
							<i v-if="isCurrentVoice(actor)" class="ti ti-check" aria-hidden="true"></i>
						</MkA>
					</div>
					<XCreditSource :actors="role.actors" compact/>
				</div>
			</div>
		</article>
	</div>
</section>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import type { entities } from 'misskey-js';
import { i18n } from '@/i18n.js';
import XFace from './kuping-face.vue';
import XCreditSource from './kuping-credit-source.vue';
import { isVerifiedVoiceEdition, voiceEditionLabels } from './kuping-voice.js';

const props = defineProps<{ work: entities.WorksShowResponse; current?: entities.WorksShowResponse['cast'][number] }>();
const kp = i18n.ts._kuping;
const fmt = i18n.tsx._kuping;
const expanded = ref(false);
const previewLimit = 6;
const people = computed(() => props.work.cast.filter(r => r.id !== props.current?.id));
const visiblePeople = computed(() => expanded.value ? people.value : people.value.slice(0, previewLimit));

function isCurrentVoice(actor: entities.WorksShowResponse['cast'][number]['actors'][number]) {
	return props.current?.actors.some(current => current.id === actor.id) ?? false;
}

function actorLabel(actor: entities.WorksShowResponse['cast'][number]['actors'][number]) {
	return [actor.name, ...voiceEditionLabels(actor, kp), isCurrentVoice(actor) ? kp.voiceSame : ''].filter(Boolean).join(' · ');
}
</script>

<style lang="scss" module>
.card {
	padding: clamp(14px, 3vw, 20px);
	box-shadow: var(--home-shadow);
}
.row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;

	h2 { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 1.07rem; }
	h2 small { color: var(--MI_THEME-fgTransparentWeak); font-size: .84rem; font-weight: normal; }
	i { color: var(--MI_THEME-accent); }
	button { min-height: 40px; margin-block: -6px; font-size: .92rem; }
}
.castGrid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
	align-items: stretch;
	gap: 14px;
	margin-top: 12px;
}
.castCard {
	display: flex;
	flex-direction: column;
	min-width: 0;
	overflow: hidden;
	border: 1px solid var(--MI_THEME-divider);
	border-radius: var(--MI-radius);
	background: var(--MI_THEME-bg);
	transition: border-color .15s ease, transform .15s ease;

	&:hover { border-color: var(--MI_THEME-accent); }
}
.portraitLink {
	display: block;
	background: var(--MI_THEME-buttonBg);
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: -2px; }
}
.rolePortrait.rolePortrait {
	width: 100%;
	height: auto;
	aspect-ratio: 2 / 3;
	border-radius: 0;
	box-shadow: none;
}
.castCopy {
	display: flex;
	flex: 1;
	flex-direction: column;
	gap: 7px;
	min-width: 0;
	padding: 10px 10px 12px;
}
.roleName {
	min-width: 0;
	color: inherit;

	strong {
		display: block;
		font-size: .94rem;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}
	small {
		display: block;
		margin-top: 2px;
		color: var(--MI_THEME-fgTransparentWeak);
		font-size: .78rem;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}
	&:hover, &:focus-visible { color: var(--MI_THEME-accent); }
}
.roleFlags { display: flex; flex-wrap: wrap; gap: 5px; }
.roleBadge {
	align-self: flex-start;
	padding: 2px 7px;
	border-radius: 999px;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	font-size: .72rem;
	font-weight: 600;
	line-height: 1.5;
}
.otherRole {
	background: var(--MI_THEME-buttonBg);
	color: var(--MI_THEME-fgTransparentWeak);
	font-weight: 500;
}
.voiceGroup {
	margin-top: auto;
	padding-top: 8px;
	border-top: 1px solid var(--MI_THEME-divider);
}
.voiceHeading {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 5px;
	margin-bottom: 5px;
}
.voiceLabel {
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: .72rem;
}
.voiceCount {
	padding: 1px 6px;
	border-radius: 999px;
	background: var(--MI_THEME-buttonBg);
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: .66rem;
	line-height: 1.45;
	white-space: nowrap;
}
.voices { display: grid; gap: 5px; }
.voiceLink {
	display: grid;
	grid-template-columns: 24px minmax(0, 1fr) auto;
	align-items: center;
	gap: 6px;
	min-width: 0;
	min-height: 28px;
	color: var(--MI_THEME-fg);
	font-size: .8rem;

	i { color: var(--MI_THEME-accent); font-size: .76rem; }
	&:hover, &:focus-visible { color: var(--MI_THEME-accent); }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: 2px; border-radius: 6px; }
}
.voiceIdentity {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 3px 5px;
	min-width: 0;
}
.voiceName {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.voiceType {
	flex: none;
	padding: 0 5px;
	border-radius: 999px;
	background: var(--MI_THEME-buttonBg);
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: .62rem;
	font-weight: 500;
	line-height: 1.55;
	white-space: nowrap;
}
.verifiedVoice {
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	font-weight: 600;
}
.voiceFace.voiceFace {
	width: 24px;
	height: 24px;
	font-size: 11px;
	box-shadow: none;
}
.currentVoice {
	color: var(--MI_THEME-accent);
	font-weight: 600;
}
@media (max-width: 420px) {
	.castGrid {
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 10px;
	}
}
</style>
