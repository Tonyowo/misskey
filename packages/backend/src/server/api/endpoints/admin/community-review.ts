/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { monday, shanghaiDay, weekMs } from '@/misc/community-pulse.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';

export const meta = {
	tags: ['admin'], requireCredential: true, requireModerator: true, secure: true,
	errors: {
		conflict: { message: 'Invalid or stale review.', code: 'REVIEW_CONFLICT', id: '6826064c-71aa-4434-8760-2c596bbbd18f' },
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		week: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
		minutes: { type: 'integer', minimum: 0, maximum: 1000000 },
		sampled: { type: 'integer', minimum: 0, maximum: 100000 },
		valid: { type: 'integer', minimum: 0, maximum: 100000 },
		memo: { type: 'string', minLength: 1, maxLength: 500 },
		decision: { type: 'string', enum: ['observe', 'keep', 'adjust', 'pause'] },
		revision: { type: 'integer', minimum: 0 },
	},
	required: ['week', 'minutes', 'sampled', 'valid', 'decision', 'memo', 'revision'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource) {
		super(meta, paramDef, async (ps, me) => {
			const week = monday(Date.now());
			if (ps.valid > ps.sampled || !ps.memo.trim() || !Array.from({ length: 9 }, (_, i) => shanghaiDay(week - i * weekMs)).includes(ps.week)) {
				throw new ApiError(meta.errors.conflict);
			}
			const rows = await db.query(`
				INSERT INTO community_review AS r (week, minutes, sampled, valid, decision, memo, revision)
				SELECT $1::date, $2, $3, $4, $5, $6, 1 WHERE $7::int = 0 OR EXISTS (SELECT 1 FROM community_review WHERE week = $1)
				ON CONFLICT (week) DO UPDATE SET minutes = $2, sampled = $3, valid = $4, decision = $5, memo = $6, revision = r.revision + 1
				WHERE r.revision = $7 RETURNING revision
			`, [ps.week, ps.minutes, ps.sampled, ps.valid, ps.decision, ps.memo.trim(), ps.revision]);
			if (!rows.length) throw new ApiError(meta.errors.conflict);
		});
	}
}
