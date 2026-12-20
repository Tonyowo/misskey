/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkPersonProfiles1797603000000 {
	name = 'WorkPersonProfiles1797603000000'

	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE "community_person" (
			"key" varchar NOT NULL,
			"name" varchar NOT NULL DEFAULT '',
			"localizedName" varchar NOT NULL DEFAULT '',
			"originalName" varchar NOT NULL DEFAULT '',
			"aliases" text array NOT NULL DEFAULT '{}',
			"birthDate" varchar NOT NULL DEFAULT '',
			"image" varchar NOT NULL DEFAULT '',
			"summary" text NOT NULL DEFAULT '',
			"sourceUrl" varchar NOT NULL DEFAULT '',
			"searchText" varchar NOT NULL DEFAULT '',
			"fetchedAt" timestamptz,
			"sourceAvailable" boolean NOT NULL DEFAULT false,
			CONSTRAINT "PK_community_person_key" PRIMARY KEY ("key")
		)`)
		await queryRunner.query(`ALTER TABLE "community_work" ADD "relatedData" jsonb`)
		await queryRunner.query(`INSERT INTO "community_person" ("key", "name", "image", "searchText")
			SELECT "key", (array_agg("name" ORDER BY "name"))[1],
				COALESCE(max("image") FILTER (WHERE "image" <> ''), ''),
				lower(string_agg(DISTINCT "name", ' '))
			FROM (
				SELECT c->>'key' AS "key", c->>'name' AS "name", COALESCE(c->>'image', '') AS "image"
				FROM "community_work" w
				CROSS JOIN LATERAL jsonb_array_elements(COALESCE(w."staffData", '[]'::jsonb)) c
				UNION ALL
				SELECT 'bgm-' || (a->>'id'), a->>'name', COALESCE(a->>'image', '')
				FROM "community_work" w
				CROSS JOIN LATERAL jsonb_array_elements(COALESCE(w."castData", '[]'::jsonb)) r
				CROSS JOIN LATERAL jsonb_array_elements(COALESCE(r->'actors', '[]'::jsonb)) a
				WHERE a->>'id' ~ '^[1-9][0-9]{0,9}$'
			) people
			WHERE "key" ~ '^(bgm-[1-9][0-9]{0,9}|neo-[A-Za-z0-9]{22})$' AND "name" <> ''
			GROUP BY "key"
			ON CONFLICT ("key") DO NOTHING`)
	}

	async down(queryRunner) {
		await queryRunner.query(`ALTER TABLE "community_work" DROP "relatedData"`)
		await queryRunner.query(`DROP TABLE "community_person"`)
	}
}
