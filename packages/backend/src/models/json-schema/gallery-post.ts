/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export const packedGalleryPostSchema = {
	type: 'object',
	properties: {
		id: {
			type: 'string',
			optional: false, nullable: false,
			format: 'id',
			example: 'xxxxxxxxxx',
		},
		createdAt: {
			type: 'string',
			optional: false, nullable: false,
			format: 'date-time',
		},
		updatedAt: {
			type: 'string',
			optional: false, nullable: false,
			format: 'date-time',
		},
		userId: {
			type: 'string',
			optional: false, nullable: false,
			format: 'id',
		},
		user: {
			type: 'object',
			ref: 'UserLite',
			optional: false, nullable: false,
		},
		creation: {
			type: 'object', optional: true, nullable: true,
			properties: {
				coverId: { type: 'string', optional: true, nullable: false },
				pinned: { type: 'boolean', optional: true, nullable: false },
				showcase: { type: 'boolean', optional: true, nullable: false },
				seriesOrder: { type: 'number', optional: true, nullable: false },
				kind: { type: 'string', optional: false, nullable: false, enum: ['art', 'comic', 'cos', 'photo', 'review', 'other'] },
				rights: { type: 'string', optional: false, nullable: false, enum: ['original', 'fan', 'repost'] },
				credit: { type: 'string', optional: false, nullable: false },
				series: { type: 'string', optional: false, nullable: false },
				work: { type: 'string', optional: false, nullable: false },
				character: { type: 'string', optional: false, nullable: false },
				spoiler: { type: 'boolean', optional: false, nullable: false },
			},
		},
		title: {
			type: 'string',
			optional: false, nullable: false,
		},
		description: {
			type: 'string',
			optional: false, nullable: true,
		},
		fileIds: {
			type: 'array',
			optional: true, nullable: false,
			items: {
				type: 'string',
				optional: false, nullable: false,
				format: 'id',
			},
		},
		files: {
			type: 'array',
			optional: true, nullable: false,
			items: {
				type: 'object',
				optional: false, nullable: false,
				ref: 'DriveFile',
			},
		},
		tags: {
			type: 'array',
			optional: true, nullable: false,
			items: {
				type: 'string',
				optional: false, nullable: false,
			},
		},
		isSensitive: {
			type: 'boolean',
			optional: false, nullable: false,
		},
		likedCount: {
			type: 'number',
			optional: false, nullable: false,
		},
		isLiked: {
			type: 'boolean',
			optional: true, nullable: false,
		},
	},
} as const;
