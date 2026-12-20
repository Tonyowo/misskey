<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div v-if="evidenceGroups.length || (showRawSources && rawSources.length)" :class="[$style.source, { [$style.compact]: compact }]">
	<template v-if="evidenceGroups.length">
		<div v-if="compact" :class="$style.verifiedCompact">
			<p>
				<i class="ti ti-info-circle" aria-hidden="true"></i>
				<span :class="$style.sourceLabel">{{ kp.voiceEditionEvidence }}：</span>
				<template v-for="(item, index) in compactSources" :key="item.url + item.evidence">
					<span v-if="index" aria-hidden="true"> · </span>
					<span :class="$style.sourceItem">
						<a :href="item.url" target="_blank" rel="noopener noreferrer">{{ item.label }} <i class="ti ti-external-link" aria-hidden="true"></i></a>
						<small :class="$style.evidenceKind" :data-evidence="item.evidence">{{ item.kind }}</small>
					</span>
				</template>
			</p>
			<time v-if="verificationCheckedOn" :datetime="verificationCheckedOn">{{ fmt.voiceEvidenceChecked({ date: formatDate(verificationCheckedOn) }) }}</time>
		</div>
		<div v-else :class="$style.verificationList">
			<p :class="$style.verificationHeading">
				<i class="ti ti-info-circle" aria-hidden="true"></i>
				{{ kp.voiceEditionEvidence }}
			</p>
			<p v-for="group in evidenceGroups" :key="group.edition">
				<strong v-if="group.hasEvidence">{{ voiceEditionName(group.edition, kp, 'full') }}</strong>
				<span v-else>{{ voiceEditionName(group.edition, kp, 'full') }}</span>
				<span aria-hidden="true"> · </span>
				<template v-for="(item, index) in group.sources" :key="item.url + item.evidence">
					<span v-if="index" aria-hidden="true"> · </span>
					<span :class="$style.sourceItem">
						<span v-if="group.multipleActors">{{ [...item.names].join(' / ') }}</span>
						<a :href="item.url" target="_blank" rel="noopener noreferrer">{{ item.label }} <i class="ti ti-external-link" aria-hidden="true"></i></a>
						<small :class="$style.evidenceKind" :data-evidence="item.evidence">{{ item.kind }}</small>
					</span>
				</template>
				<span aria-hidden="true"> · </span>
				<time :datetime="group.checkedOn">{{ fmt.voiceEvidenceChecked({ date: formatDate(group.checkedOn) }) }}</time>
			</p>
		</div>
	</template>
	<template v-if="showRawSources && rawSources.length">
		<p v-for="item in rawSources" :key="item.url" :class="$style.rawLine">
			<span :class="$style.sourceRef">
				<i class="ti ti-info-circle" aria-hidden="true"></i>
				<span :class="$style.sourceLabel">{{ kp.voiceSourceLabel }}：</span>
				<span v-if="!compact">{{ item.types.join(' / ') }} · </span>
				<a :href="item.url" target="_blank" rel="noopener noreferrer">{{ kp.voiceSourceLink }} <i class="ti ti-external-link" aria-hidden="true"></i></a>
			</span>
			<span v-if="item.fetchedAt" :class="$style.readAt">
				<time :datetime="item.fetchedAt">{{ fmt.voiceSourceRead({ date: formatDate(item.fetchedAt) }) }}</time>
			</span>
		</p>
	</template>
	<small v-if="!compact">{{ evidenceGroups.length ? kp.voiceEditionHint : kp.voiceSourceHint }}</small>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { versatileLang } from '@@/js/intl-const.js';
import { i18n } from '@/i18n.js';
import {
	VOICE_EDITIONS,
	voiceEvidenceGroups,
	voiceEvidenceKindName,
	voiceEditionName,
	voiceSourceName,
} from './kuping-voice.js';
import type { VoiceEdition, VoiceEvidenceKind, VoiceVerificationSource } from './kuping-voice.js';

type CreditActor = {
	name?: string;
	creditType?: string;
	creditSource?: string;
	creditFetchedAt?: string;
	voiceVerifications?: {
		edition?: string;
		source?: string;
		evidence?: string;
		sourceUrl?: string;
		checkedOn?: string;
	}[];
};

const props = defineProps<{ actors: readonly CreditActor[]; compact?: boolean }>();
const kp = i18n.ts._kuping;
const fmt = i18n.tsx._kuping;
const dateFormat = new Intl.DateTimeFormat(versatileLang, {
	year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC',
});
const rawSourcePattern = /^https:\/\/bgm\.tv\/subject\/[1-9]\d*\/characters$/;
const voiceTypePattern = /^(?:CV|[\p{Script=Latin}\p{Script=Han}]{1,4}配)$/u;

function clean(value: unknown, limit: number) {
	return typeof value === 'string' ? Array.from(value.replaceAll(String.fromCharCode(0), '').trim()).slice(0, limit).join('') : '';
}

function cleanFetchedAt(value: unknown) {
	if (typeof value !== 'string') return undefined;
	const timestamp = Date.parse(value);
	return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value ? value : undefined;
}

