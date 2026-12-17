/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Entity, PrimaryColumn, Column, Index, JoinColumn, ManyToOne } from 'typeorm';
import { id } from './util/id.js';
import { MiUser } from './User.js';
import { MiWorkRating } from './WorkRating.js';

@Entity('work_interaction')
@Index('IDX_work_thread', ['reviewId', 'createdAt'])
@Index('IDX_work_like', ['reviewId', 'userId'], { unique: true, where: "kind = 'like'" })
export class MiWorkInteraction {
	@PrimaryColumn('uuid')
	public id: string;

	@Column('uuid')
	public reviewId: string;

	@ManyToOne(() => MiWorkRating, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'reviewId', referencedColumnName: 'reviewId', foreignKeyConstraintName: 'work_interaction_reviewId_fkey' })
	public rating: MiWorkRating;

	@Index('IDX_work_interactor')
	@Column(id())
	public userId: string;

	@ManyToOne(() => MiUser, { onDelete: 'CASCADE' })
	@JoinColumn({ foreignKeyConstraintName: 'work_interaction_userId_fkey' })
	public user: MiUser;

	@Column('timestamptz')
	public createdAt: Date;

	@Column('varchar')
	public kind: 'like' | 'reply';

	@Column('varchar', { length: 500 })
	public body: string;

	@Column('boolean')
	public spoiler: boolean;

	@Column('boolean')
	public active: boolean;
}
