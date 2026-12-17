/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { id } from './util/id.js';
import { MiUser } from './User.js';

// Daily flags and counters only. Never persist the user's feed, search terms or reading targets.
@Entity('community_pulse')
export class MiCommunityPulse {
	@PrimaryColumn(id())
	public userId: string;

	@ManyToOne(() => MiUser, { onDelete: 'CASCADE' })
	@JoinColumn()
	public user: MiUser;

	@Index()
	@PrimaryColumn('date')
	public day: string;

	@Column('boolean', { default: false })
	public read: boolean;

	@Column('integer', { default: 0 })
	public impressions: number;

	@Column('integer', { default: 0 })
	public overlaps: number;

	@Column('integer', { default: 0 })
	public hides: number;

	@Column('integer', { default: 0 })
	public reports: number;

	@Column('integer', { default: 0 })
	public batches: number;

	@Column('integer', { default: 0 })
	public authors: number;
}

@Entity('community_review')
export class MiCommunityReview {
	@PrimaryColumn('date')
	public week: string;

	@Column('integer')
	public minutes: number;

	@Column('integer')
	public sampled: number;

	@Column('integer')
	public valid: number;

	@Column('varchar', { length: 16 })
	public decision: string;

	@Column('varchar', { length: 500 })
	public memo: string;

	@Column('integer')
	public revision: number;
}
