/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { MiWorkSync, providers } from '@/models/WorkSync.js';

export const meta = {
	tags: ['works'],
	requireCredential: true,
	secure: true,
	res: { type: 'array', optional: false, nullable: false, items: { type: 'string', enum: providers } },
} as const;

export const paramDef = { type: 'object', properties: {}, required: [] } as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.db) private db: DataSource,
	) {
		super(meta, paramDef, async () => {
			const rows = await this.db.manager.findBy(MiWorkSync, { onDemand: true });
			return providers.filter(provider => rows.some(row => row.provider === provider));
		});
	}
}
