/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { excludedAccounts, shanghaiDay } from '@/misc/community-pulse.js';
import { Endpoint } from '@/server/api/endpoint-base.js';

export const meta = {
	tags: ['account'], requireCredential: true, secure: true,
	limit: { duration: 60000, max: 30 },
} as const;

const count = { type: 'integer', minimum: 0, maximum: 100, default: 0 } as const;
export const paramDef = {
	type: 'object',
	properties: {
		read: { type: 'boolean', default: false },
		impressions: count, overlaps: count, hides: count, reports: count,
		authors: { type: 'integer', minimum: 0, maximum: 20, default: 0 },
	},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource) {
		super(meta, paramDef, async (ps, me) => {
			if (me.isBot || me.isSuspended || excludedAccounts().includes(me.id)) return;
			// Clamp client counters to observed volume. Never accept another account or date.
			await db.query(`
				INSERT INTO community_pulse AS p ("userId", day, read, impressions, "overlaps", hides, reports, batches, authors)
				VALUES ($1, $2, $3, $4::int, LEAST($4::int, $5::int), LEAST($4::int, $6::int), LEAST($4::int, $7::int), CASE WHEN $4 >= 20 THEN $8::int ELSE 0 END, CASE WHEN $4 >= 20 THEN $9::int ELSE 0 END)
				ON CONFLICT ("userId", day) DO UPDATE SET
				read = p.read OR EXCLUDED.read,
				impressions = LEAST(5000, p.impressions + $4),
				"overlaps" = LEAST(p.impressions + $4, 5000, p."overlaps" + $5),
				hides = LEAST(p.impressions + $4, 5000, p.hides + $6),
				reports = LEAST(p.impressions + $4, 5000, p.reports + $7),
				batches = p.batches + CASE WHEN (p.batches + 1) * 20 <= LEAST(5000, p.impressions + $4) THEN $8 ELSE 0 END,
				authors = p.authors + CASE WHEN (p.batches + 1) * 20 <= LEAST(5000, p.impressions + $4) THEN $9 ELSE 0 END
				WHERE p.impressions < 5000 OR EXCLUDED.read
			`, [me.id, shanghaiDay(Date.now()), ps.read, ps.impressions, ps.overlaps, ps.hides, ps.reports, Number(ps.authors > 0), ps.authors]);
		});
	}
}
