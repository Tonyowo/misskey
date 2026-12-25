/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export function isChatDetail(path: string) {
	return /^\/chat\/(?:user|room)\/[^/]+\/?$/.test(path);
}

export function fromConversationList(from: string, to: string) {
	if (/^\/explore\/?(?:\?[^#]*)?#groups$/.test(from)) return /^\/chat\/room\/[^/]+\/?$/.test(to.split(/[?#]/, 1)[0]);
	return /^\/(?:my\/messages|chat)\/?(?:[?#]|$)/.test(from) && isChatDetail(to.split(/[?#]/, 1)[0]);
}

export function viewportBounds(view: Pick<VisualViewport, 'scale' | 'height' | 'offsetTop'>) {
	if (Math.abs(view.scale - 1) > 0.01 || view.height <= 0) return undefined;
	return { height: view.height + 'px', top: Math.max(0, view.offsetTop) + 'px' };
}

export function caretScrollDelta(box: DOMRect, caret: DOMRect) {
	if (!caret.height) return 0;
	if (caret.bottom > box.bottom - 6) return caret.bottom - box.bottom + 6;
	if (caret.top < box.top + 6) return caret.top - box.top - 6;
	return 0;
}

export function nearLatest(scrollTop: number) {
	// The conversation uses column-reverse, so older messages have negative offsets.
	return scrollTop >= -48;
}
