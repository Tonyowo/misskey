/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Column, Entity, PrimaryColumn } from 'typeorm';

export const providers = ['bangumi', 'neodb'] as const;
export type Provider = typeof providers[number];

// Older batches stored bare Bangumi URLs. Retry context stays private in the existing JSON log.
export type WorkRetry = { source: string; attempts: number } & (
	| { kind: 'refresh' | 'calendar' }
	| { kind: 'keyword'; term: string }
	| { kind: 'ranking'; category: string; year: number | null; parent?: string }
);

@Entity('work_sync')
export class MiWorkSync {
	@PrimaryColumn('varchar')
	public provider: Provider;

	@Column('boolean')
	public enabled: boolean;

	@Column('boolean', { default: false })
	public onDemand: boolean;

	@Column('integer')
	public hours: number;

	@Column('varchar')
	public keywords: string;

	@Column('uuid')
	public revision: string;

	@Column('timestamptz')
	public nextRun: Date;

	@Column('integer', { default: 0 })
	public cursor: number;

	@Column('integer', { default: 0 })
	public failures: number;

	@Column('jsonb', { default: [] })
	public history: { at: string; added: number; updated: number; skipped: number; failed: number; schedules?: number; scheduleFailed?: number; retry?: (string | WorkRetry)[] }[];
}
