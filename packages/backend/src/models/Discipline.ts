/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { id } from './util/id.js';

@Entity('discipline')
@Index('IDX_discipline_request', ['requestId'], { unique: true })
@Index('IDX_discipline_user', ['userId', 'id'])
@Index('IDX_discipline_appeals', ['decision', 'appealedAt'])
export class MiDiscipline {
	@PrimaryColumn(id())
	public id: string;

	@Index('IDX_discipline_report', { unique: true })
	@Column('varchar', { length: 32, nullable: true })
	public reportId: string | null;

	@Column('uuid')
	public requestId: string;

	@Column('varchar', { length: 32 })
	public userId: string;

	@Column('varchar', { length: 32 })
	public actorId: string;

	@Column('varchar', { length: 16 })
	public kind: string;

	@Column('varchar', { length: 500 })
	public reason: string;

	@Column('timestamptz')
	public createdAt: Date;

	@Column('timestamptz', { nullable: true })
	public expiresAt: Date | null;

	@Column('varchar', { length: 500, nullable: true })
	public appeal: string | null;

	@Column('timestamptz', { nullable: true })
	public appealedAt: Date | null;

	@Column('varchar', { length: 16, nullable: true })
	public decision: string | null;

	@Column('varchar', { length: 500, nullable: true })
	public reply: string | null;

	@Column('varchar', { length: 32, nullable: true })
	public reviewerId: string | null;

	@Column('timestamptz', { nullable: true })
	public reviewedAt: Date | null;

	@Column('timestamptz', { nullable: true })
	public revokedAt: Date | null;

	@Column('varchar', { length: 32, nullable: true })
	public revokedBy: string | null;

	@Column('varchar', { length: 500, nullable: true })
	public withdrawal: string | null;
}
