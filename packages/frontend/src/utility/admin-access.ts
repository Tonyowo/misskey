/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// These pages use admin-only endpoints. Keep moderator tools available independently.
const restricted = new Set([
	'job-queue', 'federation-job-queue', 'system-webhook', 'relays', 'abuse-report-notification-recipient', 'ads',
	'team', 'verification', 'work-links', 'work-scores', 'interests', 'branding',
	'settings', 'moderation', 'security', 'email-settings', 'storage', 'object-storage',
	'external-services', 'performance', 'database', 'modlog',
]);

export function canOpenPanel(path: string, admin: boolean): boolean {
	if (admin) return true;
	const [, root, section, id, action] = path.split(/[/?#]/);
	if (root !== 'admin') return false;
	if (section === 'roles') return id !== 'new' && action !== 'edit';
	return !restricted.has(section);
}
