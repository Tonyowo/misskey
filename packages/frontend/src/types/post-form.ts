/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as Misskey from 'misskey-js';

export interface PostFormProps {
	reply?: Misskey.entities.Note | null;
	renote?: Misskey.entities.Note | null;
	channel?: {
		id: string;
		name: string;
		color: string;
		isSensitive: boolean;
		allowRenoteToExternal: boolean;
		userId: string | null;
	} | null;
	mention?: Misskey.entities.User;
	specified?: Misskey.entities.UserLite;
	initialText?: string;
	initialHashtags?: string;
	workEssay?: { title: string; footer: string; onPublished: (body: string) => void };
	commentContext?: { targetId: string; topLevel: boolean };
	initialAction?: 'media' | 'emoji' | 'topic';
	initialCw?: string;
	initialVisibility?: (typeof Misskey.noteVisibilities)[number];
	initialFiles?: Misskey.entities.DriveFile[];
	initialLocalOnly?: boolean;
	initialVisibleUsers?: Misskey.entities.UserLite[];
	initialNote?: Misskey.entities.Note;
	initialDraft?: Misskey.entities.NoteDraft;
	localDraftKey?: string;
	cloudDraftId?: string;
	editNote?: Misskey.entities.Note;
	instant?: boolean;
};
