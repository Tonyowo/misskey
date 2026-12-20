/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { MiHashtag } from '@/models/Hashtag.js';
import { normalizeTag } from '@/misc/normalize-tag.js';
import { curatedOriginals, topicCover, topicGroup } from '@/misc/topic-profile.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { QueryService } from '@/core/QueryService.js';

export const meta = {
	tags: ['admin', 'hashtags'], requireCredential: true, requireAdmin: true, secure: true, kind: 'write:admin:meta',
	limit: { duration: 60000, max: 30 },
	errors: {
		invalid: { message: 'Invalid or unavailable topic, file or post.', code: 'INVALID_TOPIC', id: '1714a71a-b2de-4038-a94b-c8641217dcd2' },
		conflict: { message: 'Topic changed.', code: 'TOPIC_CHANGED', id: 'cab86345-7428-49b6-acff-6e4989725b40' },
	},
} as const;
const tag = { type: 'string', minLength: 1, maxLength: 128, pattern: '^[^\\u0000]*$' } as const;
const id = { type: 'string', format: 'misskey:id' } as const;
export const paramDef = {
	type: 'object',
	properties: {
		tag, version: { type: 'integer', minimum: 0 },
		action: { type: 'string', enum: ['edit', 'pin', 'unpin', 'feature', 'remove', 'merge'] },
		description: { type: 'string', maxLength: 240, pattern: '^[^\\u0000]*$' },
		coverId: { ...id, nullable: true }, noteId: id, target: tag,
	},
	required: ['tag', 'version', 'action'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource, queryService: QueryService) {
		super(meta, paramDef, async (ps, me) => {
			await db.transaction(async manager => {
				// Serialize the rare administrative writes, including competing A→B and B→A.
				await manager.query("SELECT pg_advisory_xact_lock(hashtext('wowcool:topic'))");
				const name = normalizeTag(ps.tag);
				const repo = manager.getRepository(MiHashtag);
				const row = await repo.findOneBy({ name });
				if (!row || row.topicTarget) throw new ApiError(meta.errors.invalid);
				const profile = row.topicProfile ?? { version: 0 };
				if (profile.version !== ps.version) throw new ApiError(meta.errors.conflict);
				const { names } = await topicGroup(manager, name);

				async function prune(data: NonNullable<MiHashtag['topicProfile']>, topics: string[]) {
					const ids = [data.pin, ...(data.featured ?? [])].filter(Boolean);
					if (!ids.length) return;
					const query = curatedOriginals(manager, topics).select('note.id').andWhere('note.id IN (:...ids)', { ids });
					queryService.restrictDiscoveryNotes(query);
					const valid = new Set((await query.getMany()).map(n => n.id));
					if (data.pin && !valid.has(data.pin)) delete data.pin;
					data.featured = data.featured?.filter(id => valid.has(id));
				}

				await prune(profile, names);
				if (ps.action === 'merge') {
					const target = normalizeTag(ps.target ?? '');
					const dest = await repo.findOneBy({ name: target });
					if (!dest || dest.topicTarget || target === name) throw new ApiError(meta.errors.invalid);
					const group = await topicGroup(manager, target);
					const next = dest.topicProfile ?? { version: 0 };
					await prune(next, group.names);
					const featured = [...new Set([...(next.featured ?? []), ...(profile.featured ?? []),
						...(next.pin && profile.pin && next.pin !== profile.pin ? [profile.pin] : [])])];
					if (featured.length > 12 || group.names.length + names.length > 50) throw new ApiError(meta.errors.invalid);
					await repo.update({ name: target }, { topicProfile: {
						version: next.version + 1, description: next.description || profile.description,
						cover: next.cover || profile.cover, pin: next.pin || profile.pin, featured,
					} });
					await repo.update({ topicTarget: name }, { topicTarget: target });
					await repo.update({ name }, { topicTarget: target });
					// Move only genuine community subscriptions, keeping one per user.
					await manager.query(`
						WITH ranked AS (
							SELECT id, row_number() OVER (PARTITION BY "userId" ORDER BY (key = 'tag:' || $1) DESC, id) AS pos
							FROM registry_item WHERE domain IS NULL AND scope = ARRAY['client','community','topics']::varchar[]
							AND key = 'tag:' || (value #>> '{}') AND (value #>> '{}') = ANY($2::text[])
						), removed AS (DELETE FROM registry_item WHERE id IN (SELECT id FROM ranked WHERE pos > 1))
						UPDATE registry_item SET key = 'tag:' || $1, value = to_jsonb($1::text), "updatedAt" = now()
						WHERE id IN (SELECT id FROM ranked WHERE pos = 1)`, [target, [...names, ...group.names]]);
					return;
				}
				if (ps.action === 'edit') {
					if (ps.coverId && !await topicCover(manager, ps.coverId, me.id)) throw new ApiError(meta.errors.invalid);
					if (ps.coverId !== undefined) profile.cover = ps.coverId ?? undefined;
					if (ps.description !== undefined) profile.description = ps.description.trim();
				} else if (ps.action === 'unpin') {
					delete profile.pin;
				} else {
					if (!ps.noteId) throw new ApiError(meta.errors.invalid);
					if (ps.action === 'remove') {
						profile.featured = profile.featured?.filter(n => n !== ps.noteId);
					} else {
						const query = curatedOriginals(manager, names).andWhere('note.id = :id', { id: ps.noteId });
						queryService.restrictDiscoveryNotes(query);
						if (!await query.getExists()) throw new ApiError(meta.errors.invalid);
						if (ps.action === 'pin') profile.pin = ps.noteId;
						else profile.featured = [...new Set([ps.noteId, ...(profile.featured ?? [])])];
						if ((profile.featured?.length ?? 0) > 12) throw new ApiError(meta.errors.invalid);
					}
				}
				profile.version++;
				await repo.update({ name }, { topicProfile: profile });
			});
		});
	}
}
