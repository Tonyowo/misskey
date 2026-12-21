/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { rememberNoteReturn, setLoginNote, takeNoteReturn } from '@/utility/note-return.js';

afterEach(() => {
	vi.restoreAllMocks();
	setLoginNote();
	sessionStorage.clear();
	window.history.replaceState(null, '', '/');
	window.document.body.replaceChildren();
});

test('returns to the selected comment exactly once, without another detail consuming it', () => {
	window.history.replaceState(null, '', '/notes/post/replies');
	window.document.body.innerHTML = '<div data-detail-id="post"><div data-comment-id="first"></div><div data-comment-id="second"></div></div>';
	setLoginNote('second', 'reply');
	rememberNoteReturn('alice');
	expect(takeNoteReturn('alice', 'another')).toBeNull();
	expect(takeNoteReturn('alice', 'post')).toMatchObject({ commentId: 'second', action: 'reply' });
	expect(takeNoteReturn('alice', 'post')).toBeNull();
});

test('a visitor opening a post lands on its detail without an interaction', () => {
	setLoginNote('post');
	expect(rememberNoteReturn('alice')).toBe('/notes/post');
	window.history.replaceState(null, '', '/notes/post');
	const position = takeNoteReturn('alice', 'post');
	expect(position).toMatchObject({ path: '/notes/post' });
	expect(position?.action).toBeUndefined();
});

test('visitor actions land on the original post without replaying them', () => {
	setLoginNote('post', 'favorite');
	expect(rememberNoteReturn('alice')).toBe('/notes/post');
	window.history.replaceState(null, '', '/notes/post');
	expect(takeNoteReturn('alice', 'post')).toMatchObject({ action: 'favorite' });
	expect(takeNoteReturn('alice', 'post')).toBeNull();
});

test('ordinary sign-in, cancelled actions and invalid identifiers never redirect', () => {
	setLoginNote('../other');
	expect(rememberNoteReturn('alice')).toBeUndefined();
	setLoginNote('../other', 'like');
	expect(rememberNoteReturn('alice')).toBeUndefined();
	setLoginNote('post', 'reply');
	setLoginNote();
	expect(rememberNoteReturn('alice')).toBeUndefined();
	expect(sessionStorage.getItem('visitorNoteReturn')).toBeNull();
});

test('discards stale, cross-account and cross-path positions', () => {
	window.history.replaceState(null, '', '/notes/post');
	rememberNoteReturn('alice');
	expect(takeNoteReturn('bob', 'post')).toBeNull();
	expect(takeNoteReturn('alice', 'post')).toBeNull();
	rememberNoteReturn('alice');
	window.history.replaceState(null, '', '/notes/other');
	expect(takeNoteReturn('alice', 'other')).toBeNull();
	rememberNoteReturn('bob');
	vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61000);
	expect(takeNoteReturn('bob', 'other')).toBeNull();
});

test('restores an expanded thread and its selected nested reply, only on the original shared link', () => {
	window.history.replaceState(null, '', '/notes/post/replies?comment=parent');
	window.document.body.innerHTML = '<div data-detail-id="post"><div data-comment-thread="parent"><div data-comment-id="child"></div></div></div>';
	setLoginNote('child', 'like');
	rememberNoteReturn('alice');
	expect(takeNoteReturn('alice', 'post')).toMatchObject({ commentId: 'child', threadId: 'parent', action: 'like' });
	rememberNoteReturn('alice');
	window.history.replaceState(null, '', '/notes/post/replies?comment=another');
	expect(takeNoteReturn('alice', 'post')).toBeNull();
});
