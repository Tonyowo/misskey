/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { DI } from '@/di-symbols.js';
import { WorkSyncService } from '@/core/WorkSyncService.js';
import { findPersonWorks } from '@/misc/work-person-works.js';
import { profileFromRow } from '@/misc/work-people.js';
import { scoredWorkSchema } from '@/misc/work-ratings.js';

const text = { type: 'string', optional: false, nullable: false } as const;
const number = { type: 'number', optional: false, nullable: false } as const;

export const meta = {
	tags: ['works'],
	requireCredential: false,
	limit: { duration: 60000, max: 90 },
	res: {
		type: 'object', optional: false, nullable: false,
		properties: {
			person: {
				type: 'object', optional: false, nullable: false,
				properties: {
					key: text, name: text, localizedName: text, originalName: text,
					aliases: { type: 'array', optional: false, nullable: false, items: text },
					birthDate: text, summary: text, image: text, sourceUrl: text,
				},
			},
			works: {
				type: 'array', optional: false, nullable: false,
				items: {
					type: 'object', optional: false, nullable: false,
					properties: {
						id: scoredWorkSchema.properties.id, title: scoredWorkSchema.properties.title,
						cover: scoredWorkSchema.properties.cover, categoryName: scoredWorkSchema.properties.categoryName,
						year: scoredWorkSchema.properties.year,
						jobs: { type: 'array', optional: false, nullable: false, items: text },
					},
				},
			},
			total: { type: 'integer', optional: false, nullable: false },
			jobs: { type: 'array', optional: false, nullable: false, items: text },
			years: { type: 'array', optional: false, nullable: false, items: number },
			categories: {
				type: 'array', optional: false, nullable: false,
				items: {
					type: 'object', optional: false, nullable: false,
					properties: { value: text, name: text },
				},
			},
			truncated: { type: 'boolean', optional: false, nullable: false },
		},
	},
	errors: {
		noSuchPerson: {
			message: 'No such person.',
			code: 'NO_SUCH_PERSON',
			id: '53f04f61-5a79-4385-9520-4e27d6a85e61',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		personKey: { type: 'string', pattern: '^(?:bgm-[1-9][0-9]{0,9}|neo-[A-Za-z0-9]{22})$' },
		job: { type: 'string', maxLength: 40, pattern: '^[^\\u0000]+$' },
		year: { type: 'integer', minimum: 1, maximum: 9999 },
		category: { type: 'string', maxLength: 40, pattern: '^[^\\u0000]*$' },
		offset: { type: 'integer', minimum: 0, maximum: 1000, default: 0 },
		limit: { type: 'integer', minimum: 1, maximum: 100, default: 60 },
	},
	required: ['personKey'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.db) private db: DataSource,
		private service: WorkSyncService,
	) {
		super(meta, paramDef, async (ps) => {
			const result = await findPersonWorks(this.db, ps.personKey, {
				job: ps.job, year: ps.year, category: ps.category, offset: ps.offset, limit: ps.limit,
			});
			if (!result.jobs.length) throw new ApiError(meta.errors.noSuchPerson);
			const row = await this.service.person(ps.personKey, result.identity ?? undefined);
			const person = row ? profileFromRow(row) : {
				key: ps.personKey, name: '', localizedName: '', originalName: '', aliases: [],
				birthDate: '', summary: '', image: '', sourceUrl: '',
			};
			if (!person.name && result.identity) person.name = result.identity.name;
			if (!person.image && result.identity) person.image = result.identity.image;
			if (!person.sourceUrl && ps.personKey.startsWith('bgm-')) person.sourceUrl = 'https://bgm.tv/person/' + ps.personKey.slice(4);
			return {
				person, works: result.works, total: result.total,
				jobs: result.jobs, years: result.years, categories: result.categories, truncated: result.truncated,
			};
		});
	}
}
