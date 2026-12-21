/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { StoryObj } from '@storybook/vue3';
import MkVerification from './MkVerification.vue';

export const Personal = { args: { kind: 'personal' } } satisfies StoryObj<typeof MkVerification>;
export const Organization = { args: { kind: 'organization' } } satisfies StoryObj<typeof MkVerification>;
export const Official = { args: { kind: 'official' } } satisfies StoryObj<typeof MkVerification>;
export const Staff = { args: { kind: 'staff' } } satisfies StoryObj<typeof MkVerification>;
