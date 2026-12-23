/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { HttpResponse, http } from 'msw';
import type { StoryObj } from '@storybook/vue3';
import { commonHandlers } from '../../.storybook/mocks.js';
import MkDiscipline from './MkDiscipline.vue';

const record = {
	id: '1', userId: '2', kind: 'mute', reason: 'Repeated posts', createdAt: new Date().toISOString(),
	expiresAt: new Date(Date.now() + 3600000).toISOString(), active: true,
};

export const Personal = {
	render: args => ({
		components: { MkDiscipline },
		setup: () => ({ args }),
		template: '<MkDiscipline v-bind="args"/>',
	}),
	parameters: {
		msw: {
			handlers: [
				http.post('/api/i/discipline', () => HttpResponse.json([record])),
				http.post('/api/admin/discipline', async ({ request }) => {
					const { action } = await request.json() as { action: string };
					return HttpResponse.json([action === 'pending' ? { ...record, appeal: 'Please review', canReview: true } : { ...record, canRevoke: true }]);
				}),
				...commonHandlers,
			],
		},
	},
} satisfies StoryObj<typeof MkDiscipline>;

export const Management = { ...Personal, args: { userId: '2', account: '@member' } } satisfies StoryObj<typeof MkDiscipline>;
export const Appeals = { ...Personal, args: { queue: true } } satisfies StoryObj<typeof MkDiscipline>;
