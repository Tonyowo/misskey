/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

type Rule = string | string[];

export function renderRules(rules: Rule[]) {
	const literal: string[] = [];
	const advanced: string[] = [];
	for (const rule of rules) {
		if (typeof rule === 'string') advanced.push(rule);
		else if (rule.length === 1) literal.push(rule[0]);
		else advanced.push(rule.join(' '));
	}
	return { literal: literal.join('\n'), advanced: advanced.join('\n') };
}

export function parseRules(literal: string, advanced: string, original: Rule[]): Rule[] | number {
	const rules: Rule[] = literal.split('\n').map(line => line.trim()).filter(Boolean).map(line => [line]);
	// Retain grouped phrases inside existing AND rules, even when another line changes.
	const existing = original.filter(rule => typeof rule === 'string' || rule.length > 1);
	for (const [index, raw] of advanced.split('\n').entries()) {
		const line = raw.trim();
		if (!line) continue;
		const old = existing.findIndex(rule => (typeof rule === 'string' ? rule : rule.join(' ')).trim() === line);
		if (old !== -1) {
			rules.push(...existing.splice(old, 1));
			continue;
		}
		const match = line.match(/^\/(.+)\/(.*)$/);
		if (match) {
			try {
				new RegExp(match[1], match[2]);
			} catch {
				return index + 1;
			}
			rules.push(line);
		} else {
			rules.push(line.split(/\s+/));
		}
	}
	return rules;
}
