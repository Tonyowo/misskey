/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { MiWorkSubtitle } from '@/models/WorkSubtitle.js';
import { workIdParam } from '@/misc/work-ratings.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';

const text = { type: 'string', optional: false, nullable: false } as const;
const number = { type: 'integer', optional: false, nullable: false } as const;

export const meta = {
	tags: ['works'],
	requireCredential: true,
	secure: true,
	limit: { duration: 60000, max: 120 },
	res: {
		type: 'array', items: {
			type: 'object', properties: {
				id: text, revision: text, state: text, updatedAt: text,
				language: text, format: text, source: text, latest: number,
				work: { type: 'object', optional: false, nullable: false, properties: {
					id: text, title: text, cover: text, year: number, total: number,
				} },
				user: { type: 'object', ref: 'UserLite', optional: false, nullable: false },
				entries: { type: 'array', optional: false, nullable: false, items: {
					type: 'object', properties: { episode: number, version: text, url: text, note: text, date: text },
				} },
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		id: workIdParam, workId: workIdParam, mine: { type: 'boolean' },
		state: { type: 'string', enum: ['public', 'draft', 'hidden'] },
		offset: { type: 'integer', minimum: 0, maximum: 100000, default: 0 },
	},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource, users: UserEntityService) {
		super(meta, paramDef, async (ps, me) => {
			if (!ps.mine && !ps.id && !ps.workId) return [];
			const query = db.getRepository(MiWorkSubtitle).createQueryBuilder('s')
				.innerJoinAndSelect('s.work', 'w')
				.innerJoin('s.user', 'u')
				.where('u.host IS NULL AND NOT u."isDeleted" AND NOT u."isSuspended"')
				.andWhere('w.visible AND w."matchState" IN (\'single\', \'separate\')')
				.setParameter('viewer', me.id);
			if (ps.mine) {
				query.andWhere('s.userId = :viewer');
				if (ps.state) query.andWhere('s.state = :state', { state: ps.state });
			} else {
				query.andWhere("s.state = 'public' AND u.verification->>'kind' IS NOT NULL AND u.verification->>'canPublishSubtitles' = 'true'")
					.andWhere('NOT EXISTS (SELECT 1 FROM muting WHERE "muterId" = :viewer AND "muteeId" = s."userId")')
					.andWhere('NOT EXISTS (SELECT 1 FROM blocking WHERE ("blockerId" = :viewer AND "blockeeId" = s."userId") OR ("blockeeId" = :viewer AND "blockerId" = s."userId"))');
			}
			if (ps.workId) query.andWhere('s.workId = :workId', { workId: ps.workId });
			if (ps.id) query.andWhere('s.id = :id', { id: ps.id });
			const rows = await query.orderBy('s.updatedAt', 'DESC').addOrderBy('s.id', 'DESC').offset(ps.offset).limit(20).getMany();
			const members = await users.packMany([...new Set(rows.map(row => row.userId))], me, { schema: 'UserLite' });
			return rows.map(({ id, state, revision, language, format, source, updatedAt, work, userId, entries }) => ({
				id, state, revision, language, format, source, updatedAt: updatedAt.toISOString(),
				work: { id: work.id, title: work.title, cover: work.cover, year: work.year, total: work.total },
				user: members.find(u => u.id === userId)!,
				latest: entries.some(e => !e.episode) ? 0 : Math.max(...entries.map(e => e.episode)),
				entries: ps.id ? entries : [],
			}));
		});
	}
}
