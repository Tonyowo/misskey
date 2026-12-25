/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Entity, PrimaryColumn, Index, Column, JoinColumn, ManyToOne } from 'typeorm';
import { id } from './util/id.js';
import { MiUser } from './User.js';
import { MiCommunityWork } from './CommunityWork.js';

@Entity('work_subtitle')
@Index('IDX_subtitle_edition', ['workId', 'userId', 'language', 'format', 'source'], { unique: true })
@Index('IDX_subtitle_owner', ['userId', 'updatedAt'])
export class MiWorkSubtitle {
	@PrimaryColumn('uuid')
	public id: string;

	@Column(id())
	public userId: string;

	@ManyToOne(() => MiUser, { onDelete: 'CASCADE' })
	@JoinColumn({ foreignKeyConstraintName: 'work_subtitle_userId_fkey' })
	public user: MiUser;

	@Column('uuid')
	public workId: string;

	@ManyToOne(() => MiCommunityWork, { onDelete: 'CASCADE' })
	@JoinColumn({ foreignKeyConstraintName: 'work_subtitle_workId_fkey' })
	public work: MiCommunityWork;

	@Column('varchar')
	public language: string;

	@Column('varchar')
	public format: string;

	@Column('varchar')
	public source: string;

	@Column('varchar')
	public state: 'public' | 'draft' | 'hidden';

	@Column('uuid')
	public revision: string;

	@Column('timestamptz')
	public updatedAt: Date;

	@Column('jsonb')
	public entries: { episode: number; version: string; url: string; note: string; date: string }[];
}
