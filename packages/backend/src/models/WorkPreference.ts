/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Entity, PrimaryColumn, Column, JoinColumn, ManyToOne } from 'typeorm';
import { id } from './util/id.js';
import { MiUser } from './User.js';

@Entity('work_preference')
export class MiWorkPreference {
	@PrimaryColumn(id())
	public userId: string;

	@ManyToOne(() => MiUser, { onDelete: 'CASCADE' })
	@JoinColumn({ foreignKeyConstraintName: 'work_preference_userId_fkey' })
	public user: MiUser;

	// Namespace category ids separately from catalog UUIDs.
	@PrimaryColumn('varchar', { length: 64 })
	public key: string;

	@Column('varchar')
	public value: 'prefer' | 'less' | 'hide';

	@Column('timestamptz')
	public updatedAt: Date;
}
