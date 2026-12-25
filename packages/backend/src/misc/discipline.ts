/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { EntityManager } from 'typeorm';
import { MiDiscipline } from '@/models/Discipline.js';

const publishing = new Set([
	'notes/create', 'notes/update', 'works/rate', 'works/save-subtitle', 'pages/create', 'pages/update',
	'gallery/posts/create', 'gallery/posts/update', 'flash/create', 'flash/update',
	'channels/create', 'channels/update', 'clips/create', 'clips/update',
]);
const interaction = new Set([
	'notes/reactions/create', 'notes/polls/vote', 'following/create', 'i/import-following', 'works/award-vote',
	'chat/messages/create-to-user', 'chat/messages/create-to-room', 'chat/messages/react',
	'chat/rooms/create', 'chat/rooms/update', 'chat/rooms/update-announcement',
	'chat/rooms/invitations/create', 'chat/rooms/requests/create', 'pages/like', 'gallery/posts/like', 'flash/like',
]);

export function restrictionScope(endpoint: string, action?: string) {
	if (endpoint === 'works/interact') return action === 'reply' ? 'publish' : action === 'like' ? 'interact' : null;
	return publishing.has(endpoint) ? 'publish' : interaction.has(endpoint) ? 'interact' : null;
}

export function restricted(manager: EntityManager, userId: string, scope: 'publish' | 'interact') {
	const query = manager.createQueryBuilder(MiDiscipline, 'd')
		.where('d.userId = :userId', { userId })
		.andWhere('d.revokedAt IS NULL AND d.expiresAt > CURRENT_TIMESTAMP');
	if (scope === 'interact') query.andWhere('d.kind = :kind', { kind: 'freeze' });
	return query.getExists();
}
