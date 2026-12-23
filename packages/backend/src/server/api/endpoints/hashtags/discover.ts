/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import type { HashtagsRepository, MiMeta, NotesRepository } from '@/models/_.js';
import { IdService } from '@/core/IdService.js';
import { QueryService } from '@/core/QueryService.js';
import { UtilityService } from '@/core/UtilityService.js';
import { DI } from '@/di-symbols.js';
import { hotTopics } from '@/misc/community-hot.js';
import { normalizeTag } from '@/misc/normalize-tag.js';
import { sqlLikeEscape } from '@/misc/sql-like-escape.js';
import { Endpoint } from '@/server/api/endpoint-base.js';

const number = { type: 'number', optional: false, nullable: false } as const;

export const meta = {
	tags: ['hashtags'],
	requireCredential: true,
	secure: true,
	limit: { duration: 60000, max: 90 },
	res: {
		type: 'array', optional: false, nullable: false,
		items: {
			type: 'object', optional: false, nullable: false,
			properties: {
				tag: { type: 'string', optional: false, nullable: false },
				authors: number, posts: number, latest: number,
				created: { type: 'number', optional: false, nullable: true },
				participated: { type: 'boolean', optional: false, nullable: false },
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		query: { type: 'string', minLength: 1, maxLength: 128, pattern: '^[^\\u0000]*$' },
		limit: { type: 'integer', minimum: 1, maximum: 40, default: 15 },
		offset: { type: 'integer', minimum: 0, maximum: 10000, default: 0 },
	},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.notesRepository) notes: NotesRepository,
		@Inject(DI.hashtagsRepository) tags: HashtagsRepository,
		@Inject(DI.meta) settings: MiMeta,
		queryService: QueryService,
		ids: IdService,
		utility: UtilityService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const week = ids.gen(Date.now() - 7 * 86400000);
			const query = ps.query ? normalizeTag(ps.query) : '';
			const hidden = new Set(settings.hiddenTags.map(normalizeTag));
			const visible = (tag: string) => !hidden.has(tag) && !utility.isKeyWordIncluded(tag, settings.sensitiveWords);
			const posts = notes.createQueryBuilder('note')
				.innerJoin('note.user', 'user')
				.select(['note.id', 'note.tags', 'note.userId'])
				.where("note.visibility = 'public' AND note.userHost IS NULL AND note.channelId IS NULL")
				.andWhere('note.replyId IS NULL AND note.renoteId IS NULL AND note.cw IS NULL')
				.andWhere('user.isExplorable AND NOT user.isBot AND NOT user.isSuspended AND NOT user.isDeleted')
				.andWhere("note.tags <> '{}'");
			queryService.restrictDiscoveryNotes(posts);
			queryService.generateVisibilityQuery(posts, me);
			queryService.generateMutedUserQueryForNotes(posts, me);
			queryService.generateBlockedUserQueryForNotes(posts, me);
			queryService.generateBlockedUserQueryForNotes(posts, me, { outgoing: true });

			// Search older topics too, but never return a name based solely on private posts.
			if (query) {
				const pattern = sqlLikeEscape(query);
				const exists = posts.select('1').andWhere('note.tags @> ARRAY[tag.name]::varchar[]');
				const search = tags.createQueryBuilder('tag')
					.select('COALESCE(tag.topicTarget, tag.name)', 'canonical')
					.groupBy('COALESCE(tag.topicTarget, tag.name)')
					.where('tag.name LIKE :pattern', { pattern: '%' + pattern + '%' })
					.andWhere('tag.mentionedLocalUsersCount > 0')
					.andWhere('EXISTS (' + exists.getQuery() + ')')
					.setParameters(exists.getParameters())
					.orderBy('MIN(CASE WHEN tag.name = :exact THEN 0 WHEN tag.name LIKE :prefix THEN 1 ELSE 2 END)', 'ASC')
					.setParameters({ exact: query, prefix: pattern + '%' })
					.addOrderBy('MAX(tag.mentionedLocalUsersCount)', 'DESC').addOrderBy('canonical', 'ASC')
					.limit(ps.limit).offset(ps.offset);
				if (hidden.size) search.andWhere('tag.name NOT IN (:...hidden)', { hidden: [...hidden] });
				const candidates = await search.getRawMany<{ canonical: string }>();
				const names = candidates.map(row => row.canonical).filter(visible);
				return names.map(tag => ({
					tag, authors: 0, posts: 0, participated: false, latest: 0, created: null,
				}));
			}

			// Bound aggregation cost and return no author identifiers.
			const rows = await posts.andWhere('note.id > :week', { week }).orderBy('note.id', 'DESC').limit(1000).getMany();
			const aliases = new Map((await tags.createQueryBuilder('h').select(['h.name', 'h.topicTarget'])
				.where('h.topicTarget IS NOT NULL').getMany()).map(h => [h.name, h.topicTarget]));
			const stats = new Map<string, { authors: Set<string>; posts: number; latest: number }>();
			for (const row of rows) {
				for (const tag of new Set(row.tags.filter(visible).map(t => aliases.get(t) ?? t))) {
					const item = stats.get(tag) ?? { authors: new Set<string>(), posts: 0, latest: ids.parse(row.id).date.getTime() };
					item.authors.add(row.userId);
					item.posts++;
					stats.set(tag, item);
				}
			}
			const names = Array.from(stats.keys()).filter(visible);
			if (!names.length) return [];
			const created = new Map((await tags.createQueryBuilder('tag').select(['tag.name', 'tag.id'])
				.where('tag.id > :week AND tag.name = ANY(:names)', { week, names }).getMany()).map(row => [row.name, ids.parse(row.id).date.getTime()]));
			const ranked = names.map(tag => {
				const item = stats.get(tag)!;
				return { tag, authors: item.authors.size, posts: item.posts, latest: item.latest, created: created.get(tag) ?? null, participated: item.authors.has(me.id) };
			});
			const hot = hotTopics(ranked, tag => stats.get(tag)!.authors.values().next().value!);
			const newest = ranked.filter(row => row.created != null).sort((a, b) => (b.created ?? 0) - (a.created ?? 0));
			const selected = new Set([...hot.slice(0, 40), ...ranked.slice(0, 40), ...newest.slice(0, 40), ...ranked.filter(row => row.participated).slice(0, 40)]);
			return hot.filter(row => selected.has(row));
		});
	}
}
