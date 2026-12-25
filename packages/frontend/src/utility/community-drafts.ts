/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type * as Misskey from 'misskey-js';
import type { PollEditorModelValue } from '@/components/MkPollEditor.vue';
import { miLocalStorage } from '@/local-storage.js';

export type StoredDrafts = {
	[key: string]: {
		updatedAt: string;
		ownerId?: string;
		channelId?: string;
		replyId?: string;
		renoteId?: string;
		data: {
			text: string;
			essayTitle?: string;
			hashtags?: string;
			useCw: boolean;
			cw: string | null;
			visibility: 'public' | 'home' | 'followers' | 'specified';
			localOnly: boolean;
			files: Misskey.entities.DriveFile[];
			poll: PollEditorModelValue | null;
			privateAudience?: Misskey.entities.Note['privateAudience'];
			visibleUserIds?: string[];
			quoteId: string | null;
			reactionAcceptance: 'likeOnly' | 'likeOnlyForRemote' | 'nonSensitiveOnly' | 'nonSensitiveOnlyForLocalLikeOnlyForRemote' | null;
			scheduledAt: number | null;
			publishUnknown?: boolean;
			publicationId?: string;
			editRevision?: number;
			cloudRevision?: number;
		};
	};
};

export function readDrafts(): StoredDrafts {
	return miLocalStorage.getItemAsJson('drafts') ?? {};
}

export function getDeviceDrafts(drafts: StoredDrafts, userId: string) {
	return Object.entries(drafts).flatMap(([key, draft]) => {
		if (typeof draft?.updatedAt !== 'string' || typeof draft.data?.text !== 'string' || (draft.ownerId != null && draft.ownerId !== userId)) return [];
		// Legacy edit keys lack an owner. Never expose them in another account's draft list.
		const edit = /^edit:([^:]+)$/.exec(key);
		const match = /^(?:channel:([^:]+?))?(note|quick|reply|renote|cloud|topic|essay):(?:([^:]+):)?([^:]+)$/.exec(key);
		if (edit ? draft.ownerId !== userId : !match || match[4] !== userId) return [];
		if (match && (match[2] === 'note' || match[2] === 'quick') !== (match[3] == null)) return [];
		const { data } = draft;
		const hidden = data.useCw || data.text.includes('$[replyVisible') || data.visibility === 'specified';
		const first = data.files?.[0];
		if (!data.text?.trim() && !data.hashtags?.trim() && !data.cw?.trim() && !data.files?.length && !data.poll && !data.quoteId && !data.publishUnknown) return [];
		const replyId = draft.replyId ?? (match?.[2] === 'reply' ? match[3] : undefined);
		const renoteId = draft.renoteId ?? (match?.[2] === 'renote' ? match[3] : undefined);
		return [{
			key, updatedAt: draft.updatedAt, editId: edit?.[1], replyId, renoteId,
			cloudId: match?.[2] === 'cloud' ? match[3] : undefined,
			channelId: draft.channelId ?? match?.[1],
			preview: hidden ? null : data.text.trim(),
			visibility: data.visibility,
			privateAudience: data.privateAudience,
			hashtags: hidden ? undefined : data.hashtags,
			cover: !hidden && first?.type?.startsWith('image/') && !first.isSensitive ? first : undefined,
		}];
	}).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function isRestorableDraft(draft: Misskey.entities.NoteDraft, accountId: string) {
	return draft.userId === accountId && !draft.isActuallyScheduled
		&& (!draft.replyId || (draft.reply?.id === draft.replyId && !draft.reply.isHidden))
		&& (!draft.renoteId || (draft.renote?.id === draft.renoteId && !draft.renote.isHidden))
		&& (!draft.channelId || draft.channel?.id === draft.channelId);
}
