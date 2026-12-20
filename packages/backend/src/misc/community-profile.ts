/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Keep in sync with isQuote. A local reply or quote is authored content even if its parent is remote.
export const keepHomeNote = `(note."renoteUserHost" IS NULL
	OR note.text IS NOT NULL OR note.cw IS NOT NULL OR note."replyId" IS NOT NULL OR note."hasPoll"
	OR cardinality(note."fileIds") > 0 OR jsonb_array_length(note."replyVisibleContents") > 0)`;

export const keepProfileNote = `(note."userHost" IS NOT NULL OR ${keepHomeNote})`;

export type ProfileCounts = { id: string; followingCount: number; followersCount: number; notesCount: number };

// Historical federation edges remain valid when outbound federation is disabled.
// Anonymous readers still follow the instance's visitor policy.
export function localPeersOnly(policy: string, viewer: unknown) {
	return viewer == null && policy !== 'all';
}

export function localFollowerCountSql(alias: 'u' | '"user"', localOnly: boolean): string {
	return `CASE WHEN ${alias}."movedToUri" IS NULL THEN (SELECT count(*)::int FROM following f
			JOIN "user" v ON v.id = f."followerId" AND v."movedToUri" IS NULL ${localOnly ? 'AND v.host IS NULL' : ''}
			WHERE f."followeeId" = ${alias}.id) ELSE 0 END`;
}

// Only for detailed local profiles. Do not overwrite the stored totals used by maintenance and federation.
export const profileCountsSql = (localOnly: boolean) => `
	SELECT u.id,
		CASE WHEN u."movedToUri" IS NULL THEN (SELECT count(*)::int FROM following f
			JOIN "user" v ON v.id = f."followeeId" AND v."movedToUri" IS NULL ${localOnly ? 'AND v.host IS NULL' : ''}
			WHERE f."followerId" = u.id) ELSE 0 END AS "followingCount",
		${localFollowerCountSql('u', localOnly)} AS "followersCount",
		(SELECT count(*)::int FROM note WHERE note."userId" = u.id AND note."replyId" IS NULL
			AND ${keepProfileNote}) AS "notesCount"
	FROM "user" u WHERE u.host IS NULL AND u.id = ANY($1::varchar[])`;
