/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkFullCredits1797606630010 {
	name = 'WorkFullCredits1797606630010'

	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE "community_work_credit" (
			"id" uuid NOT NULL,
			"workId" uuid NOT NULL,
			"key" varchar NOT NULL,
			"name" varchar NOT NULL,
			"job" varchar NOT NULL,
			"character" varchar NOT NULL DEFAULT '',
			"image" varchar NOT NULL DEFAULT '',
			"position" integer NOT NULL,
			CONSTRAINT "PK_community_work_credit_id" PRIMARY KEY ("id"),
			CONSTRAINT "FK_community_work_credit_workId" FOREIGN KEY ("workId") REFERENCES "community_work"("id") ON DELETE CASCADE
		)`)
		await queryRunner.query(`CREATE INDEX "IDX_community_work_credit_work" ON "community_work_credit" ("workId", "position")`)
		await queryRunner.query(`CREATE INDEX "IDX_community_work_credit_key" ON "community_work_credit" ("key")`)
		await queryRunner.query(`CREATE UNIQUE INDEX "IDX_community_work_credit_identity" ON "community_work_credit" ("workId", "key", "job", "character")`)
		// Anime reads fall back to staffData until a full source fetch. Seeding summaries would suppress that fetch.
		await queryRunner.query(`INSERT INTO "community_work_credit"
			("id", "workId", "key", "name", "job", "character", "image", "position")
			SELECT gen_random_uuid(), w."id", credit.value->>'key', credit.value->>'name', credit.value->>'job',
				COALESCE(credit.value->>'character', ''), COALESCE(credit.value->>'image', ''), (credit.ordinality - 1)::integer
			FROM "community_work" w
			CROSS JOIN LATERAL jsonb_array_elements(COALESCE(w."staffData", '[]'::jsonb)) WITH ORDINALITY AS credit(value, ordinality)
			WHERE w.category <> 'anime' AND credit.value->>'key' ~ '^(bgm-[1-9][0-9]{0,9}|neo-[A-Za-z0-9]{22})$'
				AND COALESCE(credit.value->>'name', '') <> ''
				AND COALESCE(credit.value->>'job', '') <> ''
			ON CONFLICT ("workId", "key", "job", "character") DO NOTHING`)
	}

	async down(queryRunner) {
		await queryRunner.query(`DROP TABLE "community_work_credit"`)
	}
}
