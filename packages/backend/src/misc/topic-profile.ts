/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { EntityManager } from 'typeorm';
import { In } from 'typeorm';
import { MiHashtag } from '@/models/Hashtag.js';
import { MiNote } from '@/models/Note.js';
import { MiDriveFile } from '@/models/DriveFile.js';

export async function topicGroup(manager: EntityManager, name: string) {
	const repo = manager.getRepository(MiHashtag);
	const row = await repo.findOneBy({ name });
	const main = row?.topicTarget ? await repo.findOneBy({ name: row.topicTarget }) : row;
	const tag = main?.name ?? name;
	const aliases = await repo.find({ where: { topicTarget: tag }, select: { name: true } });
	return { tag, profile: main?.topicProfile, names: [tag, ...aliases.map(a => a.name)] };
}

export function topicCover(manager: EntityManager, id: string, userId?: string) {
	return manager.getRepository(MiDriveFile).findOneBy({
		id, ...(userId ? { userId } : {}), isLink: false, isSensitive: false,
		type: In(['image/png', 'image/jpeg', 'image/webp', 'image/avif']),
	});
}

export function topicOriginals(manager: EntityManager, names: string[]) {
	return manager.getRepository(MiNote).createQueryBuilder('note')
		.innerJoinAndSelect('note.user', 'user')
		.where('note.tags && :names', { names })
		.andWhere("note.visibility = 'public' AND note.userHost IS NULL AND note.channelId IS NULL")
		.andWhere('note.replyId IS NULL AND note.renoteId IS NULL')
		.andWhere('user.isSuspended = FALSE AND user.isDeleted = FALSE');
}

export function curatedOriginals(manager: EntityManager, names: string[]) {
	return topicOriginals(manager, names).andWhere('user.isExplorable AND NOT user.isBot AND note.cw IS NULL');
}
