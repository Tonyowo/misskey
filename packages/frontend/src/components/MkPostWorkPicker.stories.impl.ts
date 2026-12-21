/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { StoryObj } from '@storybook/vue3';
import { http, HttpResponse } from 'msw';
import { commonHandlers } from '../../.storybook/mocks.js';
import MkPostWorkPicker from '@/components/MkPostWorkPicker.vue';

export const Default = {
	render: () => ({
		components: { MkPostWorkPicker },
		template: '<MkPostWorkPicker/>',
	}),
	parameters: {
		msw: {
			handlers: [
				...commonHandlers,
				http.post('/api/works/search', async ({ request }) => {
					const { query } = await request.json() as { query: string };
					const rows = [{ id: '1', title: '星际穿越', tag: '星际穿越', categoryName: '电影', year: 2014, cover: '' }];
					return HttpResponse.json(rows.filter(row => row.title.includes(query)));
				}),
			],
		},
	},
} satisfies StoryObj<typeof MkPostWorkPicker>;
