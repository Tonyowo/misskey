/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { StoryObj } from '@storybook/vue3';
import MkProfileHeader from './MkProfileHeader.vue';
import { i18n } from '@/i18n.js';

export const Default = {
	render: args => ({
		components: { MkProfileHeader },
		setup: () => ({ args }),
		template: '<MkProfileHeader v-bind="args" />',
	}),
	args: { title: i18n.ts._community.myProfile },
} satisfies StoryObj<typeof MkProfileHeader>;
