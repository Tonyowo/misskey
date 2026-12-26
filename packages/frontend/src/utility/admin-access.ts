/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Unknown sections stay admin-only until their API permissions are reviewed.
const moderatorSections = new Set([
	'', 'overview', 'community-pulse', 'announcements', 'abuses', 'appeals', 'chat-rooms',
	'files', 'users', 'invites', 'emojis', 'emojis2', 'avatar-decorations',
]);

export function canOpenPanel(path: string, admin: boolean): boolean {
	const [base] = path.split(/[?#]/);
	if (base !== '/admin' && !base.startsWith('/admin/')) return false;
	if (admin) return true;
	const [, , section = '', id, action] = base.split('/');
	if (section === 'roles') return id !== 'new' && action == null;
	return id == null && moderatorSections.has(section);
}

export function showPanelEntry(path: string, admin: boolean): boolean {
	const [base] = path.split(/[?#]/);
	// Keep existing role URLs and their access checks, but omit them from navigation and search.
	if (base === '/admin/roles' || base.startsWith('/admin/roles/')) return false;
	return canOpenPanel(path, admin) && !['/admin/emojis2', '/admin/ads', '/admin/relays'].includes(base);
}
