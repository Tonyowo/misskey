/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { DataSource } from 'typeorm';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import { workDetails } from './work-details.js';
import { creditSources } from './work-relations.js';
import { combineWorkCredits, loadStoredWorkCredits } from './work-full-credits.js';

export type PersonWork = Pick<MiCommunityWork, 'id' | 'title' | 'cover' | 'categoryName' | 'year'> & { jobs: string[] };
export type PersonCategory = { value: string; name: string };
export type PersonWorksResult = {
	works: PersonWork[]; jobs: string[]; years: number[]; categories: PersonCategory[]; total: number; truncated: boolean;
	identity: { name: string; image: string } | null;
};
type Options = { excludeId?: string; job?: string; year?: number; category?: string; offset?: number; limit?: number };

const jobOrder = [
	'director', 'seriesComposition', 'writer', 'author', 'original', 'characterDesign', 'music', 'artDirector',
	'chiefAnimationDirector', 'animationDirector', 'storyboard', 'episodeDirector', 'producer', 'soundDirector',
	'colorDesign', 'photographyDirector', 'editing', 'keyAnimation', 'art', 'illustrator', 'actor', 'voice',
];
const categoryOrder = ['anime', 'film', 'tv', 'manga', 'novel', 'game', 'music'];
const maxCandidates = 300;

export async function findPersonWorks(db: DataSource, key: string, options: Options = {}): Promise<PersonWorksResult> {
	const castId = /^bgm-([1-9][0-9]{0,9})$/.exec(key)?.[1];
	const candidates = await db.query<{ id: string; year: number }[]>(`
		SELECT DISTINCT w.id, w.year
		FROM community_work s
		JOIN community_work w ON w.id = CASE WHEN s."matchState" = 'linked' THEN s."matchId" ELSE s.id END
		WHERE s.visible AND s."matchState" <> 'pending' AND s.category = w.category
			AND (s."staffData" @> $2::jsonb
				OR EXISTS (SELECT 1 FROM community_work_credit c WHERE c."workId" = s.id AND c."key" = $3)
				OR s."castData" @> $4::jsonb)
			AND w.visible AND w."matchState" IN ('single', 'separate')
			AND ($1::uuid IS NULL OR w.id <> $1)
		ORDER BY w.year DESC, w.id
		LIMIT ${maxCandidates}`, [
		options.excludeId ?? null,
		JSON.stringify([{ key }]),
		key,
		JSON.stringify([{ actors: [{ id: castId ? Number(castId) : -1 }] }]),
	]);
	if (!candidates.length) return { works: [], jobs: [], years: [], categories: [], total: 0, truncated: false, identity: null };

	const ids = candidates.map(candidate => candidate.id);
	const rows = await db.getRepository(MiCommunityWork).createQueryBuilder('s')
		.addSelect(['s.matchId', 's.matchState', 's.lockedFields', 's.staffData', 's.castData'])
		.where("s.visible AND (s.id IN (:...ids) OR (s.matchState = 'linked' AND s.matchId IN (:...ids)))", { ids })
		.orderBy('s.id', 'ASC').getMany();
	const storedCredits = await loadStoredWorkCredits(db.manager, rows.map(row => row.id));
	const works: PersonWork[] = [];
	const workCategories = new Map<string, string>();
	const categoryNames = new Map<string, string>();
	let identity: PersonWorksResult['identity'] = null;
	for (const id of ids) {
		const main = rows.find(row => row.id === id && (row.matchState === 'single' || row.matchState === 'separate'));
		if (!main) continue;
		const linked = rows.filter(row => row.matchState === 'linked' && row.matchId === id);
		const details = workDetails(main, linked);
		const credits = combineWorkCredits(creditSources(main, linked, details.linkedSources), storedCredits, details.cast);
		const own = credits.filter(credit => credit.key === key);
		const jobs = [...new Set(own.map(credit => credit.job))];
		if (!jobs.length) continue;
		if (!identity) {
			const named = own.find(credit => credit.name);
			if (named) identity = { name: named.name, image: own.find(credit => credit.image)?.image ?? '' };
		}
		workCategories.set(id, main.category);
		if (!categoryNames.has(main.category)) categoryNames.set(main.category, main.categoryName || main.category);
		works.push({
			id, title: main.title, cover: details.cover, categoryName: main.categoryName,
			year: details.year, jobs,
		});
	}
	works.sort((a, b) => b.year - a.year || a.title.localeCompare(b.title, 'zh') || a.id.localeCompare(b.id));
	const jobs = [...new Set(works.flatMap(work => work.jobs))].sort((a, b) => {
		const first = jobOrder.indexOf(a);
		const second = jobOrder.indexOf(b);
		return (first < 0 ? jobOrder.length : first) - (second < 0 ? jobOrder.length : second) || a.localeCompare(b);
	});
	const years = [...new Set(works.map(work => work.year).filter(year => year > 0))].sort((a, b) => b - a);
	const categories = [...categoryNames].map(([value, name]) => ({ value, name })).sort((a, b) => {
		const first = categoryOrder.indexOf(a.value);
		const second = categoryOrder.indexOf(b.value);
		return (first < 0 ? categoryOrder.length : first) - (second < 0 ? categoryOrder.length : second) || a.name.localeCompare(b.name, 'zh');
	});
	const filtered = works.filter(work => (!options.job || work.jobs.includes(options.job))
		&& (!options.year || work.year === options.year)
		&& (!options.category || workCategories.get(work.id) === options.category));
	const offset = options.offset ?? 0;
	const limit = options.limit ?? 24;
	return {
		works: filtered.slice(offset, offset + limit),
		jobs, years, categories, total: filtered.length,
		truncated: candidates.length >= maxCandidates,
		identity,
	};
}
