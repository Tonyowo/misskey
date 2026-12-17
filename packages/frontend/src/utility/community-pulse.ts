/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { $i } from '@/i.js';
import { misskeyApi } from '@/utility/misskey-api.js';

// Best-effort counters. A network failure must never interrupt the original action.
let day = '';
let opened = false;
let read = false;
const seen = new Map<string, Set<string>>();
let batch: string[] = [];
const counters = { impressions: 0, overlaps: 0, hides: 0, reports: 0, authors: 0 };
let timer: number | undefined;

export function pulseDay() {
	return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
}

function ready() {
	if (!$i || $i.isBot || window.navigator.doNotTrack === '1') return false;
	const today = $i.id + pulseDay();
	if (today !== day) {
		day = today;
		opened = read = false;
		seen.clear();
		batch = [];
		reset();
	}
	return true;
}

function reset() {
	window.clearTimeout(timer);
	timer = undefined;
	counters.impressions = counters.overlaps = counters.hides = counters.reports = counters.authors = 0;
}

function flush() {
	if (!ready()) return;
	const data = { ...counters, read };
	reset();
	void Promise.resolve().then(() => misskeyApi('i/community-pulse', data, undefined, AbortSignal.timeout?.(10000))).catch(() => {});
}

export function recordVisit(detail = false) {
	if (!ready() || window.document.hidden || (detail ? read : opened)) return;
	opened = true;
	if (detail) read = true;
	flush();
}

export function recordExposure(id: string, author: string, matches: boolean) {
	if (!ready() || seen.has(id)) return;
	seen.set(id, new Set());
	if (seen.size > 5000) seen.delete(seen.keys().next().value!);
	batch.push(author);
	counters.impressions++;
	if (matches) recordSignal(id, 'overlaps');
	if (batch.length === 20) {
		counters.authors = new Set(batch).size;
		batch = [];
		flush();
	} else {
		timer ??= window.setTimeout(flush, 3000);
	}
}

export function recordSignal(id: string, signal: 'overlaps' | 'hides' | 'reports') {
	if (!ready()) return;
	const flags = seen.get(id);
	if (!flags || flags.has(signal)) return;
	flags.add(signal);
	counters[signal]++;
	if (counters[signal] === 100 || signal === 'reports') flush();
	else timer ??= window.setTimeout(flush, 1000);
}

export function startPulse() {
	if (!$i) return;
	recordVisit();
	window.document.addEventListener('visibilitychange', () => {
		if (!window.document.hidden) recordVisit();
		else if (timer != null) flush();
	});
}
