/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class CommunityPulse1797468138484 {
	name = 'CommunityPulse1797468138484';

	/**
	 * @param {QueryRunner} queryRunner
	 */
	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE "community_pulse" ("userId" character varying(32) NOT NULL, "day" date NOT NULL, "read" boolean NOT NULL DEFAULT false, "impressions" integer NOT NULL DEFAULT '0', "overlaps" integer NOT NULL DEFAULT '0', "hides" integer NOT NULL DEFAULT '0', "reports" integer NOT NULL DEFAULT '0', "batches" integer NOT NULL DEFAULT '0', "authors" integer NOT NULL DEFAULT '0', CONSTRAINT "PK_df84ebb36f53ef268a210a9e94e" PRIMARY KEY ("userId", "day"))`);
		await queryRunner.query(`CREATE INDEX "IDX_dbcca93638c5e159e46ea007e1" ON "community_pulse"  ("day") `);
		await queryRunner.query(`CREATE TABLE "community_review" ("week" date NOT NULL, "minutes" integer NOT NULL, "sampled" integer NOT NULL, "valid" integer NOT NULL, "decision" character varying(16) NOT NULL, "memo" character varying(500) NOT NULL, "revision" integer NOT NULL, CONSTRAINT "PK_4528fe45a213d2f56cf4c1e63e6" PRIMARY KEY ("week"))`);
		await queryRunner.query(`ALTER TABLE "abuse_user_report" ADD "helpful" boolean`);
		await queryRunner.query(`ALTER TABLE "community_pulse" ADD CONSTRAINT "FK_57fd07a81a0e3a9dff2a0aca138" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
	}

	/**
	 * @param {QueryRunner} queryRunner
	 */
	async down(queryRunner) {
		await queryRunner.query(`ALTER TABLE "community_pulse" DROP CONSTRAINT "FK_57fd07a81a0e3a9dff2a0aca138"`);
		await queryRunner.query(`ALTER TABLE "abuse_user_report" DROP COLUMN "helpful"`);
		await queryRunner.query(`DROP TABLE "community_review"`);
		await queryRunner.query(`DROP INDEX "public"."IDX_dbcca93638c5e159e46ea007e1"`);
		await queryRunner.query(`DROP TABLE "community_pulse"`);
	}
}
