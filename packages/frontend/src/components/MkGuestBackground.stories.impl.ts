/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { StoryObj } from '@storybook/vue3';
import MkGuestBackground from './MkGuestBackground.vue';

export const Entrance = {
	render: () => ({
		components: { MkGuestBackground },
		template: '<div style="isolation: isolate; height: 100dvh"><MkGuestBackground/></div>',
	}),
} satisfies StoryObj<typeof MkGuestBackground>;
