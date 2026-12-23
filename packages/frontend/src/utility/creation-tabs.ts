/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export type CreationKind = 'pages' | 'gallery' | 'play';

type Section = 'featured' | 'recent' | 'my' | 'liked' | 'series' | 'saved' | 'search';

export function creationTabs(kind: CreationKind, signedIn: boolean): Section[] {
	const tabs: Section[] = [kind === 'gallery' ? 'recent' : 'featured'];
	if (signedIn) tabs.push('my', 'liked');
	if (kind === 'gallery' && signedIn) tabs.push('saved', 'series');
	if (kind === 'play') tabs.push('search');
	return tabs;
}

export function creationSection(tabs: string[], requested?: string): string {
	return requested && tabs.includes(requested) ? requested : tabs[0];
}
