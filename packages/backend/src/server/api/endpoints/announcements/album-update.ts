/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { MiAnnouncement } from '@/models/Announcement.js';
import { MiEventEntry, type AlbumStatus } from '@/models/EventEntry.js';
import { MiNote } from '@/models/Note.js';
import { QueryService } from '@/core/QueryService.js';
import { RoleService } from '@/core/RoleService.js';
import { albumKey, albumOpen, albumQuery } from '@/misc/event-album.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '../../error.js';

export const meta = {
	tags: ['meta'],
	requireCredential: true,
	secure: true,
	limit: { duration: 60000, max: 30 },
	errors: {
		unavailable: {
			message: 'This entry is unavailable or the requested change is no longer allowed.',
			code: 'ENTRY_UNAVAILABLE',
			id: '594a88b4-4e49-40ce-9815-e4168d807a95',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		announcementId: { type: 'string', format: 'misskey:id' },
		noteId: { type: 'string', format: 'misskey:id' },
		version: { type: 'string', maxLength: 90 },
		action: { type: 'string', enum: ['grant', 'approve', 'pause', 'appeal', 'withdraw', 'dispute'] },
		reason: { type: 'string', maxLength: 300, default: '' },
	},
	required: ['announcementId', 'noteId', 'version', 'action'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource, filters: QueryService, roles: RoleService) {
		super(meta, paramDef, async (ps, me) => {
			const moderator = ['approve', 'pause'].includes(ps.action) && await roles.isModerator(me);
			const reason = ps.reason.trim();
			const invalid = new ApiError(meta.errors.unavailable);
			await db.transaction(async manager => {
				const key = { announcementId: ps.announcementId, noteId: ps.noteId };
				// Serialize consent, moderation and withdrawal even before the first grant exists.
				const event = await manager.findOne(MiAnnouncement, { where: { id: key.announcementId }, lock: { mode: 'pessimistic_write' } });
				if (!event) throw invalid;
				const note = await manager.findOne(MiNote, { where: { id: key.noteId }, lock: { mode: 'pessimistic_read' } });
				if (!note) throw invalid;
				const own = note.userId === me.id;
				const entry = await manager.findOneBy(MiEventEntry, key);
				const history = entry?.history ?? [];
				const fingerprint = albumKey(event, note);
				const state = entry?.fingerprint === fingerprint ? entry.status : 'available';
				if (ps.version !== fingerprint + '.' + history.length) throw invalid;
				if (ps.action !== 'withdraw') {
					if (!albumOpen(event, me.id) || !await albumQuery(manager, filters, event, me)
						.andWhere('note.id = :id', { id: note.id }).getExists()) throw invalid;
				}
				let status: AlbumStatus;
				if (own && ps.action === 'grant' && (state === 'available' || state === 'withdrawn')) status = 'pending';
				else if (own && ps.action === 'withdraw' && entry && state !== 'withdrawn') status = 'withdrawn';
				else if (own && ps.action === 'appeal' && state === 'paused' && reason) status = 'appeal';
				else if (moderator && !own && ps.action === 'approve' && (state === 'pending' || state === 'appeal' || state === 'disputed')) status = 'shown';
				else if (moderator && !own && ps.action === 'pause' && ['pending', 'shown', 'appeal', 'disputed'].includes(state) && reason) status = 'paused';
				else if (!own && ps.action === 'dispute' && state === 'shown' && reason &&
					!history.some(item => item.by === me.id && item.status === 'disputed' && item.fingerprint === fingerprint)) status = 'disputed';
				else throw invalid;
				history.push({ by: me.id, at: new Date().toISOString(), status, reason, fingerprint });
				await manager.save(MiEventEntry, { ...key, fingerprint, status, history });
			});
		});
	}
}
