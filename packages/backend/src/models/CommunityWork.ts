/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Entity, Column, PrimaryColumn, Index } from 'typeorm';

import type { Credit, Volume, WorkRelation } from '@/misc/work-relations.js';
import type { VoiceReviews } from '@/misc/work-voice-verifications.js';
import type { WorkRole } from '@/misc/work-cast.js';

export const workFields = ['title', 'aliases', 'mediaInfo', 'cover', 'description', 'year', 'total'] as const;
export type WorkField = typeof workFields[number];

@Entity('community_work')
@Index('IDX_work_staff_credit', { synchronize: false })
@Index('IDX_work_cast_credit', { synchronize: false })
export class MiCommunityWork {
	@PrimaryColumn('uuid')
	public id: string;

	@Column('boolean', { default: false, select: false })
	public autoLinked: boolean;

	@Column('boolean', { default: false, select: false })
	public adminHidden: boolean;

	@Column('text', { array: true, default: '{}', select: false })
	public lockedFields: WorkField[];

	@Index('IDX_work_bangumi')
	@Column('varchar', { nullable: true, select: false })
	public bangumiRef: string | null;

	@Index('IDX_work_match')
	@Column('uuid', { nullable: true, select: false })
	public matchId: string | null;

	@Column('varchar', { default: 'single', select: false })
	public matchState: 'single' | 'pending' | 'linked' | 'separate';

	@Index('IDX_community_work_source', { unique: true })
	@Column('varchar', { nullable: true })
	public sourceUrl: string | null;

	@Column('boolean', { default: false, select: false })
	public sourceBlocked: boolean;

	@Column('timestamptz', { nullable: true, select: false })
	public syncedAt: Date | null;

	@Index('IDX_community_work_tag', { unique: true })
	@Column('varchar')
	public tag: string;

	@Column('varchar')
	public category: string;

	@Column('varchar')
	public parent: string;

	@Column('varchar')
	public categoryName: string;

	@Column('varchar')
	public title: string;

	@Column('varchar')
	public aliases: string;

	@Column('varchar', { default: '' })
	public mediaInfo: string;

	@Column('varchar')
	public cover: string;

	@Column('varchar')
	public description: string;

	@Column('integer')
	public year: number;

	@Column('varchar', { length: 10, default: '' })
	public releaseDate: string;

	@Column('varchar', { length: 10, default: '' })
	public episodeDay: string;

	@Column('varchar', { length: 10, default: '' })
	public nextEpisodeDate: string;

	@Column('jsonb', { nullable: true, select: false })
	public episodeSchedule: { checkedAt: string; dates: { n: number; day: string }[] } | null;

	@Column('integer')
	public total: number;

	@Column('integer')
	public episodes: number;

	@Column('text', { array: true })
	public characters: string[];

	@Column('jsonb', { nullable: true, select: false })
	public staffData: Credit[] | null;

	@Column('jsonb', { nullable: true, select: false })
	public volumeData: Volume[] | null;

	@Column('jsonb', { nullable: true, select: false })
	public relatedData: WorkRelation[] | null;

	@Column('jsonb', { nullable: true, select: false })
	public castData: WorkRole[] | null;

	@Column('jsonb', { nullable: true, select: false })
	public voiceReviews: VoiceReviews | null;

	@Column('integer', { default: 0, select: false })
	public voiceVersion: number;

	@Column('text', { nullable: true, select: false })
	public castSearch: string | null;

	@Column('integer', { array: true, nullable: true, select: false })
	public castIds: number[] | null;

	@Column('boolean')
	public featured: boolean;

	@Column('boolean', { select: false })
	public visible: boolean;

	@Column('text', { select: false })
	public searchText: string;

	@Column('integer', { select: false })
	public position: number;
}
