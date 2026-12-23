/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export type ReportEvidence =
	| { kind: 'note'; id: string; remote?: string }
	| { kind: 'chat'; id: string }
	| { kind: 'content'; url: string }
	| { kind: 'user' };

export const reasons = ['harassment', 'spam', 'rights', 'spoiler', 'other'] as const;
export type ReportReason = typeof reasons[number];
export const reportLimit = 2048;

export function evidenceLinks(evidence: ReportEvidence, base: string, profile: string): string[] {
	switch (evidence.kind) {
		case 'user': return [base + profile];
		case 'chat': return [base + '/chat/messages/' + evidence.id];
		case 'content': return [evidence.url];
		case 'note': {
			const local = base + '/notes/' + evidence.id;
			const remote = evidence.remote;
			return remote && remote !== local && /^https?:\/\/\S+$/i.test(remote) ? [local, remote] : [local];
		}
	}
}

export function composeReport(title: string, reason: string | undefined, account: string, links: string[], details: string) {
	const header = '【' + title + (reason ? ' · ' + reason : '') + '】 @' + account;
	return [header, ...links, ...(details.trim() ? ['-----', details.trim()] : [])].join('\n');
}

export function reportSummary(comment: string) {
	const first = comment.split('\n', 1)[0].trim();
	const separator = '\n-----\n';
	const start = comment.indexOf(separator);
	const details = start === -1 ? '' : comment.slice(start + separator.length).trim().split('\n', 1)[0];
	const summary = first.startsWith('【') && first.includes('】 @')
		? [first, details].filter(Boolean).join(' · ')
		: start === -1 ? first : details;
	const chars = Array.from(summary);
	return chars.length > 90 ? chars.slice(0, 90).join('') + '…' : summary;
}

export function reportTitle(comment: string) {
	const header = /^【([^】\n]+)】 @/.exec(comment)?.[1];
	return header?.split(' · ').at(-1) || reportSummary(comment);
}

// Only the structured local link is evidence. Never fetch a URL pasted in the free-text explanation.
export function reportedNoteId(comment: string, base: string) {
	const [header, link] = comment.split('\n', 2);
	const prefix = base + '/notes/';
	if (!/^【[^】]+】 @/.test(header) || !link?.startsWith(prefix)) return null;
	const id = link.slice(prefix.length);
	return /^[a-zA-Z0-9_-]{1,32}$/.test(id) ? id : null;
}
