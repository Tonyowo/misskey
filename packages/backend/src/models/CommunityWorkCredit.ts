/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { MiCommunityWork } from '@/models/CommunityWork.js';

@Entity('community_work_credit')
@Index('IDX_community_work_credit_work', ['workId', 'position'])
@Index('IDX_community_work_credit_key', ['key'])
@Index('IDX_community_work_credit_identity', ['workId', 'key', 'job', 'character'], { unique: true })
export class MiCommunityWorkCredit {
	@PrimaryColumn('uuid')
	public id: string;

	@Column('uuid')
	public workId: string;

	@ManyToOne(() => MiCommunityWork, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'workId', foreignKeyConstraintName: 'FK_community_work_credit_workId' })
	public work: MiCommunityWork;

	@Column('varchar')
	public key: string;

	@Column('varchar')
	public name: string;

	@Column('varchar')
	public job: string;

	@Column('varchar', { default: '' })
	public character: string;

	@Column('varchar', { default: '' })
	public image: string;

	@Column('integer')
	public position: number;
}
