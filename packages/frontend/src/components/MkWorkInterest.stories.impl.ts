/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { StoryObj } from '@storybook/vue3';
import { http, HttpResponse } from 'msw';
import { commonHandlers } from '../../.storybook/mocks.js';
import MkWorkInterest from '@/components/MkWorkInterest.vue';

export const Default = {
	render: () => ({
		components: { MkWorkInterest },
		template: `<MkWorkInterest :work="{ id: '1', title: '星际穿越', category: 'film' }"/>`,
	}),
	parameters: {
		msw: {
			handlers: [
				...commonHandlers,
				http.post('/api/works/library', () => HttpResponse.json({ items: [], want: 0, doing: 0, done: 0, rated: 0 })),
				http.post('/api/works/rate', () => HttpResponse.json({ version: '1', reviewId: null })),
			],
		},
	},
} satisfies StoryObj<typeof MkWorkInterest>;
