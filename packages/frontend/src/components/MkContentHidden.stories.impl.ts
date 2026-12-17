/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import MkContentHidden from './MkContentHidden.vue';
import type { StoryObj } from '@storybook/vue3';

export const Default = {
	render: args => ({ components: { MkContentHidden }, setup: () => ({ args }), template: '<MkContentHidden v-bind="args"/>' }),
	args: { rule: { kind: 'post', value: 'example', until: Date.now() + 86400000 } },
} satisfies StoryObj<typeof MkContentHidden>;
