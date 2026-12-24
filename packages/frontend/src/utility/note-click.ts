/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

const interactiveSelector = 'a, button, input, textarea, select, label, summary, video, audio, iframe, img, [alt], [role="button"], [role="link"], [tabindex], [contenteditable]:not([contenteditable="false"]), [data-note-click-ignore]';

export function shouldOpenNoteOnClick(ev: MouseEvent): boolean {
	return noteClickTarget(ev) === 'page';
}

export function noteClickTarget(ev: MouseEvent): 'page' | 'tab' | 'window' | null {
	if (ev.defaultPrevented || ev.altKey || (ev.button !== 0 && ev.button !== 1)) return null;
	if (window.getSelection()?.toString()) return null;

	for (const target of ev.composedPath()) {
		if (target === ev.currentTarget) break;
		if (target instanceof Element && target.matches(interactiveSelector)) return null;
	}

	if (ev.button === 1 || ev.metaKey || ev.ctrlKey) return 'tab';
	return ev.shiftKey ? 'window' : 'page';
}
