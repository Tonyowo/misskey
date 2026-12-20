/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { MiCommunityWorkVoiceHistory } from '@/models/CommunityWorkVoiceHistory.js';
import { MiMeta } from '@/models/Meta.js';
import { MiCommunityWork, workFields } from '@/models/CommunityWork.js';
import { VOICE_EDITIONS, VOICE_EVIDENCE_KINDS, reviewEvidence, voiceVerificationsFor, voiceRevision, type VoiceVerification } from '@/misc/work-voice-verifications.js';
import { workRevision, workSearchText } from '@/misc/community-works.js';
import { WorkSyncService, lockWorkLinks, publicCategory, recheckLinks } from '@/core/WorkSyncService.js';
import { ApiError } from '@/server/api/error.js';

export const meta = {
	tags: ['works'],
	requireCredential: true,
	requireAdmin: true,
	kind: 'write:admin:meta',
	errors: {
		conflict: {
			message: 'Work changed or unavailable.',
			code: 'WORK_CHANGED',
			id: '4d072658-7654-48b4-b75d-e6b68fdab557',
		},
		invalid: {
			message: 'Invalid work metadata.',
			code: 'INVALID_WORK_METADATA',
			id: '973f77e8-3f21-4458-aa80-432875ea142b',
		},
		sourceUnavailable: {
			message: 'Could not check the work source.',
			code: 'WORK_SOURCE_UNAVAILABLE',
			id: '35490822-eaa0-467e-8e4e-8be1f298b4cf',
		},
		blocked: {
			message: 'Work restricted by source or category.',
			code: 'WORK_RESTRICTED',
			id: '73d7beb7-c9b9-403f-8115-f16990ef2ffe',
		},
	},
} as const;

const text = { type: 'string', pattern: '^[^\\u0000]*$' } as const;
const number = { type: 'integer', minimum: 0, maximum: 9999 } as const;

