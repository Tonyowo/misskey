/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import type { NotesRepository, RegistryItemsRepository } from '@/models/_.js';
import { IdService } from '@/core/IdService.js';
import { QueryService } from '@/core/QueryService.js';
import { DI } from '@/di-symbols.js';
import { catalogueCategory } from '@/misc/work-catalogue.js';
import { normalizeTag } from '@/misc/normalize-tag.js';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import { NoteEntityService } from '@/core/entities/NoteEntityService.js';
import { DriveFileEntityService } from '@/core/entities/DriveFileEntityService.js';
import { curatedOriginals, topicGroup, topicCover, topicOriginals } from '@/misc/topic-profile.js';
import { Endpoint } from '@/server/api/endpoint-base.js';

const text = { type: 'string', optional: false, nullable: false } as const;

const note = { type: 'object', ref: 'Note', optional: false, nullable: false } as const;

export const meta = {
	tags: ['hashtags'],
	requireCredential: true,
	secure: true,
	limit: { duration: 60000, max: 60 },
	res: {
		type: 'object', optional: false, nullable: false,
		properties: {
			canonical: text, description: text,
			version: { type: 'integer', optional: false, nullable: false },
			cover: { ...text, nullable: true },
			pinned: { ...note, nullable: true },
			featured: { type: 'array', optional: false, nullable: false, items: note },
			weekPosts: { type: 'number', optional: false, nullable: false },
			posts: { type: 'number', optional: false, nullable: false },
			subscribers: { type: 'number', optional: false, nullable: true },
			work: {
				type: 'object', optional: false, nullable: true,
				properties: {
					id: text, title: text, cover: text, description: text, category: text,
					year: { type: 'number', optional: false, nullable: false },
				},
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: { tag: { type: 'string', minLength: 1, maxLength: 128, pattern: '^[^\\u0000]*$' } },
	required: ['tag'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.notesRepository) notes: NotesRepository,
		@Inject(DI.registryItemsRepository) registry: RegistryItemsRepository,
		queryService: QueryService,
		ids: IdService,
		files: DriveFileEntityService,
		packing: NoteEntityService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const { tag, names, profile } = await topicGroup(notes.manager, normalizeTag(ps.tag));
			const posts = topicOriginals(notes.manager, names);
			const selected = [profile?.pin, ...(profile?.featured ?? [])].filter((id): id is string => !!id);
			const curated = curatedOriginals(notes.manager, names).andWhere('note.id IN (:...selected)', { selected });
			queryService.restrictDiscoveryNotes(curated);
			queryService.generateVisibilityQuery(curated, me);
			queryService.generateMutedUserQueryForNotes(curated, me);
			queryService.generateBlockedUserQueryForNotes(curated, me);
			queryService.generateBlockedUserQueryForNotes(curated, me, { outgoing: true });
			queryService.restrictDiscoveryNotes(posts);
			queryService.generateVisibilityQuery(posts, me);
			queryService.generateMutedUserQueryForNotes(posts, me);
			queryService.generateBlockedUserQueryForNotes(posts, me);
			queryService.generateBlockedUserQueryForNotes(posts, me, { outgoing: true });

			const subscriptions = registry.createQueryBuilder('item')
				.innerJoin('item.user', 'member')
				.select('COUNT(DISTINCT item.userId)::int', 'total')
				.where('item.domain IS NULL AND item.scope = :scope', { scope: ['client', 'community', 'topics'] })
				.andWhere('item.key = :key AND item.value = CAST(:value AS jsonb)', { key: 'tag:' + tag, value: JSON.stringify(tag) })
				.andWhere('member.host IS NULL AND NOT member.isDeleted AND NOT member.isSuspended');

			const work = notes.manager.getRepository(MiCommunityWork).createQueryBuilder('work')
				.select(['work.id', 'work.title', 'work.cover', 'work.description', 'work.year'])
				.addSelect(catalogueCategory('work'), 'category')
				.where('work.tag = :tag', { tag })
				.andWhere("work.visible AND work.matchState IN ('single', 'separate')")
				.andWhere(`${catalogueCategory('work')} IS NOT NULL`);
			const [cover, picks, count, members, record] = await Promise.all([
				profile?.cover ? topicCover(notes.manager, profile.cover) : null,
				selected.length ? curated.getMany() : [],
				posts.select('COUNT(*)::int', 'total')
					.addSelect('COUNT(*) FILTER (WHERE note.id > :week)::int', 'recent')
					.setParameter('week', ids.gen(Date.now() - 7 * 86400000))
					.getRawOne<{ total: number; recent: number }>(),
				subscriptions.getRawOne<{ total: number }>(),
				work.getRawOne<{ work_id: string; work_title: string; work_cover: string; work_description: string; work_year: number; category: string }>(),
			]);
			const packed = await packing.packMany(picks, me);
			return {
				canonical: tag, version: profile?.version ?? 0, description: profile?.description ?? '',
				cover: cover ? files.getThumbnailUrl(cover) ?? files.getPublicUrl(cover) : null,
				pinned: packed.find(item => item.id === profile?.pin) ?? null,
				featured: (profile?.featured ?? []).flatMap(id => packed.filter(item => item.id === id)),
				posts: count?.total ?? 0,
				weekPosts: count?.recent ?? 0,
				subscribers: members && members.total >= 3 ? members.total : null,
				work: record ? {
					id: record.work_id, title: record.work_title, cover: record.work_cover,
					description: record.work_description, category: record.category, year: record.work_year,
				} : null,
			};
		});
	}
}
