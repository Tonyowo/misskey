/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import type { VoiceVerification } from '@/misc/work-voice-verifications.js';

type Snapshot = { manual: boolean; items: VoiceVerification[] };

@Entity('community_work_voice_history')
@Index('IDX_voice_history_pair', ['workId', 'key', 'version'])
export class MiCommunityWorkVoiceHistory {
	@PrimaryColumn('uuid')
	public workId: string;

	@PrimaryColumn('integer')
	public version: number;

	@ManyToOne(() => MiCommunityWork, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'workId', foreignKeyConstraintName: 'FK_voice_history_work' })
	public work: MiCommunityWork;

	@Column('varchar')
	public key: string;

	@Column('varchar')
	public editorId: string;

	@Column('varchar')
	public username: string;

	@Column('timestamptz')
	public createdAt: Date;

	@Column('integer', { nullable: true })
	public rollbackOf: number | null;

	@Column('jsonb')
	public before: Snapshot;

	@Column('jsonb')
	public after: Snapshot;
}
