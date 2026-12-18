/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'misskey-js';
import { miLocalStorage } from '@/local-storage.js';

type Content = {
	replyId?: string;
	text: string;
	file: Pick<entities.DriveFile, 'id' | 'name'> | null;
};

export type PendingMessage = Content & { clientMessageId: string };
type MessageDraft = Content & { pending?: PendingMessage | null };

export function newPendingMessage(text: string, file: Content['file'], replyId?: string): PendingMessage {
	const bytes = window.crypto.getRandomValues(new Uint8Array(16));
	const clientMessageId = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
	return { clientMessageId, replyId, text, file: file && { id: file.id, name: file.name } };
}

function validContent(value: unknown): value is Content {
	if (value == null || typeof value !== 'object' || !('text' in value) || typeof value.text !== 'string' || !('file' in value)) return false;
	if ('replyId' in value && value.replyId !== undefined && (typeof value.replyId !== 'string' || !value.replyId)) return false;
	const file = value.file;
	return file === null || (typeof file === 'object' && 'id' in file && typeof file.id === 'string' && file.id !== ''
		&& 'name' in file && typeof file.name === 'string');
}

// Legacy chatMessageDrafts has no owner. Never infer one from the active session.
export function messageDraft(ownerId: string, target: { type: 'user' | 'room'; id: string }) {
	const key = `chatMessageDraft:${ownerId}:${target.type}:${target.id}` as const;
	return {
		read(): MessageDraft | null {
			try {
				const draft = miLocalStorage.getItemAsJson(key);
				if (draft?.ownerId !== ownerId || !validContent(draft)) return null;
				const { text, file, replyId } = draft;
				const pending = 'pending' in draft ? draft.pending : null;
				if (validContent(pending) && 'clientMessageId' in pending && typeof pending.clientMessageId === 'string'
					&& /^[0-9a-f]{32}$/.test(pending.clientMessageId)) {
					return { text, file, replyId, pending: { replyId: pending.replyId, text: pending.text, file: pending.file, clientMessageId: pending.clientMessageId } };
				}
				return { text, file, replyId };
			} catch {
				return null;
			}
		},
		// A late acknowledgement must not delete an edit made in another tab.
		acknowledge(clientMessageId: string) {
			const current = this.read();
			return current?.pending?.clientMessageId !== clientMessageId || this.write({ ...current, pending: null });
		},
		write({ text, file, pending, replyId }: MessageDraft): boolean {
			try {
				if (!text && !file && !pending && !replyId) {
					miLocalStorage.removeItem(key);
				} else {
					miLocalStorage.setItemAsJson(key, {
						ownerId, pending, replyId, text, file: file && { id: file.id, name: file.name },
					});
				}
				return true;
			} catch {
				return false;
			}
		},
	};
}

// Only errors known to precede delivery may discard the idempotency key.
// A proxy or a later retry cannot tell us whether the first request committed.
const rejectedBeforeDelivery = new Set([
	'CHAT_NOT_ALLOWED', 'CHAT_REPLY_UNAVAILABLE', 'CONTENT_REQUIRED', 'INVALID_PARAM',
	'MENTION_ALL_FORBIDDEN', 'MENTION_ALL_RATE_LIMITED', 'MUTED_IN_ROOM', 'NO_SUCH_FILE', 'REPEATED_CHAT_LINK', 'ROOM_PAUSED',
	'NO_SUCH_ROOM', 'NO_SUCH_USER', 'RATE_LIMIT_EXCEEDED', 'RECIPIENT_IS_YOURSELF',
	'ROLE_PERMISSION_DENIED', 'YOU_HAVE_BEEN_BLOCKED',
]);

export function canRestoreRejectedMessage(code: unknown, retry: boolean, next: Content) {
	return !retry && !next.text && !next.file && !next.replyId &&
		typeof code === 'string' && rejectedBeforeDelivery.has(code);
}