const evidenceGroups = computed(() => {
	const grouped = new Map<VoiceEdition, Map<string, {
		names: Set<string>;
		source: VoiceVerificationSource;
		evidence: VoiceEvidenceKind;
		label: string;
		kind: string;
		url: string;
		checkedOn: string;
	}>>();
	for (const actor of props.actors) {
		for (const edition of voiceEvidenceGroups(actor, true)) {
			const sources = grouped.get(edition.edition) ?? new Map();
			for (const source of edition.sources) {
				const key = source.source + '\n' + source.evidence + '\n' + source.sourceUrl;
				const current = sources.get(key);
				const names = current?.names ?? new Set<string>();
				if (actor.name) names.add(actor.name);
				if (!current || source.checkedOn > current.checkedOn) {
					sources.set(key, {
						names,
						source: source.source,
						evidence: source.evidence,
						label: voiceSourceName(source.source, kp),
						kind: voiceEvidenceKindName(source.evidence, kp),
						url: source.sourceUrl,
						checkedOn: source.checkedOn,
					});
				}
			}
			grouped.set(edition.edition, sources);
		}
	}
	return VOICE_EDITIONS.flatMap(edition => {
		const sources = grouped.get(edition);
		if (!sources) return [];
		const items = [...sources.values()].sort((a, b) =>
			a.label.localeCompare(b.label) || a.kind.localeCompare(b.kind));
		return [{
			edition,
			multipleActors: new Set(items.flatMap(item => [...item.names])).size > 1,
			hasEvidence: items.some(item => item.evidence !== 'source-needed'),
			sources: items,
			checkedOn: items.map(item => item.checkedOn).sort().at(-1)!,
		}];
	});
});

const compactSources = computed(() => {
	const items = new Map<string, { url: string; label: string; evidence: VoiceEvidenceKind; kind: string }>();
	for (const edition of evidenceGroups.value) {
		for (const source of edition.sources) {
			items.set(source.url + '\n' + source.evidence, {
				url: source.url,
				label: source.label,
				evidence: source.evidence,
				kind: source.kind,
			});
		}
	}
	return [...items.values()].sort((a, b) => a.label.localeCompare(b.label));
});

const verificationCheckedOn = computed(() => {
	return evidenceGroups.value.map(item => item.checkedOn).sort().at(-1);
});

const rawSources = computed(() => {
	const grouped = new Map<string, { types: Set<string>; fetchedAt?: string }>();
	for (const actor of props.actors) {
		const type = clean(actor.creditType, 16).normalize('NFKC');
		if (!voiceTypePattern.test(type) || !actor.creditSource || !rawSourcePattern.test(actor.creditSource)) continue;
		const fetchedAt = cleanFetchedAt(actor.creditFetchedAt);
		const current = grouped.get(actor.creditSource) ?? { types: new Set<string>() };
		current.types.add(type);
		if (fetchedAt && (!current.fetchedAt || fetchedAt > current.fetchedAt)) current.fetchedAt = fetchedAt;
		grouped.set(actor.creditSource, current);
	}
	return [...grouped].map(([url, item]) => ({
		url,
		types: [...item.types].sort(),
		fetchedAt: item.fetchedAt,
	}));
});

const showRawSources = computed(() => !props.compact || !evidenceGroups.value.some(group => group.hasEvidence));

function formatDate(value: string) {
	return dateFormat.format(new Date(value + (value.length === 10 ? 'T00:00:00.000Z' : '')));
}
</script>

<style lang="scss" module>
.source {
	margin-top: 8px;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: .72rem;
	line-height: 1.55;

	p { margin: 0; }
	.sourceRef { display: inline-flex; flex-wrap: wrap; align-items: baseline; }
	.sourceItem { max-width: 100%; overflow-wrap: anywhere; display: inline-flex; flex-wrap: wrap; align-items: baseline; gap: 3px; }
	.evidenceKind {
		display: inline-block;
		padding: 0 5px;
		border: 1px solid var(--MI_THEME-divider);
		border-radius: 999px;
		background: var(--MI_THEME-buttonBg);
		color: var(--MI_THEME-fgTransparentWeak);
		font-size: .9em;
		font-weight: 600;
		line-height: 1.45;
		overflow-wrap: anywhere;
		&[data-evidence='distributor'],
		&[data-evidence='studio'],
		&[data-evidence='official-cast'],
		&[data-evidence='platform-cast-list'] {
			border-color: var(--MI_THEME-accent);
			color: var(--MI_THEME-accent);
		}
		&[data-evidence='source-needed'] {
			border-color: var(--MI_THEME-warn);
			color: var(--MI_THEME-warnText, var(--MI_THEME-warn));
		}
	}
	.readAt { margin-inline-start: .35em; white-space: nowrap; }
	a {
		color: var(--MI_THEME-accent);
		font-weight: 600;
		&:hover, &:focus-visible { text-decoration: underline; }
	}
	p i { margin-inline-end: 2px; }
	p a i { margin-inline-start: 1px; font-size: .8em; }
	small {
		display: block;
		margin-top: 2px;
		color: var(--MI_THEME-fgTransparentWeak);
		font-size: .94em;
	}
}
.verificationList {
	margin-bottom: 2px;

	p { color: var(--MI_THEME-fg); }
	strong { color: var(--MI_THEME-accent); }
	time { white-space: nowrap; }
}
.verificationList .verificationHeading {
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: .94em;
}
.verifiedCompact {
	color: var(--MI_THEME-fg);

	p {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 3px;
	}
	> time {
		display: block;
		margin-top: 1px;
		white-space: nowrap;
	}
}
.compact {
	margin-top: 6px;
	font-size: .64rem;
	line-height: 1.45;

	.sourceLabel { display: none; }
	.readAt { margin-inline-start: 0; }
	.rawLine {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
	}
}
</style>
