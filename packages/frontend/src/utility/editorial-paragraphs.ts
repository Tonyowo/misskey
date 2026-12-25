/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Keep the writer's words intact. Skip quotes, titles and markup rather than
// introducing a paragraph break inside a name, link or attributed statement.
export function editorialParagraphs(text: string) {
	if (text.length < 120) return text;
	return text.split('\n').map(line => {
		if (line.length < 120 || /https?:|[#@＃＠`]|\$\[/iu.test(line)) return line;
		let best = 0;
		let depth = 0;
		for (let i = 0; i < line.length; i++) {
			if ('《「『（【“〈('.includes(line[i])) depth++;
			if ('》」』）】”〉)'.includes(line[i])) depth--;
			if (depth < 0) return line;
			const end = i + 1;
			if (depth || !'。！'.includes(line[i]) || end < 32 || line.length - end < 32) continue;
			if (!best || Math.abs(end - line.length / 2) < Math.abs(best - line.length / 2)) best = end;
		}
		return !depth && best ? line.slice(0, best) + '\n\n' + line.slice(best) : line;
	}).join('\n');
}
