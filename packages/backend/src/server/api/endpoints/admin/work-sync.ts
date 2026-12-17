/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { MiWorkSync, providers } from '@/models/WorkSync.js';

const count = { type: 'number', optional: false, nullable: false } as const;
const string = { type: 'string', optional: false, nullable: false } as const;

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
				provider: { ...string, enum: providers },
				onDemand: { type: 'boolean', optional: false, nullable: false },
				enabled: { type: 'boolean', optional: false, nullable: false },
				hours: count,
				keywords: string,
				nextRun: { ...string, nullable: true },
				history: {
					type: 'array', optional: false, nullable: false,
					items: {
						type: 'object', optional: false, nullable: false,
						properties: { at: string, added: count, updated: count, skipped: count, failed: count, schedules: { ...count, optional: true }, scheduleFailed: { ...count, optional: true } },
					},
				},
			},
		},
	},
} as const;

export const paramDef = { type: 'object', properties: {}, required: [] } as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.db) private db: DataSource,
	) {
		super(meta, paramDef, async () => {
			const rows = await this.db.manager.find(MiWorkSync);
			return providers.map(provider => {
				const row = rows.find(item => item.provider === provider);
				return {
					provider, onDemand: row?.onDemand ?? false, enabled: row?.enabled ?? false, hours: row?.hours ?? 6,
					keywords: row?.keywords ?? '', nextRun: row?.enabled ? row.nextRun.toISOString() : null,
					history: row?.history.map(({ retry, ...entry }) => entry) ?? [],
				};
			});
		});
	}
}
