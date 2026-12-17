/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { MiMeta } from '@/models/Meta.js';
import { MiCommunityWork, workFields } from '@/models/CommunityWork.js';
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
		super(meta, paramDef, async (ps) => {
			if ((ps.hidden == null) === (ps.edit == null)) throw new ApiError(meta.errors.invalid);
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
					.where({ id: ps.workId }).setLock('pessimistic_write').getOne();
				if (!work?.sourceUrl || workRevision(work) !== ps.revision) throw new ApiError(meta.errors.conflict);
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
