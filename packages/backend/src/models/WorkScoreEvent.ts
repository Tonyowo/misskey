/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Entity, PrimaryColumn, Column, Index, JoinColumn, ManyToOne } from 'typeorm';
import { id } from './util/id.js';
import { MiUser } from './User.js';
import { MiCommunityWork } from './CommunityWork.js';

@Entity('work_score_event')
@Index('IDX_work_score_member', ['userId', 'workId', 'createdAt'])
export class MiWorkScoreEvent {
	@PrimaryColumn('uuid')
	public id: string;

	@Column(id())
	public userId: string;

	@ManyToOne(() => MiUser, { onDelete: 'CASCADE' })
	@JoinColumn({ foreignKeyConstraintName: 'work_score_event_userId_fkey' })
	public user: MiUser;

	@Column('uuid')
	public workId: string;

	@ManyToOne(() => MiCommunityWork, { onDelete: 'CASCADE' })
	@JoinColumn({ foreignKeyConstraintName: 'work_score_event_workId_fkey' })
	public work: MiCommunityWork;

	@Index('IDX_work_score_date')
	@Column('timestamptz')
	public createdAt: Date;

	@Column('smallint')
	public score: number;

	@Column('boolean')
	public baseline: boolean;

	@Column('boolean', { default: false })
	public retired: boolean;
}
