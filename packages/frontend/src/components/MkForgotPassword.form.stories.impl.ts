/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { StoryObj } from '@storybook/vue3';
import MkForgotPasswordForm from './MkForgotPassword.form.vue';

export const Recovery = {
	render: args => ({
		components: { MkForgotPasswordForm },
		setup: () => ({ args }),
		template: '<MkForgotPasswordForm v-bind="args" />',
	}),
} satisfies StoryObj<typeof MkForgotPasswordForm>;

export const Reset = {
	...Recovery,
	args: { token: 'storybook' },
} satisfies StoryObj<typeof MkForgotPasswordForm>;
