/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

const key = 'visitorNoteReturn';

const actions = ['reply', 'like', 'reaction', 'renote', 'favorite'] as const;
export type NoteAction = typeof actions[number];

type NoteReturn = {
	action?: NoteAction;
	accountId: string;
	path: string;
	time: number;
	commentId?: string;
	threadId?: string;
	sharedComment?: string;
	top?: number;
};

let interactionId: string | undefined;
let interaction: NoteAction | undefined;

export function setLoginNote(id?: string, action?: NoteAction) {
	interaction = action;
	interactionId = id;
}

// Only restore a position on the same tab and path. Never navigate to a stored URL.
export function rememberNoteReturn(accountId: string): string | undefined {
	// Only an action in this live visitor tab can supply a landing page.
	// Never redirect to a URL from storage or user-provided query parameters.
	const landing = window.location.pathname === '/' && interaction && interactionId && /^[a-z0-9_-]{1,64}$/iu.test(interactionId)
		? `/notes/${interactionId}`
		: undefined;
	const path = landing ?? window.location.pathname;
	const noteId = /^\/notes\/([a-z0-9_-]+)(?:\/(?:replies|renotes|reactions))?\/?$/iu.exec(path)?.[1];
	if (!noteId) return;
	const root = window.document.querySelector<HTMLElement>(`[data-detail-id="${noteId}"]`);
	const body = root?.querySelector<HTMLElement>('[data-visitor-note-body]');
	const comments = [...root?.querySelectorAll<HTMLElement>('[data-comment-id]') ?? []];
	const comment = interactionId ? comments.find(el => el.dataset.commentId === interactionId) : comments.find(el => {
		const { top, bottom } = el.getBoundingClientRect();
		return bottom > 72 && top < window.innerHeight - 64 && el.offsetWidth > 0;
	});
	const visible = comment ?? body;
	const position: NoteReturn = {
		path, accountId, time: Date.now(),
		action: interaction,
		commentId: comment?.dataset.commentId,
		threadId: comment?.closest<HTMLElement>('[data-comment-thread]')?.dataset.commentThread,
		sharedComment: landing ? undefined : new URLSearchParams(window.location.search).get('comment') ?? undefined,
		top: visible?.getBoundingClientRect().top,
	};
	try {
		sessionStorage.setItem(key, JSON.stringify(position));
	} catch {
		// Storage is optional. Navigation does not depend on it.
	}
	return landing;
}

export function takeNoteReturn(accountId: string, noteId: string): NoteReturn | null {
	try {
		if (window.location.pathname.split('/')[2] !== noteId) return null;
		const value = sessionStorage.getItem(key);
		if (!value) return null;
		sessionStorage.removeItem(key);
		const position = JSON.parse(value) as NoteReturn;
		if (position.accountId !== accountId || position.path !== window.location.pathname ||
			position.sharedComment !== (new URLSearchParams(window.location.search).get('comment') ?? undefined) ||
			!Number.isFinite(position.time) || Math.abs(Date.now() - position.time) > 60000 ||
			(position.action != null && !actions.includes(position.action)) ||
			[position.commentId, position.threadId].some(id => id != null && (typeof id !== 'string' || !/^[a-z0-9_-]{1,64}$/iu.test(id))) ||
			(position.top != null && !Number.isFinite(position.top))) return null;
		return position;
	} catch {
		return null;
	}
}
