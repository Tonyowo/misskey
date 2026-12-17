/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { StoryObj } from '@storybook/vue3';
import { userDetailed } from '../../.storybook/fakes.js';
import MkCreatorRow from './MkCreatorRow.vue';

const user = userDetailed('42', 'sketchbook', null, 'Sketchbook');

export const Profile = {
	args: { item: { user, tag: 'Illustration', note: null } },
} satisfies StoryObj<typeof MkCreatorRow>;

export const Active = {
	args: { compact: true, item: { user, tag: null, note: null } },
} satisfies StoryObj<typeof MkCreatorRow>;
