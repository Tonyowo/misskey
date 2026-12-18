/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { shallowRef } from 'vue';
import type { InjectionKey, ShallowRef } from 'vue';
import type { entities } from 'misskey-js';

// Keep cached catalogue pages in sync without discarding their loaded pages.
export const changedWorkScore = shallowRef<{ id: string; average: number; count: number }>();

// Only share public aggregates with the surrounding desktop layout.
type SidebarScore = Pick<entities.WorksRatingsResponse, 'average' | 'count' | 'distribution'> & { id: string };
export const sidebarScoreKey: InjectionKey<ShallowRef<SidebarScore | undefined>> = Symbol('sidebarScore');
