/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export const creationSchema = {
	type: 'object',
	additionalProperties: false,
	properties: {
		coverId: { type: 'string', format: 'misskey:id' },
		pinned: { type: 'boolean' },
		showcase: { type: 'boolean' },
		seriesOrder: { type: 'integer', minimum: 1, maximum: 9999 },
		kind: { type: 'string', enum: ['art', 'comic', 'cos', 'photo', 'review', 'other'] },
		rights: { type: 'string', enum: ['original', 'fan', 'repost'] },
		credit: { type: 'string', maxLength: 160, pattern: '^[^\\x00]*$' },
		series: { type: 'string', maxLength: 60, pattern: '^[^\\x00]*$' },
		work: { type: 'string', maxLength: 128, pattern: '^[^\\x00]*$' },
		character: { type: 'string', maxLength: 128, pattern: '^[^\\x00]*$' },
		spoiler: { type: 'boolean' },
	},
	required: ['kind', 'rights', 'credit', 'series', 'work', 'character', 'spoiler'],
} as const;

export const invalidCreation = {
	message: 'Supply author and source for reposts and a work for character topics.',
	code: 'INVALID_CREATION',
	id: 'cc89424b-e718-42bd-a4c8-23448b5111b7',
} as const;
