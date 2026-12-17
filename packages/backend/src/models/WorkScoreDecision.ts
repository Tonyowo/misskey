/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Entity, PrimaryGeneratedColumn, Column, Index, JoinColumn, ManyToOne } from 'typeorm';
import { id } from './util/id.js';
import { MiWorkScoreEvent } from './WorkScoreEvent.js';

@Entity('work_score_decision')
@Index('IDX_work_decision_event', ['eventId', 'id'])
export class MiWorkScoreDecision {
	@PrimaryGeneratedColumn()
	public id: number;

	@Column('uuid')
	public eventId: string;

	@ManyToOne(() => MiWorkScoreEvent, { onDelete: 'CASCADE' })
	@JoinColumn({ foreignKeyConstraintName: 'work_score_decision_eventId_fkey' })
	public event: MiWorkScoreEvent;

	@Column(id())
	public adminId: string;

	@Column('timestamptz')
	public createdAt: Date;

	@Column('boolean')
	public excluded: boolean;

	@Column('varchar', { length: 300 })
	public reason: string;
}
