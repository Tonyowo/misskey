/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Entity, PrimaryColumn, Column, JoinColumn, ManyToOne } from 'typeorm';
import { id } from './util/id.js';
import { MiUser } from './User.js';
import { MiCommunityWork } from './CommunityWork.js';

@Entity('work_award_vote')
export class MiWorkAwardVote {
	@PrimaryColumn('smallint')
	public year: number;

	@PrimaryColumn('varchar')
	public category: string;

	@PrimaryColumn(id())
	public userId: string;

	@ManyToOne(() => MiUser, { onDelete: 'CASCADE' })
	@JoinColumn({ foreignKeyConstraintName: 'work_award_vote_userId_fkey' })
	public user: MiUser;

	@Column('uuid')
	public workId: string;

	@ManyToOne(() => MiCommunityWork, { onDelete: 'CASCADE' })
	@JoinColumn({ foreignKeyConstraintName: 'work_award_vote_workId_fkey' })
	public work: MiCommunityWork;
}
