/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { groupPeople } from '@/pages/kuping-people.js';

test('group by source identity and preserve a second role without merging namesakes', () => {
	const person = { name: 'A', key: 'bgm-7', image: '', job: 'voice', character: 'X' };
	const grouped = groupPeople([person, { ...person, character: 'Y' }, { ...person, image: 'portrait', job: 'writer' }, { ...person, key: 'bgm-8' }]);
	expect(grouped).toHaveLength(2);
	expect(grouped[0]).toMatchObject({ image: 'portrait', jobs: ['voice', 'writer'] });
	expect(grouped[0].credits).toHaveLength(3);
	expect(person.image).toBe('');
});
