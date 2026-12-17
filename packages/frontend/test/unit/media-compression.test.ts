/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { imageCompression, videoDimensions } from '@/utility/media-compression.js';

describe('media compression', () => {
	test('comic strips keep a readable short edge in both orientations', () => {
		expect(imageCompression(2, 3000, 12000)).toMatchObject({ maxWidth: 1600, maxHeight: 12000 });
		expect(imageCompression(2, 12000, 3000)).toMatchObject({ maxWidth: 12000, maxHeight: 1600 });
		expect(imageCompression(2, 1920, 1080)?.maxWidth).toBe(1600);
		expect(imageCompression(0, 1920, 1080)).toBeNull();
	});
	test('video uses one dimension and never upscales', () => {
		expect(videoDimensions(2, 3840, 2160)).toEqual({ width: 1920 });
		expect(videoDimensions(3, 1080, 1920)).toEqual({ height: 1280 });
		expect(videoDimensions(1, 640, 480)).toEqual({});
		expect(videoDimensions(0, 3840, 2160)).toEqual({});
	});
});
