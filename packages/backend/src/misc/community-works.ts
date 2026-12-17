/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createHash, randomUUID } from 'node:crypto';
import { In, IsNull, Not } from 'typeorm';
import { MiCommunityWork, workFields } from '@/models/CommunityWork.js';
import { normalizeTag } from '@/misc/normalize-tag.js';
import type { InterestCategory } from '@/models/Meta.js';
import type { EntityManager } from 'typeorm';

export class ProtectedWorkError extends Error {}

export function workRevision(work: MiCommunityWork) {
	return createHash('sha256').update(JSON.stringify([
		work.id, work.sourceUrl, work.category, work.tag, work.visible, work.adminHidden, work.sourceBlocked,
		work.matchState, work.matchId, work.episodes, work.lockedFields, ...workFields.map(field => work[field]),
	])).digest('hex');
}

export function workSearchText(work: Pick<MiCommunityWork, 'tag' | 'title' | 'aliases' | 'mediaInfo' | 'characters'>) {
	return [work.tag, work.title, work.aliases, work.mediaInfo, ...work.characters].join(' ').normalize('NFKC').toLowerCase();
}

// Run under the same meta row lock as interestRevision. Keep withdrawn IDs for
// existing links and future reviews. A display title change never moves a topic.
export async function syncCommunityWorks(manager: EntityManager, categories: InterestCategory[]) {
	const roots = new Set(categories.filter(row => !row.parent && !row.hidden).map(row => row.id));
	const repo = manager.getRepository(MiCommunityWork);
	const previous = new Map((await repo.find({
		select: { tag: true, episodes: true, episodeDay: true }, where: { sourceUrl: IsNull() },
	})).map(item => [item.tag, item]));
	const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
	const works = categories.flatMap(category => (category.works ?? []).map(work => ({
		tag: normalizeTag(work.tag),
		category: category.id,
		parent: category.parent,
		categoryName: category.name,
		title: work.title?.trim() || work.tag,
		mediaInfo: '',
		aliases: work.aliases?.trim() ?? '',
		cover: work.cover ?? '',
		description: work.description,
		year: work.year ?? 0,
		total: work.total ?? 0,
		episodes: work.episodes ?? 0,
		releaseDate: work.releaseDate ?? '',
		episodeSchedule: null,
		nextEpisodeDate: work.nextEpisodeDate ?? '',
		characters: work.characters,
		featured: work.featured ?? false,
		visible: !category.hidden && (!category.parent || roots.has(category.parent)),
		searchText: [work.tag, work.title, work.aliases, ...work.characters].join(' ').normalize('NFKC').toLowerCase(),
	}))).map((work, position) => {
		const old = previous.get(work.tag);
		// Record when the community confirmed an increase, not a guessed broadcast date.
		const episodeDay = !old || work.episodes < old.episodes ? '' : work.episodes > old.episodes ? today : old.episodeDay;
		return { ...work, position, episodeDay };
	});
	// Imported titles follow the visibility of their configured directory.
	await repo.update({ visible: true, sourceUrl: Not(IsNull()) }, { visible: false });
	for (const row of categories.filter(c => !c.hidden && (!c.parent || roots.has(c.parent)))) {
		await repo.update({ category: row.id, adminHidden: false, sourceBlocked: false, sourceUrl: Not(IsNull()) }, { visible: true, categoryName: row.name, parent: row.parent });
	}
	await repo.update({ visible: true, sourceUrl: IsNull() }, { visible: false });
	if (works.length) {
		// A directory edit may not take ownership of moderated or locked metadata.
		const protectedEntry = await repo.createQueryBuilder('w')
			.where({ tag: In(works.map(work => work.tag)), sourceUrl: Not(IsNull()) })
			.andWhere('(w.adminHidden OR w.sourceBlocked OR cardinality(w.lockedFields) > 0)')
			.getExists();
		if (protectedEntry) throw new ProtectedWorkError();
		const columns = Object.keys(works[0]).filter(key => key !== 'tag');
		await repo.createQueryBuilder().insert()
			.values(works.map(work => ({ ...work, sourceUrl: null, bangumiRef: null, autoLinked: false, matchId: null, matchState: 'single' as const, sourceBlocked: false, syncedAt: null, id: randomUUID() })))
			// Explicit admin entries take ownership of matching topics permanently.
			.orUpdate([...columns, 'sourceUrl', 'syncedAt', 'sourceBlocked', 'bangumiRef', 'autoLinked', 'matchId', 'matchState'], ['tag'])
			.execute();
		// A manually replaced target no longer carries the evidence used for auto-linking.
		await repo.createQueryBuilder().update().set({ matchState: 'pending', autoLinked: false })
			.where(`"matchState" = 'linked' AND "matchId" IN (
				SELECT id FROM community_work target WHERE target."sourceUrl" IS NULL
				AND (community_work."autoLinked" OR community_work.category <> target.category)
			)`).execute();
	}
}
