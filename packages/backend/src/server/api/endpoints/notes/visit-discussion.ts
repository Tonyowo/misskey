/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';

export const meta = {
	tags: ['notes'],
	requireCredential: true,
	secure: true,
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		noteId: { type: 'string', format: 'misskey:id' },
		commentId: { type: 'string', format: 'misskey:id' },
	},
	required: ['noteId', 'commentId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource) {
		super(meta, paramDef, async (ps, me) => {
			// Late requests from a second device must never rewind the cursor.
			await db.query(`INSERT INTO discussion_visit ("userId", "noteId", "lastId")
				SELECT $1, "threadId", id FROM note WHERE id = $2 AND "threadId" = $3 AND visibility = 'public'
				ON CONFLICT ("userId", "noteId") DO UPDATE SET "lastId" = GREATEST(discussion_visit."lastId", EXCLUDED."lastId")`,
			[me.id, ps.commentId, ps.noteId]);
		});
	}
}
