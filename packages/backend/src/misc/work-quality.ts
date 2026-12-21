/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

type Candidate = { title: string; category: string; year: number; total: number; cover: string; description: string };

// A special episode, early access game or stage recording may be a legitimate work.
export function promotionalTitle(title: string) {
	return /(?:^|[\s:：·【「(\[-]|第[一二三四五六七八九十百零〇\d]+[个弹支部期]?)\s*(?:pv|trailer|teaser|先导预告片?|预告片|宣传片|宣传视频)(?:\s*(?:#?\d+|第[一二三四五六七八九十百零〇\d]+弹))?[】」)\]]?$/iu.test(title.normalize('NFKC').trim());
}

export function admissionIssue(work: Candidate) {
	if (promotionalTitle(work.title)) return 'promo';
	if (work.category === 'tv' && !work.total && !work.year && !work.cover && !work.description.trim()) return 'emptySeason';
	return null;
}

// Generate review candidates only. Keep edition markers like part, OVA and movie intact.
export function editionTags(category: string, tag: string): string[] {
	if (category !== 'tv' && category !== 'anime') return [tag];
	const digits = '一二三四五六七八九十';
	const suffix = /(?:第([一二三四五六七八九十]|[1-9]|10)季|season([1-9]|10))$/.exec(tag);
	const base = suffix ? tag.slice(0, suffix.index) : tag;
	if (!base) return [tag];
	const value = suffix?.[1] ?? suffix?.[2] ?? '1';
	const n = Number(value) || digits.indexOf(value) + 1;
	return [...new Set([tag, ...(n === 1 ? [base] : []), base + '第' + digits[n - 1] + '季', base + '第' + n + '季', base + 'season' + n])];
}

export function repairFields(work: Candidate & { releaseDate: string; lockedFields: readonly string[] }) {
	const missing = [];
	if (!work.cover) missing.push('cover');
	if (!work.year) missing.push('year');
	if (!work.description.trim()) missing.push('description');
	if (!work.releaseDate) missing.push('releaseDate');
	if (!work.total && (work.category === 'tv' || work.category === 'anime')) missing.push('total');
	return missing.filter(key => !work.lockedFields.includes(key === 'releaseDate' ? 'year' : key));
}