export const paramDef = {
	type: 'object',
	properties: {
		workId: { type: 'string', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' },
		revision: { type: 'string', pattern: '^[0-9a-f]{64}$' },
		hidden: { type: 'boolean' },
		voice: {
			type: 'object', additionalProperties: false,
			properties: {
				roleId: { type: 'integer', minimum: 1 },
				actorId: { type: 'integer', minimum: 1 },
				reset: { type: 'boolean' },
				castChecked: { type: 'boolean' },
				rollbackOf: { type: 'integer', minimum: 1, maximum: 2147483647 },
				items: {
					type: 'array', maxItems: 15, uniqueItems: true,
					items: {
						type: 'object', additionalProperties: false,
						properties: {
							edition: { type: 'string', enum: VOICE_EDITIONS },
							evidence: { type: 'string', enum: VOICE_EVIDENCE_KINDS },
							sourceUrl: { ...text, maxLength: 500 },
						},
						required: ['edition', 'evidence', 'sourceUrl'],
					},
				},
			},
			required: ['roleId', 'actorId', 'items', 'reset'],
		},
		edit: {
			type: 'object', additionalProperties: false,
			properties: {
				title: { ...text, minLength: 1, maxLength: 120 },
				aliases: { ...text, maxLength: 240 },
				mediaInfo: { ...text, maxLength: 320 },
				cover: { ...text, maxLength: 1024 },
				description: { ...text, maxLength: 1200 },
				year: number,
				total: number,
				lockedFields: { type: 'array', uniqueItems: true, maxItems: workFields.length, items: { type: 'string', enum: workFields } },
			},
			required: ['title', 'aliases', 'cover', 'description', 'year', 'total', 'lockedFields'],
		},
	},
	required: ['workId', 'revision'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.db) private db: DataSource,
		private sync: WorkSyncService,
	) {
		super(meta, paramDef, async (ps, me) => {
			if ([ps.hidden, ps.edit, ps.voice].filter(value => value != null).length !== 1) throw new ApiError(meta.errors.invalid);
			// Do not hold a row or catalogue lock while waiting for an external provider.
			if (ps.hidden === false) {
				const entry = await this.db.manager.findOneBy(MiCommunityWork, { id: ps.workId, adminHidden: true });
				if (!entry?.sourceUrl) throw new ApiError(meta.errors.conflict);
				const allowed = await this.sync.canRestore(entry.sourceUrl).catch(() => {
					throw new ApiError(meta.errors.sourceUnavailable);
				});
				if (!allowed) throw new ApiError(meta.errors.blocked);
			}
			await this.db.transaction(async manager => {
				const config = await manager.findOneOrFail(MiMeta, { where: {}, order: { id: 'DESC' }, lock: { mode: 'pessimistic_read' } });
				await lockWorkLinks(manager);
				const repo = manager.getRepository(MiCommunityWork);
				const work = await repo.createQueryBuilder('w')
					.addSelect(['w.adminHidden', 'w.lockedFields', 'w.sourceBlocked', 'w.visible', 'w.matchId', 'w.matchState'])
					.addSelect(ps.voice ? ['w.castData', 'w.voiceReviews', 'w.voiceVersion'] : [])
					.where({ id: ps.workId }).setLock('pessimistic_write').getOne();
				if (!work?.sourceUrl) throw new ApiError(meta.errors.conflict);
				const revision = workRevision(work);
				if (ps.voice) {
					if (voiceRevision(revision, work.castData, work.voiceReviews, work.voiceVersion) !== ps.revision) throw new ApiError(meta.errors.conflict);
					const subject = /^https:\/\/bgm\.tv\/subject\/([1-9]\d*)$/.exec(work.sourceUrl)?.[1];
					const { roleId, actorId, reset, items, rollbackOf } = ps.voice;
					if (!subject || work.category !== 'anime' || !work.visible || work.adminHidden || work.sourceBlocked ||
						!work.castData?.some(role => role.id === roleId && role.actors.some(actor => actor.id === actorId)) ||
						(reset && items.length) || (rollbackOf && (reset || items.length))) throw new ApiError(meta.errors.invalid);
					const key = `${subject}:${roleId}:${actorId}`;
					const reviews = { ...work.voiceReviews };
					const history = manager.getRepository(MiCommunityWorkVoiceHistory);
					const snapshot = () => ({
						manual: reviews[key] != null,
						items: reviews[key] ?? voiceVerificationsFor(subject, roleId, actorId),
					});
					const before = snapshot();
					const records: VoiceVerification[] = [];
					for (const item of items) {
						const record = reviewEvidence(item, subject, actorId);
						if (!record || records.some(row => row.edition === record.edition && row.sourceUrl === record.sourceUrl)) throw new ApiError(meta.errors.invalid);
						if (record.source !== 'wikipedia-characters' && record.source !== 'bilibili-mandarin' && !ps.voice.castChecked) {
							throw new ApiError(meta.errors.invalid);
						}
						records.push(record);
					}
					if (rollbackOf) {
						const target = await history.findOneBy({ workId: work.id, key, version: rollbackOf });
						if (!target) throw new ApiError(meta.errors.invalid);
						if (target.before.manual) reviews[key] = target.before.items;
						else delete reviews[key];
					} else if (reset) {
						delete reviews[key];
					} else {
						reviews[key] = records;
					}
					const version = work.voiceVersion + 1;
					await history.insert({
						workId: work.id, version, key, editorId: me.id, username: me.username,
						createdAt: new Date(), before, after: snapshot(), rollbackOf: rollbackOf ?? null,
					});
					await repo.update(work.id, { voiceVersion: version, voiceReviews: Object.keys(reviews).length ? reviews : null });
					return;
				}
				if (revision !== ps.revision) throw new ApiError(meta.errors.conflict);
				if (ps.hidden != null) {
					if (!ps.hidden && (work.sourceBlocked || !publicCategory(config, work.category))) throw new ApiError(meta.errors.blocked);
					if (!ps.hidden && work.matchState === 'linked' && (!work.matchId || !await repo.existsBy({
						id: work.matchId, matchState: In(['single', 'separate']), visible: true,
					}))) throw new ApiError(meta.errors.blocked);
					await repo.update(work.id, { adminHidden: ps.hidden, visible: !ps.hidden });
					return;
				}
				const edit = ps.edit!;
				const title = edit.title.trim();
				const aliases = edit.aliases.trim();
				const cover = edit.cover.trim();
				if (!title || (edit.total && edit.total < work.episodes)) throw new ApiError(meta.errors.invalid);
				if (cover) {
					if (!URL.canParse(cover)) throw new ApiError(meta.errors.invalid);
					const url = new URL(cover);
					if (url.protocol !== 'https:' || url.username || url.password) throw new ApiError(meta.errors.invalid);
				}
				const fields = { title, aliases, mediaInfo: edit.mediaInfo?.trim() ?? work.mediaInfo, cover, description: edit.description.trim(), year: edit.year, total: edit.total };
				const lockedFields = workFields.filter(key => (key === 'mediaInfo' && edit.mediaInfo == null && work.lockedFields.includes(key)) || edit.lockedFields.includes(key) || fields[key] !== work[key]);
				await repo.update(work.id, {
					...fields, lockedFields, searchText: workSearchText({ ...work, ...fields }),
				});
				await recheckLinks(manager, work.id);
			});
		});
	}
}
