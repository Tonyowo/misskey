/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createHash } from 'node:crypto';
import { reviewedVoicePages, voicePublishers, voiceSourceFor } from 'misskey-js/work-voice-sources.js';

export const VOICE_EDITIONS = [
	'ja-JP',
	'zh-CN',
	'zh-TW-mandarin',
	'zh-TW-hokkien',
	'zh-HK-yue',
] as const;

export type VoiceEdition = typeof VOICE_EDITIONS[number];

export const VOICE_VERIFICATION_SOURCES = [
	'wikipedia-characters',
	'bilibili-mandarin',
	...voicePublishers.map(publisher => publisher.host),
] as const;

export type VoiceVerificationSource = typeof VOICE_VERIFICATION_SOURCES[number];

export const VOICE_EVIDENCE_KINDS = [
	'agency-profile',
	'cast-report',
	'distributor',
	'studio',
	'official-cast',
	'platform-cast-list',
	'secondary-compilation',
	'source-needed',
] as const;

export type VoiceEvidenceKind = typeof VOICE_EVIDENCE_KINDS[number];

export type VoiceVerification = {
	edition: VoiceEdition;
	source: VoiceVerificationSource;
	evidence: VoiceEvidenceKind;
	sourceUrl: string;
	checkedOn: string;
};

const checkedOn = '2026-12-19';
const frierenWikipedia = {
	source: 'wikipedia-characters',
	evidence: 'secondary-compilation',
	sourceUrl: 'https://zh.wikipedia.org/wiki/葬送的芙莉蓮角色列表',
	checkedOn,
} as const;
const bilibili = {
	source: 'bilibili-mandarin',
	evidence: 'platform-cast-list',
	sourceUrl: 'https://www.bilibili.com/bangumi/media/md26650111',
	checkedOn,
} as const;
const chihiroWikipedia = {
	source: 'wikipedia-characters',
	evidence: 'secondary-compilation',
	sourceUrl: 'https://zh.wikipedia.org/wiki/千与千寻',
	checkedOn,
} as const;
const howlWikipedia = {
	source: 'wikipedia-characters',
	// The voice-cast section of this article is marked as unreferenced. Keep the
	// rows visible as research leads, without presenting them as verified facts.
	evidence: 'source-needed',
	sourceUrl: 'https://zh.wikipedia.org/wiki/哈尔的移动城堡',
	checkedOn,
} as const;

type VoiceProvenance = Pick<VoiceVerification, 'source' | 'evidence' | 'sourceUrl' | 'checkedOn'>;

type CuratedRecord = {
	role: number;
	actor: number;
	editions: readonly VoiceEdition[];
	basis?: 'official-cast' | 'agency-profile' | 'cast-report';
};

// These mappings are deliberately scoped to one work, character and actor.
// An actor's nationality or a nearby generic label cannot prove which edition
// they voiced. The same actor can also participate in more than one edition.
//
// Wikipedia is a manually read secondary source. Bilibili is the mainland
// Mandarin edition's public cast page; stage names are matched to the Bangumi
// person IDs through the same list's linked names and aliases. A blank source
// cell, a merged cell with ambiguous meaning and an unsupported edition are
// never inferred as a relation.
const verifications = new Map<string, VoiceVerification[]>();

function register(subjectId: string, records: readonly CuratedRecord[], evidence: Record<VoiceEdition, readonly VoiceProvenance[]>) {
	for (const record of records) {
		const key = `${subjectId}:${record.role}:${record.actor}`;
		if (verifications.has(key)) throw new Error(`Duplicate voice verification record for ${key}`);
		if (record.editions.length === 0) throw new Error(`Missing voice edition for ${key}`);
		const items = record.editions.flatMap(edition => {
			if (record.basis) {
				const page = reviewedVoicePages.find(row => row.subject === subjectId && row.edition === edition && row.evidence === record.basis);
				const source = page && voiceSourceFor(edition, page.evidence, page.sourceUrl, subjectId, record.actor);
				if (!source || !page) throw new Error(`Unmatched cast source for ${key}`);
				return [{ edition, source, evidence: page.evidence, sourceUrl: page.sourceUrl, checkedOn }];
			}
			const sources = evidence[edition];
			if (sources.length === 0) throw new Error(`Missing ${edition} voice verification evidence for ${key}`);
			return sources.map(source => ({
				edition,
				...source,
			}));
		});
		verifications.set(key, items);
	}
}

