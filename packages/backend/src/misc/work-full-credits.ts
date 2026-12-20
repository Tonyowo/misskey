/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { In } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import { MiCommunityWorkCredit } from '@/models/CommunityWorkCredit.js';
import type { WorkRole } from './work-cast.js';
import type { Credit } from './work-relations.js';

type CreditSource = Pick<MiCommunityWork, 'id' | 'staffData'>;
export type StoredWorkCredits = Map<string, Credit[]>;

function creditIdentity(credit: Credit) {
	return JSON.stringify([credit.key, credit.job, credit.character]);
}

export async function loadStoredWorkCredits(manager: EntityManager, workIds: string[]): Promise<StoredWorkCredits> {
	const result: StoredWorkCredits = new Map();
	if (!workIds.length) return result;
	const rows = await manager.getRepository(MiCommunityWorkCredit).find({
		where: { workId: In([...new Set(workIds)]) },
		order: { position: 'ASC', id: 'ASC' },
	});
	for (const row of rows) {
		let credits = result.get(row.workId);
		if (!credits) {
			credits = [];
			result.set(row.workId, credits);
		}
		credits.push({
			key: row.key, name: row.name, job: row.job, character: row.character, image: row.image,
		});
	}
	return result;
}

export function combineWorkCredits(sources: CreditSource[], stored: StoredWorkCredits, cast: WorkRole[]): Credit[] {
	const unique = new Map<string, Credit>();
	for (const source of sources) {
		// The normalized table wins once present. Existing summaries remain readable until a source is synced again.
		const credits = stored.get(source.id) ?? source.staffData ?? [];
		for (const credit of credits) {
			const identity = creditIdentity(credit);
			if (!unique.has(identity)) unique.set(identity, credit);
		}
	}
	for (const role of cast) {
		for (const actor of role.actors) {
			const credit: Credit = {
				key: 'bgm-' + actor.id, name: actor.name, job: 'voice', character: role.name, image: actor.image ?? '',
			};
			if (unique.has(creditIdentity(credit))) continue;
			unique.set(creditIdentity(credit), credit);
		}
	}
	return [...unique.values()];
}

export async function loadWorkCredits(manager: EntityManager, sources: CreditSource[], cast: WorkRole[]): Promise<Credit[]> {
	return combineWorkCredits(sources, await loadStoredWorkCredits(manager, sources.map(source => source.id)), cast);
}

export async function replaceWorkCredits(manager: EntityManager, sourceUrl: string, credits: Credit[]) {
	// A failed or transiently empty provider response must not erase a previous complete list.
	if (!credits.length) return false;
	const source = await manager.getRepository(MiCommunityWork).findOne({
		where: { sourceUrl }, select: { id: true },
	});
	if (!source) return false;
	const unique = new Map<string, Credit>();
	for (const credit of credits) {
		const identity = creditIdentity(credit);
		if (!unique.has(identity)) unique.set(identity, credit);
	}
	const repo = manager.getRepository(MiCommunityWorkCredit);
	await repo.delete({ workId: source.id });
	const rows = [...unique.values()].map((credit, position) => ({
		id: randomUUID(), workId: source.id,
		key: credit.key, name: credit.name, job: credit.job, character: credit.character, image: credit.image, position,
	}));
	for (let offset = 0; offset < rows.length; offset += 200) {
		await repo.insert(rows.slice(offset, offset + 200));
	}
	return true;
}
