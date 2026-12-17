/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { MiAnnouncement } from './Announcement.js';
import { MiNote } from './Note.js';
import { MiUser } from './User.js';
import { id } from './util/id.js';

export type AlbumStatus = 'pending' | 'shown' | 'paused' | 'disputed' | 'appeal' | 'withdrawn';

@Entity('event_entry')
export class MiEventEntry {
	@PrimaryColumn(id())
	public announcementId: string;

	@ManyToOne(() => MiAnnouncement, { onDelete: 'CASCADE' })
	@JoinColumn()
	public announcement: MiAnnouncement;

	@PrimaryColumn(id())
	public noteId: string;

	@ManyToOne(() => MiNote, { onDelete: 'CASCADE' })
	@JoinColumn()
	public note: MiNote;

	@Column('varchar', { length: 64 })
	public fingerprint: string;

	@Column('varchar', { length: 16 })
	public status: AlbumStatus;

	@Column('jsonb')
	public history: { by: string; at: string; status: AlbumStatus; reason: string; fingerprint: string }[];
}

@Entity('discussion_visit')
export class MiDiscussionVisit {
	@PrimaryColumn(id())
	public userId: string;

	@ManyToOne(() => MiUser, { onDelete: 'CASCADE' })
	@JoinColumn()
	public user: MiUser;

	@PrimaryColumn(id())
	public noteId: string;

	@ManyToOne(() => MiNote, { onDelete: 'CASCADE' })
	@JoinColumn()
	public note: MiNote;

	@Column(id())
	public lastId: string;
}
