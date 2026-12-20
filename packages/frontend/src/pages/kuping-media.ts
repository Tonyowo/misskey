/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { lang } from '@@/js/config.js';
import { i18n } from '@/i18n.js';

const kp = i18n.ts._kuping;
const fmt = i18n.tsx._kuping;
const labels = new Map([
	['地区', kp.mediaRegion], ['时长', kp.mediaRuntime], ['季', kp.mediaSeason], ['类型', kp.mediaGenre],
	['导演', kp.mediaDirector], ['制作', kp.mediaStudio], ['主演', kp.mediaActors], ['编剧', kp.mediaWriter],
	['作者', kp.mediaAuthor], ['原作', kp.mediaOriginal], ['作画', kp.mediaArt], ['插图', kp.mediaIllustrator],
	['出版社', kp.mediaPress], ['卷数', kp.mediaVolumes], ['话数', kp.mediaChapters], ['ISBN', kp.mediaIsbn],
	['页数', kp.mediaPages], ['开发', kp.mediaDeveloper], ['发行', kp.mediaPublisher], ['平台', kp.mediaPlatform],
]);
const genres = new Map([
	['rpg', kp.mediaGenreRpg],
	['action', kp.mediaGenreAction],
	['adventure', kp.mediaGenreAdventure],
	['drama', kp.mediaGenreDrama],
	['comedy', kp.mediaGenreComedy],
	['animation', kp.mediaGenreAnimation],
	['mystery', kp.mediaGenreMystery],
	['romance', kp.mediaGenreRomance],
	['sci-fi', kp.mediaGenreSciFi],
	['fantasy', kp.mediaGenreFantasy],
	['thriller', kp.mediaGenreThriller],
	['horror', kp.mediaGenreHorror],
	['crime', kp.mediaGenreCrime],
	['documentary', kp.mediaGenreDocumentary],
	['history', kp.mediaGenreHistory],
	['period-drama', kp.mediaGenrePeriodDrama],
	['family', kp.mediaGenreFamily],
	['war', kp.mediaGenreWar],
	['disaster', kp.mediaGenreDisaster],
	['sport', kp.mediaGenreSport],
	['role-playing', kp.mediaGenreRolePlaying],
]);
const systems = new Map(Object.entries({
	'xbox-series': 'Xbox Series', pc: 'PC', win: 'Windows', windows: 'Windows', switch: 'Switch', ps5: 'PS5', ps4: 'PS4', xbox: 'Xbox', ios: 'iOS', android: 'Android', mac: 'Mac',
}));
const regions = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames([lang], { type: 'region' }) : null;

function display(key: string, value: string) {
	if (key === '地区' && /^[A-Z]{2}$/.test(value)) return regions?.of(value) ?? value;
	if (key === '类型') return genres.get(value.toLowerCase()) ?? value;
	if (key === '平台') return systems.get(value.toLowerCase()) ?? value;
	const duration = key === '时长' && /^(\d+)h(?: (\d+)m)?$/.exec(value);
	if (duration) return fmt.mediaMinutesLong({ n: Number(duration[1]) * 60 + Number(duration[2] ?? 0) });
	if (/^\d+$/.test(value)) {
		if (key === '时长') return fmt.mediaMinutesLong({ n: Number(value) });
		if (key === '季') return fmt.mediaSeasonNumber({ n: Number(value) });
	}
	return value;
}

export function mediaProfile(text: string) {
	const fields = new Map<string, string>();
	const plain: string[] = [];
	for (const part of text.split(' · ')) {
		const index = part.indexOf('：');
		const key = part.slice(0, index);
		if (index <= 0 || !labels.has(key) || fields.has(key)) {
			plain.push(part);
			continue;
		}
		fields.set(key, part.slice(index + 1).split('、').map(value => display(key, value)).join('、'));
	}
	const summary = ['地区', '季', '时长'].map(key => fields.get(key)).filter(Boolean);
	const rows = [...fields].filter(([key]) => !['地区', '季', '时长', '类型'].includes(key))
		.map(([key, value]) => ({ label: labels.get(key), value }));
	const subtitle = [fields.get('类型'), ...plain].filter(Boolean).join(' · ');
	const platforms = fields.get('平台')?.split('、').filter(Boolean) ?? [];
	return { summary, subtitle, rows, platforms };
}

export function mediaLine(text: string) {
	const { summary, subtitle, rows } = mediaProfile(text);
	return [...summary, subtitle, ...rows.map(row => row.value)].filter(Boolean).join(' · ');
}

const jobs = new Map([
	['director', kp.mediaDirector], ['actor', kp.creditActor], ['writer', kp.mediaWriter],
	['author', kp.mediaAuthor], ['original', kp.mediaOriginal], ['art', kp.mediaArt],
	['illustrator', kp.mediaIllustrator], ['voice', kp.voiceCast],
	['characterDesign', kp.creditCharacterDesign], ['seriesComposition', kp.creditSeriesComposition],
	['music', kp.creditMusic], ['artDirector', kp.creditArtDirector],
	['chiefAnimationDirector', kp.creditChiefAnimationDirector], ['animationDirector', kp.creditAnimationDirector],
	['storyboard', kp.creditStoryboard], ['episodeDirector', kp.creditEpisodeDirector],
	['producer', kp.creditProducer], ['soundDirector', kp.creditSoundDirector],
	['colorDesign', kp.creditColorDesign], ['photographyDirector', kp.creditPhotographyDirector],
	['editing', kp.creditEditing], ['keyAnimation', kp.creditKeyAnimation],
	['design', kp.creditDesign], ['themeSong', kp.creditThemeSong],
]);

export function creditLabel(job: string) {
	return jobs.get(job) ?? job;
}

const relations = new Map([
	['prequel', kp.relationPrequel], ['sequel', kp.relationSequel], ['sideStory', kp.relationSideStory],
	['theatrical', kp.relationTheatrical], ['original', kp.relationOriginal], ['adaptation', kp.relationAdaptation],
	['series', kp.relationSeries], ['compilation', kp.relationCompilation], ['alternative', kp.relationAlternative],
	['sameWorld', kp.relationSameWorld], ['differentWorld', kp.relationDifferentWorld],
]);

export function relationLabel(relation: string) {
	return relations.get(relation) ?? relation;
}

export type RelationGroup = 'series' | 'crossMedia';

// Bangumi uses these explicit relations for source works and adaptations.
// Keep every other relation in the series group instead of guessing from titles.
const crossMediaRelations = new Set(['original', 'adaptation']);

export function relationGroup(relation: string): RelationGroup {
	return crossMediaRelations.has(relation) ? 'crossMedia' : 'series';
}
