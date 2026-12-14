/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import * as mfm from 'mfm-js';

function tags(text: string) {
	return mfm.parse(text).flatMap(node => node.type === 'hashtag' ? [node.props.hashtag] : []);
}

describe('Chinese hashtag boundaries', () => {
	test.each(Array.from('，。！？：；、“”‘’《》「」（）『』…'))('keeps %s outside the link', mark => {
		const source = `#番剧${mark}下一句。`;
		expect(tags(source)).toEqual(['番剧']);
		expect(mfm.toString(mfm.parse(source))).toBe(source);
	});

	test('keeps other MFM syntax intact', () => {
		expect(tags('#动画，#番剧。 #C++ #猫猫_日常')).toEqual(['动画', '番剧', 'C++', '猫猫_日常']);
		expect(tags('`#代码内` https://example.com/#abc ＃全角 <plain>#原文</plain>')).toEqual([]);
		expect(tags('\\#转义')).toEqual(['转义']);
	});
});
