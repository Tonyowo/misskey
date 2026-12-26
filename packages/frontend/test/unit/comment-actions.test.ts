/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/vue';
import { nextTick } from 'vue';
import type { entities } from 'misskey-js';
import { note as fakeNote } from '../../.storybook/fakes.js';
import { conversationPath } from '@/utility/comment-branches.js';
import MkCommentThread from '@/components/MkCommentThread.vue';
import MkNote from '@/components/MkNote.vue';
import { i18n } from '@/i18n.js';
import type { UseNoteProps, UseNoteElements, UseNoteOptions } from '@/composables/use-note.js';

const { actions, states, handlers, api, push } = vi.hoisted(() => ({
	actions: { reply: vi.fn(), renote: vi.fn(), startHold: vi.fn(), cancelHold: vi.fn(), clickLike: vi.fn(), showMenu: vi.fn() },
	states: new Map<string, any>(),
	handlers: new Map<string, (payload: any) => void>(),
	api: vi.fn(),
	push: vi.fn(),
}));

vi.mock('@/composables/use-note.js', async () => {
	const { ref } = await import('vue');
	return { useNote: (props: UseNoteProps, _elements: UseNoteElements, options: UseNoteOptions) => {
		const state = {
			note: props.note,
			appearNote: props.note,
			$appearNote: props.note,
			muted: ref(false),
			liked: ref(false),
			extraReactions: ref({}),
			isDeleted: ref(false),
			renoteCollapsed: ref(false),
			collapsed: ref(false),
			parsed: props.note.text ? [{ type: 'text', props: { text: props.note.text } }] : [],
			isLong: ref(false),
			displayText: ref(props.note.text),
			previews: ref([]),
			editorialTopics: ref([]),
			editorialLinks: ref([]),
			previewReady: vi.fn(),
			canRenote: true,
			...actions,
		};
		states.set(props.note.id, { ...state, options });
		return state;
	} };
});
vi.mock('@/router.js', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/events.js', () => ({ useGlobalEvent: (name: string, handler: (payload: any) => void) => handlers.set(name, handler) }));
vi.mock('@/components/MkNoteHeader.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/MkNoteSub.vue', () => ({ default: { template: '<div data-testid="parent-preview" />' } }));
vi.mock('@/components/MkNoteSimple.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/MkReactionsViewer.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/MkMediaList.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/MkCwButton.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/MkPoll.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/MkUrlPreview.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/MkInstanceTicker.vue', () => ({ default: { template: '<div />' } }));

const options = { global: {
	stubs: {
		I18n: true,
		MkAvatar: true,
		MkA: { template: '<a><slot /></a>' },
		Mfm: { props: ['text'], template: '<span>{{ text }}</span>' },
		MkButton: { template: '<button><slot /></button>' },
		MkInfo: true,
		MkError: true,
		MkLoading: true,
		MkResult: true,
		MkUserName: true,
	},
	directives: { hotkey: {}, 'user-preview': {} },
} };

const comment = () => ({ ...fakeNote(), id: 'comment', text: 'comment body', cw: null, files: [], replyId: 'parent', repliesCount: 1, renoteId: null, poll: null });
const response = (items: entities.Note[] = []) => ({ items, hasMore: false, truncated: false, nextCursor: null });

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	states.clear();
	handlers.clear();
});

