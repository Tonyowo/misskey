/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { StoryObj } from '@storybook/vue3';
import { note } from '../../.storybook/fakes.js';
import MkTimelineItem from './MkTimelineItem.vue';

export const Default = { args: { note: { ...note(), repliesCount: 0 } } } satisfies StoryObj<typeof MkTimelineItem>;
