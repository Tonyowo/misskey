/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { EntityManager } from 'typeorm';
import type { MiMeta } from '@/models/Meta.js';

// Keep discovery, follow creation, WebFinger and generic remote resolution closed.
export function limitedFederation(meta: Pick<MiMeta, 'federation'>): boolean {
	return meta.federation === 'none' && process.env.WOWCOOL_LIMITED_FEDERATION === '1';
}

type Contact = { localId: string; remoteId: string; host: string; uri: string; inbox: string; subscribed: boolean };

// Recheck at delivery time, including retries. Neither a shared host nor an old job grants access.
export async function contacts(db: EntityManager, localId: string | null, remoteId: string | null, outbound = false): Promise<Contact[]> {
	if (!localId && !remoteId) return [];
	return db.query(`SELECT l.id AS "localId", r.id AS "remoteId", r.host, r.uri, r.inbox,
		bool_or(f."followerId" = l.id) AS subscribed
		FROM following f
		JOIN "user" l ON l.id IN (f."followerId", f."followeeId") AND l.host IS NULL
		JOIN "user" r ON r.id IN (f."followerId", f."followeeId") AND r.host IS NOT NULL
		WHERE ($1::varchar IS NULL OR l.id = $1) AND ($2::varchar IS NULL OR r.id = $2)
		AND NOT (l."isDeleted" OR r."isDeleted" OR l."isSuspended" OR r."isSuspended")
		AND l."movedToUri" IS NULL AND r."movedToUri" IS NULL AND r.uri LIKE 'https://%' AND r.inbox LIKE 'https://%'
		AND ($1::varchar IS NULL OR f."followerId" = $1 OR f."followeeId" = $1)
		AND ($2::varchar IS NULL OR f."followerId" = $2 OR f."followeeId" = $2)
		AND (NOT $3::boolean OR NOT EXISTS (SELECT 1 FROM instance i
			WHERE i.host = r.host AND i."suspensionState" <> 'none'))
		AND NOT EXISTS (SELECT 1 FROM blocking b WHERE
			(b."blockerId" = l.id AND b."blockeeId" = r.id) OR (b."blockerId" = r.id AND b."blockeeId" = l.id))
		GROUP BY l.id, r.id`, [localId, remoteId, outbound]);
}

// Keep inbound contacts available so verified activity can revive an auto-suspended host.
export async function deliveryContact(db: EntityManager, localId: string, remoteId: string): Promise<Contact | undefined> {
	const [peer] = await contacts(db, localId, remoteId, true);
	if (!peer || !URL.canParse(peer.uri) || !URL.canParse(peer.inbox)) return undefined;
	const inbox = new URL(peer.inbox);
	return inbox.host === peer.host && new URL(peer.uri).origin === inbox.origin ? peer : undefined;
}

function list(value: unknown): unknown[] {
	return value == null ? [] : Array.isArray(value) ? value : [value];
}

function record(value: unknown): Record<string, unknown> | null {
	return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function directActivity(activity: unknown, peer: string): boolean {
	const a = record(activity);
	if (!a) return false;
	const obj = record(a.object);
	if (a.type === 'Create' && obj?.type === 'Note') {
		return [...list(obj.to), ...list(obj.cc)].includes(peer);
	}
	return (a.type === 'Delete' && obj?.type === 'Tombstone') || a.type === 'Like' || (a.type === 'Undo' && obj?.type === 'Like');
}

export async function acceptsActivity(db: EntityManager, base: string, remoteId: string, actor: string, activity: unknown): Promise<boolean> {
	const a = record(activity);
	if (!a || a.actor !== actor || !actor.startsWith('https://')) return false;
	const obj = record(a.object);
	const peers = (await contacts(db, null, remoteId)).filter(p => p.uri === actor);
	if (!peers.length) return false;
	const recipients = new Set(peers.map(p => base + '/users/' + p.localId));
	const localTarget = async (uri: unknown) => {
		if (typeof uri !== 'string' || !uri.startsWith(base + '/notes/')) return false;
		const [note] = await db.query('SELECT "userId" FROM note WHERE id = $1 AND "userHost" IS NULL AND NOT "localOnly"', [uri.slice(base.length + 7)]);
		return note != null && recipients.has(base + '/users/' + note.userId);
	};
	if (a.type === 'Like') return localTarget(a.object);
	if (a.type === 'Undo' && obj?.type === 'Like' && obj.actor === actor) return localTarget(obj.object);
	if (a.type === 'Delete') {
		const uri = obj?.id ?? a.object;
		return typeof uri === 'string' && (await db.query('SELECT 1 FROM note WHERE uri = $1 AND "userId" = $2', [uri, remoteId])).length > 0;
	}
	if (a.type !== 'Create' || obj?.type !== 'Note' || obj.attributedTo !== actor) return false;
	// Validate the Note audience, not just the outer envelope. Never resolve a forwarded object.
	if (obj._misskey_quote != null || obj.quoteUrl != null) return false;
	const audience = [...list(obj.to), ...list(obj.cc)];
	if (audience.some(x => typeof x !== 'string') ||
		list(a.to).some(x => !list(obj.to).includes(x)) || list(a.cc).some(x => !list(obj.cc).includes(x))) return false;
	const local = audience.filter(x => typeof x === 'string' && URL.canParse(x) && new URL(x).host === new URL(base).host);
	if (local.some(x => !recipients.has(String(x)))) return false;
	for (const tag of list(obj.tag)) {
		const mention = record(tag);
		if (mention && list(mention.type).includes('Mention') &&
			(typeof mention.href !== 'string' || !recipients.has(mention.href))) return false;
	}
	if (obj.inReplyTo != null && !await localTarget(obj.inReplyTo)) return false;
	return local.length > 0 || (peers.some(p => p.subscribed) &&
		(audience.includes('https://www.w3.org/ns/activitystreams#Public') || audience.includes(actor + '/followers')));
}
