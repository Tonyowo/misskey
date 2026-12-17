/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

type Level = 0 | 1 | 2 | 3;

export function imageCompression(level: Level, width: number, height: number) {
	if (!level || !width || !height) return null;
	const edge = [0, 2560, 1600, 1125][level];
	const long = Math.max(width, height) >= Math.min(width, height) * 2.5;
	const extended = long ? [0, 16000, 12000, 8000][level] : edge;
	return {
		maxWidth: width > height ? extended : edge,
		maxHeight: height > width ? extended : edge,
		quality: [1, 0.94, 0.86, 0.75][level],
	};
}

export function videoDimensions(level: Level, width: number, height: number) {
	const edge = [0, 2560, 1920, 1280][level];
	if (!edge || Math.max(width, height) <= edge) return {};
	return width > height ? { width: edge } : { height: edge };
}
