/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Entity, PrimaryColumn, Column, Index, JoinColumn, ManyToOne } from 'typeorm';
import { id } from './util/id.js';
import { MiUser } from './User.js';
import { MiCommunityWork } from './CommunityWork.js';

export const interestStates = ['none', 'want', 'doing', 'done', 'paused', 'dropped'] as const;

@Entity('work_rating')
export class MiWorkRating {
	@PrimaryColumn(id())
	public userId: string;

	@ManyToOne(() => MiUser, { onDelete: 'CASCADE' })
	@JoinColumn({ foreignKeyConstraintName: 'work_rating_userId_fkey' })
	public user: MiUser;

	@Index('IDX_rating_work')
	@PrimaryColumn('uuid')
	public workId: string;

	@ManyToOne(() => MiCommunityWork, { onDelete: 'CASCADE' })
	@JoinColumn({ foreignKeyConstraintName: 'work_rating_workId_fkey' })
	public work: MiCommunityWork;

	@Column('uuid')
	public version: string;

	@Index('IDX_work_review', { unique: true })
	@Column('uuid')
	public reviewId: string;

	@Column('boolean', { default: false })
	public showcase: boolean;

	@Column('timestamptz')
	public updatedAt: Date;

	@Column('timestamptz')
	public reviewedAt: Date;

	@Column('varchar')
	public status: typeof interestStates[number];

	@Column('varchar', { length: 10, default: '' })
	public startedOn: string;

	@Column('varchar', { length: 10, default: '' })
	public finishedOn: string;

	@Column('varchar', { length: 1000, default: '' })
	public memo: string;

	@Column('smallint')
	public score: number;

	@Column('varchar', { length: 500 })
	public review: string;

	@Column('boolean')
	public spoiler: boolean;
}
