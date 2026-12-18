/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Keep in sync with isQuote. A local reply or quote is authored content even if its parent is remote.
export const keepProfileNote = `(note."userHost" IS NOT NULL OR note."renoteUserHost" IS NULL
	OR note.text IS NOT NULL OR note.cw IS NOT NULL OR note."replyId" IS NOT NULL OR note."hasPoll"
	OR cardinality(note."fileIds") > 0 OR jsonb_array_length(note."replyVisibleContents") > 0)`;

export type ProfileCounts = { id: string; followingCount: number; followersCount: number; notesCount: number };

export function localFollowerCountSql(alias: 'u' | '"user"'): string {
	return `CASE WHEN ${alias}."movedToUri" IS NULL THEN (SELECT count(*)::int FROM following f
			JOIN "user" v ON v.id = f."followerId" AND v.host IS NULL AND v."movedToUri" IS NULL
			WHERE f."followeeId" = ${alias}.id) ELSE 0 END`;
}

// Only for detailed local profiles. Do not overwrite the stored totals used by maintenance and federation.
export const profileCountsSql = `
	SELECT u.id,
		CASE WHEN u."movedToUri" IS NULL THEN (SELECT count(*)::int FROM following f
			JOIN "user" v ON v.id = f."followeeId" AND v.host IS NULL AND v."movedToUri" IS NULL
			WHERE f."followerId" = u.id) ELSE 0 END AS "followingCount",
		${localFollowerCountSql('u')} AS "followersCount",
		(SELECT count(*)::int FROM note WHERE note."userId" = u.id AND note."replyId" IS NULL
			AND ${keepProfileNote}) AS "notesCount"
	FROM "user" u WHERE u.host IS NULL AND u.id = ANY($1::varchar[])`;
