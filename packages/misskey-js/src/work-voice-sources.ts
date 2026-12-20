// Keep the review form, public credits and API on the same source policy.
// A matching page is a candidate only. Its cast and edition need human review.
export const voicePublishers = [
	{ host: 'www.waltdisneystudios.jp', name: 'Disney Japan', kind: 'official-cast', path: /^\/studio\/ghibli\/(?:0252|0601)$/ },
	{ host: 'www.bungakuza.com', name: '文学座', kind: 'agency-profile', path: /^\/member\/prof\/nakamura-akio\.htm$/ },
	{ host: 'osawa-inc.co.jp', name: '大沢事務所', kind: 'agency-profile', path: /^\/men\/sakuyashunsuke\/$/ },
	{ host: 'www.chinanews.com.cn', name: '中国新闻网 · 2019', kind: 'cast-report', path: /^\/yl\/2019\/06-12\/8862859\.shtml$/ },
	{ host: 'm.bjnews.com.cn', name: '新京报 · 2024', kind: 'cast-report', path: /^\/detail\/1713861324129628\.html$/ },
	{ host: 'www.e-muse.com.tw', name: '木棉花', kind: 'distributor', path: /^\/zh\/animation\/[^/]+\/?$/ },
	{ host: 'www.toho.co.jp', name: '東宝', kind: 'distributor', path: /^\/movie\/lineup\/[\w-]+(?:\.html)?\/?$/ },
	{ host: 'www.ghibli.jp', name: 'スタジオジブリ', kind: 'studio', path: /^\/works\/[a-z0-9_-]+\/?$/ },
	{ host: 'www.madhouse.co.jp', name: 'MADHOUSE', kind: 'studio', path: /^\/works\/(?:[\w-]+\/)*[\w-]+\.html?$/ },
	{ host: 'frieren-anime.jp', name: 'frieren-anime.jp', kind: 'official-cast', path: /^\/(?:staffcast|character)(?:\/[\w-]+)*\/?$/ },
	{ host: 'shingeki.tv', name: 'shingeki.tv', kind: 'official-cast', path: /^\/(?:[\w-]+\/)?(?:staff|staffcast|character)(?:\/[\w-]+)*\/?$/ },
] as const;

export type VoicePublisher = typeof voicePublishers[number];
export type VoiceSource = VoicePublisher['host'] | 'wikipedia-characters' | 'bilibili-mandarin';
export type VoiceEvidence = VoicePublisher['kind'] | 'platform-cast-list' | 'secondary-compilation' | 'source-needed';

// These specific articles and profiles document one release only.
export const reviewedVoicePages = [
	{ subject: '400602', edition: 'ja-JP', evidence: 'official-cast', sourceUrl: 'https://frieren-anime.jp/staffcast/' },
	{ subject: '400602', edition: 'ja-JP', evidence: 'agency-profile', sourceUrl: 'https://osawa-inc.co.jp/men/sakuyashunsuke/', actor: 4951 },
	{ subject: '311', edition: 'ja-JP', evidence: 'official-cast', sourceUrl: 'https://www.waltdisneystudios.jp/studio/ghibli/0252' },
	{ subject: '311', edition: 'ja-JP', evidence: 'agency-profile', sourceUrl: 'https://www.bungakuza.com/member/prof/nakamura-akio.htm', actor: 5583 },
	{ subject: '311', edition: 'zh-CN', evidence: 'cast-report', sourceUrl: 'https://www.chinanews.com.cn/yl/2019/06-12/8862859.shtml' },
	{ subject: '312', edition: 'ja-JP', evidence: 'official-cast', sourceUrl: 'https://www.waltdisneystudios.jp/studio/ghibli/0601' },
	{ subject: '312', edition: 'zh-CN', evidence: 'cast-report', sourceUrl: 'https://m.bjnews.com.cn/detail/1713861324129628.html' },
] as const;

export function voiceSourceFor(edition: string, evidence: string, value: unknown, subject?: string, actor?: number): VoiceSource | null {
	if (typeof value !== 'string' || value.length > 500 || !value.startsWith('https://') || /[\s\\\p{Cc}]/u.test(value)) return null;
	if (evidence === 'platform-cast-list') {
		return edition === 'zh-CN' && /^https:\/\/www\.bilibili\.com\/bangumi\/media\/md[1-9]\d*\/?$/.test(value) ? 'bilibili-mandarin' : null;
	}
	try {
		const url = new URL(value);
		if (evidence === 'secondary-compilation' || evidence === 'source-needed') {
			return value.startsWith('https://zh.wikipedia.org/wiki/') && /^\/wiki\/.+/.test(url.pathname) ? 'wikipedia-characters' : null;
		}
		const publisher = voicePublishers.find(p => p.host === url.hostname && p.kind === evidence);
		if (!publisher || !value.startsWith('https://' + publisher.host + '/') || url.search || url.username || url.password) return null;
		const path = decodeURIComponent(url.pathname);
		if (/[\\%?#\p{Cc}]/u.test(path) || /%2f/i.test(url.pathname) || !publisher.path.test(path)) return null;
		const reviewed = reviewedVoicePages.find(page => page.sourceUrl === url.origin + path);
		if (reviewed && (reviewed.edition !== edition || (subject != null && subject !== reviewed.subject) ||
			('actor' in reviewed && actor != null && actor !== reviewed.actor))) return null;
		return publisher.host;
	} catch {
		return null;
	}
}