register('400602', [
	// Frieren
	{ role: 86246, actor: 7575, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 86246, actor: 40218, editions: ['zh-CN'] },
	{ role: 86246, actor: 79171, editions: ['zh-TW-mandarin'] },
	// Fern
	{ role: 86247, actor: 31136, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 86247, actor: 39785, editions: ['zh-CN'] },
	{ role: 86247, actor: 79118, editions: ['zh-TW-mandarin'] },
	// Himmel
	{ role: 88208, actor: 4950, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 88208, actor: 39913, editions: ['zh-CN'] },
	{ role: 88208, actor: 79187, editions: ['zh-TW-mandarin'] },
	// Flamme
	{ role: 89180, actor: 3873, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 89180, actor: 40460, editions: ['zh-CN'] },
	{ role: 89180, actor: 72254, editions: ['zh-TW-mandarin'] },
	// Aura: Mandarin and Hokkien editions use the same voice actor.
	{ role: 89181, actor: 5228, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 89181, actor: 39266, editions: ['zh-CN'] },
	{ role: 89181, actor: 78953, editions: ['zh-TW-mandarin', 'zh-TW-hokkien'] },
	// Stark and his child performance
	{ role: 89182, actor: 32265, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 89182, actor: 20001, editions: ['ja-JP'] },
	{ role: 89182, actor: 39751, editions: ['zh-CN'] },
	{ role: 89182, actor: 79178, editions: ['zh-TW-mandarin'] },
	// Heiter
	{ role: 89183, actor: 4658, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 89183, actor: 39940, editions: ['zh-CN'] },
	{ role: 89183, actor: 79103, editions: ['zh-TW-mandarin'] },
	// Eisen
	{ role: 89184, actor: 4920, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 89184, actor: 39939, editions: ['zh-CN'] },
	{ role: 89184, actor: 78978, editions: ['zh-TW-mandarin'] },
	// Sein and his child performance
	{ role: 89185, actor: 4724, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 89185, actor: 30751, editions: ['ja-JP'] },
	{ role: 89185, actor: 39898, editions: ['zh-CN'] },
	{ role: 89185, actor: 78978, editions: ['zh-TW-mandarin'] },
	// Count Granat: Mandarin and Hokkien editions use the same voice actor.
	{ role: 137326, actor: 4951, editions: ['ja-JP'], basis: 'agency-profile' },
	{ role: 137326, actor: 40461, editions: ['zh-CN'] },
	{ role: 137326, actor: 78972, editions: ['zh-TW-mandarin', 'zh-TW-hokkien'] },
], {
	'ja-JP': [frierenWikipedia],
	'zh-CN': [bilibili, frierenWikipedia],
	'zh-TW-mandarin': [frierenWikipedia],
	'zh-TW-hokkien': [frierenWikipedia],
	'zh-HK-yue': [frierenWikipedia],
});

register('311', [
	// Spirited Away. The source table labels its regional columns JPN, TWN,
	// HKG and CHNML. Only rows whose named actor also exists on the adopted
	// Bangumi character record are mapped; the English edition is unsupported.
	// Haku
	{ role: 8258, actor: 4258, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 8258, actor: 45735, editions: ['zh-CN'], basis: 'cast-report' },
	{ role: 8258, actor: 78925, editions: ['zh-TW-mandarin'] },
	{ role: 8258, actor: 17363, editions: ['zh-HK-yue'] },
	// Kamaji
	{ role: 8259, actor: 4530, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 8259, actor: 45739, editions: ['zh-CN'], basis: 'cast-report' },
	{ role: 8259, actor: 79166, editions: ['zh-TW-mandarin'] },
	// Lin
	{ role: 8260, actor: 4529, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 8260, actor: 17324, editions: ['zh-CN'] },
	{ role: 8260, actor: 78967, editions: ['zh-TW-mandarin'] },
	// Chihiro
	{ role: 13299, actor: 26940, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 13299, actor: 33011, editions: ['zh-CN'], basis: 'cast-report' },
	{ role: 13299, actor: 78920, editions: ['zh-TW-mandarin'] },
	// Chihiro's mother
	{ role: 42557, actor: 24067, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 42557, actor: 7280, editions: ['zh-CN'] },
	{ role: 42557, actor: 79114, editions: ['zh-TW-mandarin'] },
	// Chihiro's father
	{ role: 116096, actor: 21850, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 116096, actor: 50692, editions: ['zh-CN'] },
	{ role: 116096, actor: 58219, editions: ['zh-TW-mandarin'] },
	{ role: 116096, actor: 95444, editions: ['zh-HK-yue'] },
	// Boh. The source's Taiwan actor conflicts with the adopted Bangumi row,
	// so only the explicit Japanese column is retained.
	{ role: 70724, actor: 10972, editions: ['ja-JP'], basis: 'official-cast' },
	// No-Face. The source uses one merged cell across JPN, TWN and HKG for
	// Nakamura; that cannot prove separate regional versions. Only his explicit
	// Japanese column and the separately named mainland actor are registered.
	{ role: 110488, actor: 5583, editions: ['ja-JP'], basis: 'agency-profile' },
	{ role: 110488, actor: 45736, editions: ['zh-CN'], basis: 'cast-report' },
	// Foreground frog
	{ role: 133409, actor: 6102, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 133409, actor: 79119, editions: ['zh-TW-mandarin'] },
	// Zeniba and Yubaba are separate characters even though they share actors.
	{ role: 110489, actor: 15626, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 110489, actor: 19668, editions: ['zh-CN'], basis: 'cast-report' },
	{ role: 110489, actor: 45738, editions: ['zh-TW-mandarin'] },
	{ role: 110490, actor: 15626, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 110490, actor: 19668, editions: ['zh-CN'], basis: 'cast-report' },
	{ role: 110490, actor: 45738, editions: ['zh-TW-mandarin'] },
], {
	'ja-JP': [chihiroWikipedia],
	'zh-CN': [chihiroWikipedia],
	'zh-TW-mandarin': [chihiroWikipedia],
	'zh-TW-hokkien': [],
	'zh-HK-yue': [chihiroWikipedia],
});

