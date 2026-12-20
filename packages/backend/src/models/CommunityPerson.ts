/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('community_person')
export class MiCommunityPerson {
	@PrimaryColumn('varchar')
	public key: string;

	@Column('varchar', { default: '' })
	public name: string;

	@Column('varchar', { default: '' })
	public localizedName: string;

	@Column('varchar', { default: '' })
	public originalName: string;

	@Column('text', { array: true, default: '{}' })
	public aliases: string[];

	@Column('varchar', { default: '' })
	public birthDate: string;

	@Column('varchar', { default: '' })
	public image: string;

	@Column('text', { default: '' })
	public summary: string;

	@Column('varchar', { default: '' })
	public sourceUrl: string;

	@Column('varchar', { default: '' })
	public searchText: string;

	@Column('timestamptz', { nullable: true })
	public fetchedAt: Date | null;

	@Column('boolean', { default: false })
	public sourceAvailable: boolean;
}