describe('comment actions', () => {
	test('keeps the comment count without a second link unless new replies arrive', async () => {
		const view = render(MkNote, { ...options, props: { note: comment(), groupReplies: true } });
		expect(view.queryByText(i18n.ts._communityContent.discussion)).toBeNull();
		const button = view.getByRole('button', { name: i18n.ts._community.comment });
		expect(button.textContent).toContain('1');
		await fireEvent.click(button);
		expect(actions.reply).toHaveBeenCalledOnce();

		await view.rerender({ discussion: { count: 2, latest: 'latest' } });
		const label = i18n.tsx._communityContent.newReplies({ count: 2 });
		expect(view.getByText(label).getAttribute('to')).toContain('comment=latest');
		await view.rerender({ discussionLink: '/notes/comment/replies' });
		expect(view.queryByText(label)).toBeNull();
		expect(view.getByText(i18n.ts._communityLayout.openReplies)).toBeTruthy();
	});

	test('opens the parent discussion at the selected reply from an interaction card', async () => {
		const view = render(MkNote, { ...options, props: { note: comment(), locateReply: true } });
		await fireEvent.click(view.getByText('comment body'));
		expect(push).toHaveBeenCalledWith('/notes/:noteId/:initialTab?', { params: { noteId: 'parent', initialTab: 'replies' }, query: { comment: 'comment' } });
	});

	test('keeps ordinary timeline clicks on the reply itself', async () => {
		const view = render(MkNote, { ...options, props: { note: comment() } });
		await fireEvent.click(view.getByText('comment body'));
		expect(push).toHaveBeenCalledWith('/notes/:noteId/:initialTab?', { params: { noteId: 'comment' } });
	});

	test('keeps comment actions in post order with an accessible reply bubble', async () => {
		const view = render(MkNote, { ...options, props: { note: comment(), compact: true } });
		const reply = view.getByRole('button', { name: i18n.ts.reply });
		expect(view.container.querySelector('a .ti-arrow-back-up')).toBeNull();
		expect(reply.querySelector('.ti-message-circle')).not.toBeNull();
		expect(Array.from(view.container.querySelectorAll('footer button'), button => button.getAttribute('aria-label'))).toEqual([
			i18n.ts.reply, i18n.ts._community.reposts, i18n.ts._community.like, i18n.ts.more,
		]);
		expect(view.queryByTestId('parent-preview')).toBeNull();
		expect(states.get('comment').options.forceCapture).toBe(true);

		await fireEvent.click(reply);
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._community.reposts }));
		expect(view.queryByRole('button', { name: i18n.ts._community.react })).toBeNull();
		const like = view.getByRole('button', { name: i18n.ts._community.like });
		await fireEvent.pointerDown(like);
		await fireEvent.pointerUp(like);
		await fireEvent.click(like);
		await fireEvent.click(view.getByRole('button', { name: i18n.ts.more }));
		for (const action of Object.values(actions)) expect(action).toHaveBeenCalledOnce();
		expect(push).not.toHaveBeenCalled();

		states.get('comment').isDeleted.value = true;
		await nextTick();
		expect(view.queryByText('comment body')).toBeNull();
	});

	test('does not offer the emoji picker on likes-only notes', () => {
		const view = render(MkNote, { ...options, props: { note: { ...comment(), reactionAcceptance: 'likeOnly' } } });
		expect(view.queryByRole('button', { name: i18n.ts._community.react })).toBeNull();
		expect(view.getByRole('button', { name: i18n.ts._community.like })).toBeTruthy();
	});

	test('previews one direct reply in a larger thread and reuses the page on expand', async () => {
		const child = { ...comment(), id: 'child', replyId: 'comment', text: 'first answer' };
		api.mockResolvedValueOnce(response([child, { ...child, id: 'other', text: 'second answer' }]));
		const view = render(MkCommentThread, { ...options, props: { note: { ...comment(), repliesCount: 2 }, preview: true } });
		const preview = await view.findByRole('button', { name: /first answer/ });
		expect(view.queryByText('second answer')).toBeNull();
		await fireEvent.click(preview);
		expect(await view.findByText('second answer')).toBeTruthy();
		expect(api).toHaveBeenCalledTimes(1);
	});

	test('expands the first short reply without refetching and keeps the preview current', async () => {
		const child = { ...comment(), id: 'child', replyId: 'comment', text: 'short reply' };
		api.mockResolvedValueOnce(response([child]));
		const view = render(MkCommentThread, { ...options, props: { note: comment(), preview: true } });
		const preview = await view.findByRole('button', { name: /short reply/ });
		preview.focus();
		await fireEvent.click(preview, { detail: 0 });
		await waitFor(() => expect(document.activeElement?.getAttribute('data-comment-id')).toBe('child'));
		expect(view.getAllByRole('button', { name: i18n.ts.reply })).toHaveLength(2);
		handlers.get('noteUpdated')!({ ...child, text: 'edited reply' });
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._community.collapseReplies }));
		expect(view.getByRole('button', { name: /edited reply/ })).toBeTruthy();
		handlers.get('noteDeleted')!(child.id);
		await nextTick();
		expect(view.queryByText('edited reply')).toBeNull();
		expect(api).toHaveBeenCalledOnce();
	});

	test.each([{ cw: 'spoiler' }, { hasReplyVisibleContent: true }, { isHidden: true }])('does not preview protected replies %o', async protection => {
		api.mockResolvedValueOnce(response([{ ...comment(), id: 'child', replyId: 'comment', text: 'protected reply', ...protection }]));
		const view = render(MkCommentThread, { ...options, props: { note: comment(), preview: true } });
		await nextTick();
		await nextTick();
		expect(view.queryByText('protected reply')).toBeNull();
		expect(api).toHaveBeenCalledOnce();
	});

	test('keyboard expansion focuses the first reply and places collapse after the conversation', async () => {
		api.mockResolvedValueOnce(response([{ ...comment(), id: 'child', replyId: 'comment', text: 'answer' }]));
		const view = render(MkCommentThread, { ...options, props: { note: comment() } });
		const toggle = view.getByRole('button', { name: i18n.tsx._community.expandReplies({ count: 1 }) });
		toggle.focus();
		await fireEvent.keyDown(toggle, { key: 'Enter' });
		await waitFor(() => expect(document.activeElement?.getAttribute('data-comment-id')).toBe('child'));
		expect(view.container.textContent!.indexOf('answer')).toBeLessThan(view.container.textContent!.indexOf(i18n.ts._community.collapseReplies));
		await fireEvent.click(toggle);
		expect(toggle.getAttribute('aria-expanded')).toBe('false');
	});

	test('reads nested conversations in order even when top-level comments are ranked', async () => {
		const first = { ...comment(), id: 'first', replyId: 'comment', text: 'answer' };
		const next = { ...comment(), id: 'next', replyId: 'first', text: 'follow-up', repliesCount: 7 };
		api.mockResolvedValueOnce({ ...response([first]), hasMore: true, nextCursor: 'first' }).mockResolvedValueOnce(response([next]));
		const view = render(MkCommentThread, { ...options, props: { note: comment(), popular: true } });
		await fireEvent.click(view.getByRole('button', { name: i18n.tsx._community.expandReplies({ count: 1 }) }));
		await fireEvent.click(await view.findByRole('button', { name: i18n.ts._community.olderReplies }));
		await view.findByText('follow-up');
		expect(api).toHaveBeenLastCalledWith('notes/replies-thread', expect.objectContaining({ sinceId: 'first', oldestFirst: true }));
		expect(view.container.textContent!.indexOf('answer')).toBeLessThan(view.container.textContent!.indexOf('follow-up'));
		handlers.get('noteDeleted')!('next');
		handlers.get('noteDeleted')!('first');
		await nextTick();
		expect(view.queryByRole('button', { name: i18n.ts._community.collapseReplies })).toBeNull();
	});

	test('tracks only ancestors and descendants, including interleaved replies', () => {
		const items = [['a', 'root'], ['b', 'a'], ['c', 'a'], ['d', 'b'], ['e', 'c'], ['f', 'd'], ['g', 'b']].map(([id, replyId]) => ({ id, replyId }));
		expect(conversationPath(items, 'b').map(row => row.id)).toEqual(['a', 'b', 'd', 'f', 'g']);
		expect(conversationPath(items.slice(1), 'b').map(row => row.id)).toEqual(['b', 'd', 'f', 'g']);
	});

	test('keeps the author badge out of the reply prefix', async () => {
		const parent = comment();
		const note = { ...comment(), id: 'nested', replyId: parent.id, reply: parent };
		const view = render(MkNote, { ...options, props: { note, compact: true, showReplyTarget: true, postAuthorId: parent.user.id } });
		const label = '（' + i18n.ts._community.author + '）';
		expect(view.container.querySelector('button mk-user-name-stub')).toBeTruthy();
		expect(view.container.textContent).not.toContain(label);
		await view.rerender({ postAuthorId: 'other' });
		expect(view.container.textContent).not.toContain(label);
	});

	test('traces six levels without unrelated answers to the same user', () => {
		const path = ['root', 'a', 'b', 'c', 'd', 'e'];
		const rows = path.map((id, index) => ({ id, replyId: path[index - 1] }));
		rows.push({ id: 'sibling', replyId: 'b' });
		expect(conversationPath(rows, 'd').map(row => row.id)).toEqual(path);
	});

	test('keeps two levels in reading order and expands without a second request', async () => {
		const rows = [['a', 'comment'], ['b', 'comment'], ['c', 'a'], ['d', 'b'], ['e', 'c'], ['f', 'e'], ['g', 'a']];
		api.mockResolvedValueOnce(response(rows.map(([id, replyId]) => ({ ...comment(), id, replyId, text: 'body ' + id }))));
		const view = render(MkCommentThread, { ...options, props: { note: comment() } });
		await fireEvent.click(view.getByRole('button', { name: i18n.tsx._community.expandReplies({ count: 1 }) }));
		await view.findByText('body c');
		const ids = () => [...view.container.querySelectorAll('[data-comment-id]')].map(el => el.getAttribute('data-comment-id'));
		expect(ids()).toEqual(['comment', 'a', 'b', 'c']);
		expect(view.getByRole('button', { name: i18n.ts._community.collapseReplies })).toBeTruthy();
		const more = view.getByRole('button', { name: i18n.tsx._community.expandReplies({ count: 4 }) });
		await fireEvent.click(more);
		await waitFor(() => expect(document.activeElement?.getAttribute('data-comment-id')).toBe('d'));
		expect(ids()).toEqual(['comment', 'a', 'b', 'c', 'd', 'e', 'f', 'g']);
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._community.collapseReplies }));
		expect(view.getByRole('button', { name: i18n.tsx._community.expandReplies({ count: 7 }) })).toBeTruthy();
		expect(api).toHaveBeenCalledOnce();
	});

	test('loads a separate conversation cursor without consuming the surrounding thread', async () => {
		const parent = { ...comment(), id: 'parent', replyId: 'comment' };
		const child = { ...comment(), id: 'child', replyId: parent.id, reply: parent, text: 'selected reply' };
		const later = { ...comment(), id: 'later', replyId: child.id, text: 'next page' };
		api.mockResolvedValueOnce({ ...response([parent, child]), hasMore: true, nextCursor: 'thread-cursor' })
			.mockResolvedValueOnce({ ...response([parent, child]), hasMore: true, nextCursor: 'path-cursor' })
			.mockResolvedValueOnce(response([later]));
		const view = render(MkCommentThread, { ...options, props: { note: comment() } });
		await fireEvent.click(view.getByRole('button', { name: i18n.tsx._community.expandReplies({ count: 1 }) }));
		await fireEvent.click(await view.findByTitle(i18n.ts.loadConversation));
		await fireEvent.click(await view.findByRole('button', { name: i18n.ts.showMore }));
		await view.findByText('next page');
		expect(api.mock.calls[2][1]).toMatchObject({ conversationId: 'child', sinceId: 'path-cursor', oldestFirst: true });
		await fireEvent.click(view.getByText(i18n.ts._messageCenter.returnToReply));
		expect(view.queryByText('next page')).toBeNull();
		expect(view.getByRole('button', { name: i18n.ts._community.olderReplies })).toBeTruthy();
	});

	test('does not restore a deleted reply from an in-flight page', async () => {
		let complete!: (value: ReturnType<typeof response>) => void;
		api.mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }));
		const view = render(MkCommentThread, { ...options, props: { note: comment(), resumeReplyId: 'removed' } });
		handlers.get('noteDeleted')!('removed');
		complete(response([{ ...comment(), id: 'removed', text: 'stale' }, { ...comment(), id: 'kept', text: 'current' }]));
		await view.findByText('current');
		expect(view.queryByText('stale')).toBeNull();
		expect(api).toHaveBeenCalledWith('notes/replies-thread', expect.objectContaining({ limit: 100, oldestFirst: false }));
	});

	test('locates an older notification using the next visible reply as an exclusive cursor', async () => {
		api.mockResolvedValueOnce({ ...response([{ ...comment(), id: 'newest' }]), hasMore: true, nextCursor: 'recent' })
			.mockResolvedValueOnce(response([{ ...comment(), id: 'next' }]))
			.mockResolvedValueOnce(response([{ ...comment(), id: 'target', text: 'older selected reply' }]));
		const view = render(MkCommentThread, { ...options, props: { note: comment(), resumeReplyId: 'target' } });
		await view.findByText('older selected reply');
		expect(api).toHaveBeenNthCalledWith(2, 'notes/replies-thread', { noteId: 'comment', sinceId: 'target', oldestFirst: true, limit: 1 });
		expect(api).toHaveBeenLastCalledWith('notes/replies-thread', { noteId: 'comment', untilId: 'next', limit: 20 });
	});

	test('folds and reopens replies without fetching twice', async () => {
		api.mockResolvedValueOnce(response([{ ...comment(), id: 'child', replyId: 'comment', text: 'child body' }]));
		const view = render(MkCommentThread, { ...options, props: { note: comment() } });
		const toggle = view.getByRole('button', { name: i18n.tsx._community.expandReplies({ count: 1 }) });
		await fireEvent.click(toggle);
		await waitFor(() => expect(view.queryByText('child body')).not.toBeNull());
		await fireEvent.click(toggle);
		expect(toggle.getAttribute('aria-expanded')).toBe('false');
		await fireEvent.click(toggle);
		expect(toggle.getAttribute('aria-expanded')).toBe('true');
		expect(api).toHaveBeenCalledOnce();
	});

	test('requests author replies from the oldest cursor without repeating the original post', async () => {
		api.mockResolvedValueOnce({ ...response(), hasMore: true, nextCursor: 'cursor' }).mockResolvedValueOnce(response());
		const view = render(MkCommentThread, { ...options, props: { note: comment(), authorOnly: true, oldestFirst: true } });
		await fireEvent.click(await view.findByRole('button', { name: i18n.ts._community.olderReplies }));
		expect(api).toHaveBeenLastCalledWith('notes/replies-thread', { noteId: 'comment', sinceId: 'cursor', limit: 20, authorOnly: true, oldestFirst: true });
		expect(view.queryByText('comment body')).toBeNull();
	});

	test('keeps timeline labels and parent previews outside compact comments', () => {
		const view = render(MkNote, { ...options, props: { note: comment() } });
		expect(view.getByText(i18n.ts._community.comment)).toBeTruthy();
		expect(view.getByText(i18n.ts._community.reposts)).toBeTruthy();
		expect(view.getByTestId('parent-preview')).toBeTruthy();
		expect(view.container.querySelector('a .ti-arrow-back-up')).not.toBeNull();
	});

	test('gives loaded replies the same actions and refreshes after a nested reply is posted', async () => {
		api.mockResolvedValueOnce(response([{ ...comment(), id: 'child', replyId: 'comment', text: 'child body' }]))
			.mockResolvedValueOnce(response([{ ...comment(), id: 'new-child', replyId: 'child', text: 'new reply' }]));
		const view = render(MkCommentThread, { ...options, props: { note: comment() } });
		await fireEvent.click(view.getByRole('button', { name: i18n.tsx._community.expandReplies({ count: 1 }) }));
		await waitFor(() => expect(view.queryByText('child body')).not.toBeNull());
		expect(view.getAllByRole('button', { name: i18n.ts.reply })).toHaveLength(2);
		expect(states.get('child').options.forceCapture).toBe(true);
		handlers.get('notePosted')!({ replyId: 'child' });
		await waitFor(() => expect(view.queryByText('new reply')).not.toBeNull());
		expect(api).toHaveBeenLastCalledWith('notes/replies-thread', { noteId: 'comment', sinceId: undefined, limit: 20, authorOnly: false, oldestFirst: true });
		expect(view.queryByText('child body')).toBeNull();
	});

	test('does not lose a refresh when a reply is posted during loading', async () => {
		let complete!: (value: ReturnType<typeof response>) => void;
		api.mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }))
			.mockResolvedValueOnce(response([{ ...comment(), id: 'new-child', text: 'new reply' }]));
		const view = render(MkCommentThread, { ...options, props: { note: comment() } });
		await fireEvent.click(view.getByRole('button', { name: i18n.tsx._community.expandReplies({ count: 1 }) }));
		handlers.get('notePosted')!({ replyId: 'comment' });
		complete(response());
		await waitFor(() => expect(view.queryByText('new reply')).not.toBeNull());
		expect(api).toHaveBeenCalledTimes(2);
	});

	test('remembers loaded child IDs while refreshing the thread', async () => {
		let complete!: (value: ReturnType<typeof response>) => void;
		api.mockResolvedValueOnce(response([{ ...comment(), id: 'child', text: 'child body' }]))
			.mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }))
			.mockResolvedValueOnce(response([{ ...comment(), id: 'nested', replyId: 'child', text: 'nested reply' }]));
		const view = render(MkCommentThread, { ...options, props: { note: comment() } });
		await fireEvent.click(view.getByRole('button', { name: i18n.tsx._community.expandReplies({ count: 1 }) }));
		await waitFor(() => expect(view.queryByText('child body')).not.toBeNull());
		handlers.get('notePosted')!({ replyId: 'comment' });
		handlers.get('notePosted')!({ replyId: 'child' });
		complete(response());
		await waitFor(() => expect(view.queryByText('nested reply')).not.toBeNull());
		expect(api).toHaveBeenCalledTimes(3);
	});
});