register('312', [
	// Howl's Moving Castle. The source column headings are JPN, TWN, HKG,
	// CHNML and USA. Only actor names that also exist on the adopted Bangumi
	// character row are mapped. Regional actors absent from that row, and rows
	// with unresolved identity or performance context, remain unverified.
	// Howl
	{ role: 5087, actor: 4505, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 5087, actor: 82896, editions: ['zh-CN'], basis: 'cast-report' },
	{ role: 5087, actor: 78964, editions: ['zh-TW-mandarin'] },
	// Sophie. Another Taiwanese performer is limited to the aged Sophie and is
	// intentionally omitted until the interface can preserve that qualifier.
	{ role: 8267, actor: 4504, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 8267, actor: 38391, editions: ['zh-CN'] },
	{ role: 8267, actor: 78967, editions: ['zh-TW-mandarin'] },
	// Witch of the Waste
	{ role: 156923, actor: 83378, editions: ['zh-CN'], basis: 'cast-report' },
	{ role: 156923, actor: 63788, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 156923, actor: 79615, editions: ['zh-CN'] },
	{ role: 156923, actor: 7713, editions: ['zh-TW-mandarin'] },
	// Calcifer
	{ role: 156924, actor: 83381, editions: ['zh-CN'], basis: 'cast-report' },
	{ role: 156924, actor: 63789, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 156924, actor: 29640, editions: ['zh-CN'] },
	{ role: 156924, actor: 78964, editions: ['zh-TW-mandarin'] },
	// Markl
	{ role: 156925, actor: 83383, editions: ['zh-CN'], basis: 'cast-report' },
	{ role: 156925, actor: 10972, editions: ['ja-JP'], basis: 'official-cast' },
	// Prince Turnip. The 2024 theatrical release has a separate mainland cast.
	{ role: 156931, actor: 77209, editions: ['zh-CN'], basis: 'cast-report' },
	{ role: 156931, actor: 6102, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 156931, actor: 72269, editions: ['zh-TW-mandarin'] },
	// King
	{ role: 156932, actor: 83382, editions: ['zh-CN'], basis: 'cast-report' },
	{ role: 156932, actor: 3832, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 156932, actor: 79608, editions: ['zh-CN'] },
	{ role: 156932, actor: 79110, editions: ['zh-TW-mandarin'] },
	// Heen
	{ role: 156933, actor: 69908, editions: ['ja-JP'], basis: 'official-cast' },
	// Suliman
	{ role: 156934, actor: 69906, editions: ['ja-JP'], basis: 'official-cast' },
	{ role: 156934, actor: 79114, editions: ['zh-TW-mandarin'] },
], {
	'ja-JP': [howlWikipedia],
	'zh-CN': [howlWikipedia],
	'zh-TW-mandarin': [howlWikipedia],
	'zh-TW-hokkien': [],
	'zh-HK-yue': [],
});

export function voiceVerificationsFor(subjectId: string, roleId: number, actorId: number) {
	return verifications.get(`${subjectId}:${roleId}:${actorId}`) ?? [];
}

export type VoiceReviews = Record<string, VoiceVerification[]>;

export function voiceRevision(revision: string, cast: unknown, reviews: VoiceReviews | null, version: number) {
	return createHash('sha256').update(JSON.stringify([revision, cast, reviews, version])).digest('hex');
}

export function reviewEvidence(item: Pick<VoiceVerification, 'edition' | 'evidence' | 'sourceUrl'>, subject?: string, actor?: number): VoiceVerification | null {
	const { edition, evidence, sourceUrl } = item;
	const source = voiceSourceFor(edition, evidence, sourceUrl, subject, actor);
	if (!source) return null;
	return { edition, evidence, sourceUrl, source, checkedOn: new Date().toISOString().slice(0, 10) };
}
