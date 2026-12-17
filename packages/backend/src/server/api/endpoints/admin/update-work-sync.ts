/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { MiMeta } from '@/models/Meta.js';
import { MiWorkSync, providers } from '@/models/WorkSync.js';
import { ApiError } from '@/server/api/error.js';

export const meta = {
	tags: ['works'],
	requireCredential: true,
	requireAdmin: true,
	kind: 'write:admin:meta',
	limit: { duration: 60000, max: 6 },
	errors: {
		missingCategory: {
			message: 'Save a supported public category before enabling sync.',
			code: 'MISSING_CATEGORY',
			id: '2a86ec3c-e9ce-447d-bfd1-1c3900668a2d',
		},
		missingKeywords: {
			message: 'NeoDB requires at least one search term.',
			code: 'MISSING_KEYWORDS',
			id: 'ae2eb085-19c1-40f4-925f-4f5e8c7d7e99',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		provider: { type: 'string', enum: providers },
		onDemand: { type: 'boolean' },
		enabled: { type: 'boolean' },
		hours: { type: 'integer', minimum: 1, maximum: 168 },
		keywords: { type: 'string', maxLength: 240, pattern: '^[^\\u0000]*$' },
	},
	required: ['provider', 'enabled', 'hours', 'keywords'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.db) private db: DataSource,
	) {
		super(meta, paramDef, async (ps) => {
			const keywords = ps.provider === 'neodb' ? ps.keywords.split(/[,，]/).map(s => s.trim()).filter(Boolean).join(',') : '';
			if (ps.enabled && ps.provider === 'neodb' && !keywords) throw new ApiError(meta.errors.missingKeywords);
			if (ps.enabled || ps.onDemand) {
				const categories = (await this.db.manager.findOneOrFail(MiMeta, { where: {}, order: { id: 'DESC' } })).interestCategories ?? [];
				const supported = ps.provider === 'bangumi' ? (ps.enabled ? ['anime'] : ['anime', 'manga', 'novel', 'music']) : ['anime', 'game', 'film', 'tv', 'book', 'music'];
				if (!categories.some(c => supported.includes(c.id) && !c.hidden && (!c.parent || categories.some(root => root.id === c.parent && !root.hidden)))) {
					throw new ApiError(meta.errors.missingCategory);
				}
			}
			// Toggling member access alone must not cancel or reschedule a running sync.
			if (ps.onDemand != null) {
				const changed = await this.db.manager.update(MiWorkSync, {
					provider: ps.provider, enabled: ps.enabled, keywords, hours: ps.hours, onDemand: !ps.onDemand,
				}, { onDemand: ps.onDemand });
				if (changed.affected) return;
			}
			await this.db.manager.upsert(MiWorkSync, {
				provider: ps.provider, enabled: ps.enabled, onDemand: ps.onDemand, hours: ps.hours, keywords,
				nextRun: new Date(), revision: randomUUID(), failures: 0,
			}, ['provider']);
		});
	}
}
