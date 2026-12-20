/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { VoiceEvidence, VoiceSource } from 'misskey-js/work-voice-sources.js';
import { voicePublishers, voiceSourceFor } from 'misskey-js/work-voice-sources.js';

export const VOICE_EDITIONS = [
	'ja-JP',
	'zh-CN',
	'zh-TW-mandarin',
	'zh-TW-hokkien',
	'zh-HK-yue',
] as const;

export type VoiceEdition = typeof VOICE_EDITIONS[number];
export type VoiceVerificationSource = VoiceSource;
export type VoiceEvidenceKind = VoiceEvidence;

type VoiceVerification = {
	edition?: string;
	source?: string;
	evidence?: string;
	sourceUrl?: string;
	checkedOn?: string;
};

type VoiceActor = {
	creditType?: string;
	voiceVerifications?: VoiceVerification[];
};

type VoiceEditionTranslationKey =
	| 'voiceEditionJapaneseShort' | 'voiceEditionJapaneseFull'
	| 'voiceEditionMainlandMandarinShort' | 'voiceEditionMainlandMandarinFull'
	| 'voiceEditionTaiwanMandarinShort' | 'voiceEditionTaiwanMandarinFull'
	| 'voiceEditionTaiwanHokkienShort' | 'voiceEditionTaiwanHokkienFull'
	| 'voiceEditionHongKongCantoneseShort' | 'voiceEditionHongKongCantoneseFull';

type VoiceSourceTranslationKey = 'voiceEvidenceWikipedia' | 'voiceEvidenceBilibili';
type VoiceEvidenceKindTranslationKey =
	| 'voiceDistributor' | 'voiceStudio' | 'voiceOfficialCast'
	| 'voiceAgency' | 'voiceReport'
	| 'voiceEvidencePlatformCast'
	| 'voiceEvidenceSecondaryCompilation'
	| 'voiceEvidenceSourceNeeded';

export type VoiceEditionLocale = Record<VoiceEditionTranslationKey, string>
	& Record<VoiceSourceTranslationKey, string>
	& Record<VoiceEvidenceKindTranslationKey, string>;

export type VerifiedVoiceSource = {
	source: VoiceVerificationSource;
	evidence: VoiceEvidenceKind;
	sourceUrl: string;
	checkedOn: string;
};

export type VerifiedVoiceEdition = {
	edition: VoiceEdition;
	sources: VerifiedVoiceSource[];
};

function clean(value: unknown, limit: number) {
	return typeof value === 'string' ? Array.from(value.replaceAll(String.fromCharCode(0), '').trim()).slice(0, limit).join('') : '';
}

function isVoiceType(value: string) {
	return /^(?:CV|[\p{Script=Latin}\p{Script=Han}]{1,4}配)$/u.test(value);
}

function isVoiceEdition(value: unknown): value is VoiceEdition {
	return typeof value === 'string' && (VOICE_EDITIONS as readonly string[]).includes(value);
}

function isEvidenceKind(value: unknown): value is VoiceEvidenceKind {
	return value === 'platform-cast-list' || value === 'secondary-compilation' || value === 'source-needed' ||
		voicePublishers.some(publisher => publisher.kind === value);
}

function validDate(value: unknown): value is string {
	if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const timestamp = Date.parse(value + 'T00:00:00.000Z');
	return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

export function voiceEvidenceGroups(actor: VoiceActor, includePending = false): VerifiedVoiceEdition[] {
	const grouped = new Map<VoiceEdition, Map<string, VerifiedVoiceSource>>();
	if (!Array.isArray(actor.voiceVerifications)) return [];
	for (const item of actor.voiceVerifications) {
		if (!item || !isVoiceEdition(item.edition) || !isEvidenceKind(item.evidence) ||
			typeof item.sourceUrl !== 'string' || !validDate(item.checkedOn)) continue;
		const source = voiceSourceFor(item.edition, item.evidence, item.sourceUrl);
		if (!source || source !== item.source) continue;
		if (!includePending && item.evidence === 'source-needed') continue;
		const sources = grouped.get(item.edition) ?? new Map<string, VerifiedVoiceSource>();
		sources.set(item.source + '\n' + item.evidence + '\n' + item.sourceUrl + '\n' + item.checkedOn, {
			source,
			evidence: item.evidence,
			sourceUrl: item.sourceUrl,
			checkedOn: item.checkedOn,
		});
		grouped.set(item.edition, sources);
	}
	return VOICE_EDITIONS.flatMap(edition => {
		const sources = grouped.get(edition);
		return sources ? [{ edition, sources: [...sources.values()] }] : [];
	});
}

export function verifiedVoiceGroups(actor: VoiceActor) {
	return voiceEvidenceGroups(actor);
}

const editionTranslationKeys: Record<VoiceEdition, readonly [string, string]> = {
	'ja-JP': ['voiceEditionJapaneseFull', 'voiceEditionJapaneseShort'],
	'zh-CN': ['voiceEditionMainlandMandarinFull', 'voiceEditionMainlandMandarinShort'],
	'zh-TW-mandarin': ['voiceEditionTaiwanMandarinFull', 'voiceEditionTaiwanMandarinShort'],
	'zh-TW-hokkien': ['voiceEditionTaiwanHokkienFull', 'voiceEditionTaiwanHokkienShort'],
	'zh-HK-yue': ['voiceEditionHongKongCantoneseFull', 'voiceEditionHongKongCantoneseShort'],
};

export function voiceEditionName(edition: VoiceEdition, labels: VoiceEditionLocale, format: 'short' | 'full') {
	const keys = editionTranslationKeys[edition];
	return labels[keys[format === 'full' ? 0 : 1] as VoiceEditionTranslationKey];
}

export function voiceSourceName(source: VoiceVerificationSource, labels: VoiceEditionLocale) {
	if (source === 'wikipedia-characters') return labels.voiceEvidenceWikipedia;
	if (source === 'bilibili-mandarin') return labels.voiceEvidenceBilibili;
	return voicePublishers.find(publisher => publisher.host === source)?.name ?? source;
}

export function voiceEvidenceKindName(evidence: VoiceEvidenceKind, labels: VoiceEditionLocale) {
	if (evidence === 'agency-profile') return labels.voiceAgency;
	if (evidence === 'cast-report') return labels.voiceReport;
	if (evidence === 'distributor') return labels.voiceDistributor;
	if (evidence === 'studio') return labels.voiceStudio;
	if (evidence === 'official-cast') return labels.voiceOfficialCast;
	if (evidence === 'platform-cast-list') return labels.voiceEvidencePlatformCast;
	if (evidence === 'secondary-compilation') return labels.voiceEvidenceSecondaryCompilation;
	return labels.voiceEvidenceSourceNeeded;
}

export function voiceEditionLabels(actor: VoiceActor, labels: VoiceEditionLocale, format: 'short' | 'full' = 'short') {
	const verified = verifiedVoiceGroups(actor);
	if (verified.length) return verified.map(group => voiceEditionName(group.edition, labels, format));
	const raw = clean(actor.creditType, 16).normalize('NFKC');
	return raw && isVoiceType(raw) ? [raw] : [];
}

export function isVerifiedVoiceEdition(actor: VoiceActor) {
	return verifiedVoiceGroups(actor).length > 0;
}
