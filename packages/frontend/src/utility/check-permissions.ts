/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed } from 'vue';
import { instance } from '@/instance.js';
import { $i } from '@/i.js';

// A signed-in user must never inherit guest rights while account policies refresh.
const policies = computed(() => $i == null ? instance.policies : $i.policies);
export const notesSearchAvailable = computed(() => policies.value?.canSearchNotes === true);
export const usersSearchAvailable = computed(() => policies.value?.canSearchUsers === true);
export const canSearchNonLocalNotes = computed(() => instance.federation !== 'none' && instance.noteSearchableScope === 'global');
