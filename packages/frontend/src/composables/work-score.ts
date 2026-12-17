/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { shallowRef } from 'vue';

// Keep cached catalogue pages in sync without discarding their loaded pages.
export const changedWorkScore = shallowRef<{ id: string; average: number; count: number }>();
