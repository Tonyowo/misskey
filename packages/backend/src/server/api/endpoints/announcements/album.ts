/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { MiAnnouncement } from '@/models/Announcement.js';
import type { MiEventEntry } from '@/models/EventEntry.js';
import { QueryService } from '@/core/QueryService.js';
import { RoleService } from '@/core/RoleService.js';
import { NoteEntityService } from '@/core/entities/NoteEntityService.js';
import { albumKey, albumOpen, albumQuery } from '@/misc/event-album.js';
import { Endpoint } from '@/server/api/endpoint-base.js';

const text = { type: 'string', optional: false, nullable: false } as const;
export const meta = {
	tags: ['meta'],
	requireCredential: false,
	res: {
		type: 'object', optional: false, nullable: false,
		properties: {
			next: { type: 'string', optional: false, nullable: true },
			items: { type: 'array', optional: false, nullable: false, items: {
				type: 'object', optional: false, nullable: false,
				properties: {
					note: { type: 'object', ref: 'Note', optional: false, nullable: false },
					status: text, version: text, reason: text, submittedAt: text,
				},
			} },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		announcementId: { type: 'string', format: 'misskey:id' },
		mode: { type: 'string', enum: ['show', 'mine', 'review'], default: 'show' },
		untilId: { type: 'string', format: 'misskey:id' },
	},
	required: ['announcementId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource, filters: QueryService, roles: RoleService, notes: NoteEntityService) {
		super(meta, paramDef, async (ps, me, token) => {
			const empty = { items: [], next: null };
			if (ps.mode !== 'show' && (token || !me || me.isSuspended)) return empty;
			const event = await db.manager.findOneBy(MiAnnouncement, { id: ps.announcementId });
			if (!event || !albumOpen(event, me?.id)) return empty;
			const query = albumQuery(db.manager, filters, event, me);
			if (ps.mode === 'mine') {
				if (!me) return empty;
				query.andWhere('note.userId = :author', { author: me.id });
			} else if (ps.mode === 'review') {
				if (!me || !await roles.isModerator(me)) return empty;
				query.andWhere("entry.status IN ('pending', 'appeal', 'paused', 'disputed')");
			} else {
				query.andWhere("entry.status = 'shown'");
			}
			if (ps.untilId) query.andWhere('note.id < :cursor', { cursor: ps.untilId });
			const rows = await query.orderBy('note.id', 'DESC').limit(30).getMany();
			const visible = rows.flatMap(row => {
				const entry = (row as typeof row & { entry?: MiEventEntry }).entry;
				const key = albumKey(event, row);
				const valid = entry?.fingerprint === key;
				if (!valid && ps.mode !== 'mine') return [];
				const history = entry?.history ?? [];
				const last = history.at(-1);
				const reason = ps.mode === 'review' ? history.slice(-3).map(change => change.reason).filter(Boolean).join(' · ')
					: ps.mode === 'mine' && last?.status !== 'disputed' ? last?.reason ?? '' : '';
				return [{
					row, status: valid ? entry.status : 'available',
					version: key + '.' + history.length,
					reason: valid ? reason : '',
					submittedAt: ps.mode === 'show' ? '' : history.findLast(item => item.status === 'pending')?.at ?? '',
				}];
			});
			const packed = await notes.packMany(visible.map(item => item.row), me);
			const items = visible.flatMap(({ row, ...item }, index) => {
				const note = packed[index];
				return note && !note.isHidden && note.id === row.id ? [{ ...item, note }] : [];
			});
			return { items, next: rows.length === 30 ? rows[29].id : null };
		});
	}
}
