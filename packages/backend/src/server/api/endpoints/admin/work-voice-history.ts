/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource, LessThan } from 'typeorm';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import { MiCommunityWorkVoiceHistory } from '@/models/CommunityWorkVoiceHistory.js';
import { roleSchema } from '@/misc/work-cast.js';

const snapshot = {
	type: 'object', optional: false, nullable: false,
	properties: {
		manual: { type: 'boolean', optional: false, nullable: false },
		items: { ...roleSchema.properties.actors.items.properties.voiceVerifications, optional: false },
	},
} as const;

export const meta = {
	tags: ['works'],
	requireCredential: true,
	requireAdmin: true,
	kind: 'read:admin:meta',
	res: {
		type: 'array', optional: false, nullable: false,
		items: {
			type: 'object', optional: false, nullable: false,
			properties: {
				version: { type: 'integer', optional: false, nullable: false },
				username: { type: 'string', optional: false, nullable: false },
				editorId: { type: 'string', optional: false, nullable: false },
				createdAt: { type: 'string', format: 'date-time', optional: false, nullable: false },
				rollbackOf: { type: 'integer', optional: false, nullable: true },
				before: snapshot,
				after: snapshot,
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		workId: { type: 'string', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' },
		key: { type: 'string', pattern: '^[1-9][0-9]*:[1-9][0-9]*:[1-9][0-9]*$', maxLength: 80 },
		beforeVersion: { type: 'integer', minimum: 1, maximum: 2147483647 },
		limit: { type: 'integer', minimum: 1, maximum: 20, default: 10 },
	},
	required: ['workId', 'key'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) private db: DataSource) {
		super(meta, paramDef, async (ps) => {
			const work = await this.db.getRepository(MiCommunityWork).findOneBy({
				id: ps.workId, sourceUrl: 'https://bgm.tv/subject/' + ps.key.split(':')[0],
				category: 'anime', visible: true, adminHidden: false, sourceBlocked: false,
			});
			if (!work) return [];
			const rows = await this.db.getRepository(MiCommunityWorkVoiceHistory).find({
				where: { workId: work.id, key: ps.key, ...(ps.beforeVersion ? { version: LessThan(ps.beforeVersion) } : {}) },
				order: { version: 'DESC' }, take: ps.limit,
			});
			return rows.map(({ version, editorId, username, createdAt, rollbackOf, before, after }) => ({
				version, editorId, username, createdAt: createdAt.toISOString(), rollbackOf, before, after,
			}));
		});
	}
}
