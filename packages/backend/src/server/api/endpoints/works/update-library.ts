/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { MiWorkRating, interestStates } from '@/models/WorkRating.js';
import { lockWorkLinks } from '@/core/WorkSyncService.js';
import { workIdParam } from '@/misc/work-ratings.js';
import { journalFields, validJournal } from '@/misc/work-journal.js';

export const meta = {
	tags: ['works'],
	requireCredential: true,
	secure: true,
	prohibitMoved: true,
	limit: { duration: 60000, max: 30 },
	errors: {
		conflict: { message: 'Library entry changed or unavailable.', code: 'LIBRARY_CHANGED', id: '1fd9be30-c749-42f7-8cd1-ca5745537d69' },
		invalid: { message: 'Invalid library entry.', code: 'INVALID_JOURNAL', id: '6821d527-c4a4-470c-b6a4-aa8843b7f752' },
	},
} as const;

const day = { type: 'string', maxLength: 10 } as const;
export const paramDef = {
	type: 'object',
	properties: {
		items: {
			type: 'array', minItems: 1, maxItems: 24,
			items: {
				type: 'object', additionalProperties: false,
				properties: {
					workId: workIdParam, version: workIdParam,
					status: { type: 'string', enum: interestStates },
					startedOn: day, finishedOn: day,
					memo: { type: 'string', maxLength: 1000, pattern: '^[^\\u0000]*$' },
					showcase: { type: 'boolean' },
				},
				required: ['workId', 'version', 'status'],
			},
		},
	},
	required: ['items'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource) {
		super(meta, paramDef, async (ps, me) => db.transaction(async manager => {
			await lockWorkLinks(manager);
			const ids = ps.items.map(item => item.workId);
			if (new Set(ids).size !== ids.length) throw new ApiError(meta.errors.invalid);
			// Match the library's latest visible version across linked editions.
			const rows = await manager.query<(MiWorkRating & { primary_id: string })[]>(`
				SELECT DISTINCT ON (w.id) r.*, w.id AS primary_id FROM work_rating r
				JOIN community_work s ON s.id = r."workId" AND s.visible AND s."matchState" <> 'pending'
				JOIN community_work w ON w.id = CASE WHEN s."matchState" = 'linked' THEN s."matchId" ELSE s.id END
					AND w.visible AND w."matchState" IN ('single', 'separate')
				WHERE r."userId" = $1 AND w.id = ANY($2::uuid[]) ORDER BY w.id, r."updatedAt" DESC, r."workId"`, [me.id, ids]);
			const updatedAt = new Date();
			for (const edit of ps.items) {
				const row = rows.find(r => r.primary_id === edit.workId);
				if (!row || row.version !== edit.version) throw new ApiError(meta.errors.conflict);
				const fields = journalFields(row, edit.status, edit);
				if (!validJournal(fields) || (edit.showcase && !row.review)) throw new ApiError(meta.errors.invalid);
				const where = { userId: me.id, workId: row.workId, version: edit.version };
				if (edit.status === 'none' && !row.review && !row.score && !fields.memo) {
					if (row.status !== 'none' || !row.memo || edit.memo == null) throw new ApiError(meta.errors.invalid);
					const removed = await manager.delete(MiWorkRating, where);
					if (!removed.affected) throw new ApiError(meta.errors.conflict);
					continue;
				}
				const saved = await manager.update(MiWorkRating, where, {
					...fields, status: edit.status, showcase: edit.showcase ?? row.showcase, version: randomUUID(), updatedAt,
				});
				if (!saved.affected) throw new ApiError(meta.errors.conflict);
			}
		}));
	}
}
