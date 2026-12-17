/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Only turn canonical local catalog links into internal cards.
export function workPath(value: string, origin = window.location.origin): string {
	if (!value.startsWith(origin + '/works/')) return '';
	const path = value.slice(origin.length);
	return /^\/works\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}(?:\?review=[a-zA-Z0-9-]{1,36}(?:&reply=[a-f0-9-]{36})?)?$/.test(path) ? path : '';
}
