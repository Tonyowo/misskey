/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export const communityWorkSchema = {
	type: 'object',
	optional: false, nullable: false,
	properties: {
		sourceUrl: { type: 'string', optional: false, nullable: true },
		id: { type: 'string', optional: false, nullable: false },
		tag: { type: 'string', optional: false, nullable: false },
		category: { type: 'string', optional: false, nullable: false },
		parent: { type: 'string', optional: false, nullable: false },
		categoryName: { type: 'string', optional: false, nullable: false },
		title: { type: 'string', optional: false, nullable: false },
		mediaInfo: { type: 'string', optional: false, nullable: false },
		aliases: { type: 'string', optional: false, nullable: false },
		cover: { type: 'string', optional: false, nullable: false },
		description: { type: 'string', optional: false, nullable: false },
		year: { type: 'number', optional: false, nullable: false },
		total: { type: 'number', optional: false, nullable: false },
		episodes: { type: 'number', optional: false, nullable: false },
		characters: { type: 'array', optional: false, nullable: false, items: { type: 'string' } },
		featured: { type: 'boolean', optional: false, nullable: false },
	},
} as const;
