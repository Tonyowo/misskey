/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

const essayTag = '酷评长评';

export function essayQuery(tag?: string) {
	return {
		query: [tag ? [essayTag, tag] : [essayTag]],
		publicOnly: true,
		reply: false,
		renote: false,
	};
}

export function essayFooter(tag: string, link: string) {
	return '\n\n#' + essayTag + ' #' + tag + '\n' + link;
}

// Store the complete post so the regular draft box can publish it too.
export function withEssayFooter(body: string, footer?: string) {
	return footer && body.trim() && !body.endsWith(footer) ? body + footer : body;
}

export function essayBody(text: string, footer?: string) {
	return footer && text.endsWith(footer) ? text.slice(0, -footer.length) : text;
}

export function discussionQuery(tag: string) {
	return { query: [[tag]], publicOnly: true, reply: false, renote: false };
}

export function isEssay(tags?: readonly string[]) {
	return tags?.includes(essayTag) ?? false;
}

// Keep the complete text readable in the regular draft box and older clients.
export function essayText(title: string, body: string) {
	return title.trim() ? title + '\n\n' + body : body;
}

export function restoreEssay(text: string, footer?: string, title?: string) {
	const body = essayBody(text, footer);
	const prefix = title && footer ? essayText(title, '') : '';
	return prefix && body.startsWith(prefix)
		? { title, body: body.slice(prefix.length) }
		: { title: '', body };
}
