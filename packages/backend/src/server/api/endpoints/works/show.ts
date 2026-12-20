/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { roleSchema, withVoiceVerifications } from '@/misc/work-cast.js';
import { creditSources, mediaVolumeMeta, workCredits } from '@/misc/work-relations.js';
import { loadWorkCredits } from '@/misc/work-full-credits.js';
import { findPersonWorks } from '@/misc/work-person-works.js';
import { volumeFromRow } from '@/misc/work-people.js';
import { workDetails } from '@/misc/work-details.js';
import { scheduleDetails, scheduleSchema } from '@/misc/work-schedule.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import { scoredWorkSchema, scoreWorks } from '@/misc/work-ratings.js';
import { ApiError } from '@/server/api/error.js';

const text = { type: 'string', optional: false, nullable: false } as const;

export const meta = {
	tags: ['works'],
	requireCredential: false,
	limit: { duration: 60000, max: 120 },
	res: {
		...scoredWorkSchema,
		properties: {
			...scoredWorkSchema.properties,
			credits: {
				type: 'array', optional: false, nullable: false,
				items: { type: 'object', optional: false, nullable: false, properties: {
					key: text, name: text, image: text, job: text, character: text,
				} },
			},
			volumes: {
				type: 'array', optional: false, nullable: false,
				items: { type: 'object', optional: false, nullable: false, properties: {
					id: { type: 'integer', optional: false, nullable: false }, title: text, cover: text, workId: { ...text, nullable: true },
					releaseDate: text, isbn: text,
					pages: { type: 'integer', optional: false, nullable: false },
					summary: text,
				} },
			},
			workRelations: {
				type: 'array', optional: false, nullable: false,
				items: { type: 'object', optional: false, nullable: false, properties: {
					id: { type: 'integer', optional: false, nullable: false }, title: text, cover: text, relation: text,
					workId: { ...text, nullable: true }, categoryName: text,
					year: { type: 'integer', optional: false, nullable: false },
				} },
			},
			cast: { type: 'array', optional: false, nullable: false, items: roleSchema },
			relatedWorks: {
				type: 'array', optional: false, nullable: false,
				items: {
					type: 'object', optional: false, nullable: false,
					properties: {
						id: scoredWorkSchema.properties.id, title: scoredWorkSchema.properties.title,
						categoryName: scoredWorkSchema.properties.categoryName, cover: scoredWorkSchema.properties.cover,
						year: scoredWorkSchema.properties.year,
						jobs: { type: 'array', optional: true, nullable: false, items: text },
					},
				},
			},
			episodeGuide: {
				...scheduleSchema,
				items: {
					...scheduleSchema.items,
					properties: { ...scheduleSchema.items.properties, title: { type: 'string', optional: false, nullable: false } },
				},
			},
			schedule: scheduleSchema, scheduleCheckedAt: { type: 'string', optional: false, nullable: false },
			releaseDate: { type: 'string', optional: false, nullable: false },
			nextEpisodeDate: { type: 'string', optional: false, nullable: false },
			fieldSources: {
				type: 'array', optional: false, nullable: false,
				items: {
					type: 'object', optional: false, nullable: false,
					properties: {
						field: { type: 'string', optional: false, nullable: false },
						sourceUrl: { type: 'string', optional: false, nullable: false },
					},
				},
			},
			linkedSources: { type: 'array', optional: false, nullable: false, items: { type: 'string' } },
		},
	},
	errors: {
		noSuchWork: {
			message: 'No such work.',
			code: 'NO_SUCH_WORK',
			id: '8bc71211-c5ff-4e8a-bcf8-6a656935e481',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		personKey: { type: 'string', pattern: '^(bgm-[1-9][0-9]{0,9}|neo-[A-Za-z0-9]{22})$' },
		characterId: { type: 'integer', minimum: 1, maximum: 2147483647 },
		workId: { type: 'string', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' },
	},
	required: ['workId'],
} as const;

type RelatedWork = Pick<MiCommunityWork, 'id' | 'title' | 'cover' | 'categoryName' | 'year'> & { jobs?: string[] };

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.db) private db: DataSource,
	) {
		super(meta, paramDef, async (ps) => {
			const repo = this.db.getRepository(MiCommunityWork);
			// Resolve either entry point and its visible sources in one database snapshot.
			const rows = await repo.createQueryBuilder('s')
				.innerJoin(MiCommunityWork, 'w', "(s.id = w.id OR (s.matchState = 'linked' AND s.matchId = w.id))")
				.innerJoin(MiCommunityWork, 'entry', "w.id = CASE WHEN entry.matchState = 'linked' THEN entry.matchId ELSE entry.id END")
				.where("entry.id = :id AND entry.visible AND entry.matchState <> 'pending'", { id: ps.workId })
				.andWhere("w.visible AND w.matchState IN ('single', 'separate') AND s.visible")
				.addSelect(['s.matchState', 's.lockedFields', 's.castData', 's.voiceReviews', 's.episodeSchedule', 's.staffData', 's.volumeData', 's.relatedData'])
				.orderBy('s.id', 'ASC').getMany();
			const work = rows.find(row => row.matchState !== 'linked');
			if (!work) throw new ApiError(meta.errors.noSuchWork);
			const linked = rows.filter(row => row !== work);
			const details = workDetails(work, linked);
			const castSourceUrl = details.fieldSources.find(source => source.field === 'cast')?.sourceUrl ?? work.sourceUrl;
			const cast = withVoiceVerifications(details.cast, castSourceUrl, rows.find(row => row.sourceUrl === castSourceUrl)?.voiceReviews);
			const unlocked = creditSources(work, linked, details.linkedSources);
			let credits = workCredits(unlocked, details.cast);
			const shelf = ['manga', 'novel'].includes(work.category)
				? unlocked.find(row => row.volumeData?.length)?.volumeData ?? [] : [];
			// A known but unavailable edition must not fall back to an external link.
			const editions = shelf.length ? await this.db.query<{
				url: string; id: string | null; title: string | null; cover: string | null;
				description: string | null; releaseDate: string | null; mediaInfo: string | null;
			}[]>(`
				SELECT s."sourceUrl" AS url, w.id, w.title, w.cover, w.description, w."releaseDate", w."mediaInfo"
				FROM community_work s LEFT JOIN community_work w ON
					w.id = CASE WHEN s."matchState" = 'linked' THEN s."matchId" ELSE s.id END
					AND s.visible AND s."matchState" <> 'pending' AND s.category = $2
					AND w.visible AND w."matchState" IN ('single', 'separate') AND w.category = $2
				WHERE s."sourceUrl" = ANY($1::varchar[])`, [shelf.map(v => 'https://bgm.tv/subject/' + v.id), work.category]) : [];
			const byUrl = new Map(editions.map(row => [row.url, row]));
			const seen = new Set([work.id]);
			const volumes: {
				id: number; title: string; cover: string; workId: string | null;
				releaseDate: string; isbn: string; pages: number; summary: string;
			}[] = [];
			for (const volume of shelf) {
				const local = byUrl.get('https://bgm.tv/subject/' + volume.id);
				if (local && (!local.id || seen.has(local.id))) continue;
				if (local?.id) seen.add(local.id);
				const base = volumeFromRow(volume);
				if (!local?.id) {
					volumes.push({ ...base, workId: null });
					continue;
				}
				const media = mediaVolumeMeta(local.mediaInfo ?? '');
				volumes.push({
					...base,
					workId: local.id,
					title: local.title || base.title,
					cover: local.cover || base.cover,
					releaseDate: local.releaseDate || base.releaseDate,
					isbn: media.isbn || base.isbn,
					pages: media.pages || base.pages,
					summary: local.description?.slice(0, 800) || base.summary,
				});
			}
			const related = unlocked.find(row => row.relatedData?.length)?.relatedData ?? [];
			const targets = related.length ? await this.db.query<{
				url: string; id: string | null; title: string | null; cover: string | null; categoryName: string | null; year: number | null;
			}[]>(`
				SELECT s."sourceUrl" AS url, w.id, w.title, w.cover, w."categoryName", w.year
				FROM community_work s LEFT JOIN community_work w ON
					w.id = CASE WHEN s."matchState" = 'linked' THEN s."matchId" ELSE s.id END
					AND s.visible AND s."matchState" <> 'pending'
					AND w.visible AND w."matchState" IN ('single', 'separate')
				WHERE s."sourceUrl" = ANY($1::varchar[])`, [related.map(relation => 'https://bgm.tv/subject/' + relation.id)]) : [];
			const targetByUrl = new Map(targets.map(row => [row.url, row]));
			const workRelations: {
				id: number; title: string; cover: string; relation: string; workId: string | null;
				categoryName: string; year: number;
			}[] = [];
			for (const relation of related) {
				const local = targetByUrl.get('https://bgm.tv/subject/' + relation.id);
				if (local && !local.id) continue;
				workRelations.push({
					...relation,
					workId: local?.id ?? null,
					title: local?.title || relation.title,
					cover: local?.cover || relation.cover,
					categoryName: local?.categoryName ?? '',
					year: local?.year ?? 0,
				});
			}
			const provider = [work, ...linked].find(row => row.category === 'anime' && (row === work || details.linkedSources.includes(row.sourceUrl ?? '')) &&
				row.sourceUrl?.startsWith('https://bgm.tv/subject/') && row.episodeSchedule);
			const snapshot = provider?.episodeSchedule && scheduleDetails(details, provider.episodeSchedule);
			if (provider && provider !== work && provider.sourceUrl) {
				details.fieldSources.push({ field: 'episodeSchedule', sourceUrl: provider.sourceUrl });
			}
			const [{ average, count }] = await scoreWorks(this.db.manager, [work]);
			let person: string | null = null;
			if (ps.personKey) {
				const completeCredits = await loadWorkCredits(this.db.manager, unlocked, details.cast);
				if (completeCredits.some(credit => credit.key === ps.personKey)) {
					person = ps.personKey;
					const seen = new Set(credits.map(credit => JSON.stringify([credit.key, credit.job, credit.character])));
					const additions: typeof credits = [];
					for (const credit of completeCredits) {
						if (credit.key !== ps.personKey) continue;
						const identity = JSON.stringify([credit.key, credit.job, credit.character]);
						if (seen.has(identity)) continue;
						seen.add(identity);
						additions.push(credit);
					}
					credits = [...credits, ...additions];
				}
			}
			const relatedWorks: RelatedWork[] = person ? (await findPersonWorks(this.db, person, { excludeId: work.id, limit: 12 })).works
				: !ps.personKey && ps.characterId && details.cast.some(c => c.id === ps.characterId)
					? await this.db.query<RelatedWork[]>(`
						SELECT DISTINCT w.id, w.title, w.cover, w."categoryName", w.year
						FROM community_work s JOIN community_work w ON
							w.id = CASE WHEN s."matchState" = 'linked' THEN s."matchId" ELSE s.id END
						WHERE s.visible AND s."matchState" IN ('linked', 'single', 'separate') AND s.category = w.category
							AND $1 = ANY(s."castIds")
							AND w.visible AND w."matchState" IN ('single', 'separate') AND w.id <> $2
						ORDER BY w.year DESC, w.id LIMIT 12`, [ps.characterId, work.id]) : [];
			return {
				...details, cast, credits, volumes, workRelations, average, count, relatedWorks,
				episodeGuide: snapshot?.guide ?? [], schedule: snapshot?.dates ?? [], scheduleCheckedAt: snapshot?.checkedAt ?? '',
			};
		});
	}
}
