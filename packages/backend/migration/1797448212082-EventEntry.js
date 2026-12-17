/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class EventEntry1797448212082 {
	name = 'EventEntry1797448212082';

	/**
	 * @param {QueryRunner} queryRunner
	 */
	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE "event_entry" ("announcementId" character varying(32) NOT NULL, "noteId" character varying(32) NOT NULL, "fingerprint" character varying(64) NOT NULL, "status" character varying(16) NOT NULL, "history" jsonb NOT NULL, CONSTRAINT "PK_504ff8954cb6b3339522051d30b" PRIMARY KEY ("announcementId", "noteId"))`);
		await queryRunner.query(`CREATE TABLE "discussion_visit" ("userId" character varying(32) NOT NULL, "noteId" character varying(32) NOT NULL, "lastId" character varying(32) NOT NULL, CONSTRAINT "PK_44d06d527207311929ef677b85f" PRIMARY KEY ("userId", "noteId"))`);
		await queryRunner.query(`ALTER TABLE "event_entry" ADD CONSTRAINT "FK_2859a31bc624f7fa9d0bffe87fc" FOREIGN KEY ("announcementId") REFERENCES "announcement"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
		await queryRunner.query(`ALTER TABLE "event_entry" ADD CONSTRAINT "FK_dd718852e44c2a8803fa2ad7c8c" FOREIGN KEY ("noteId") REFERENCES "note"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
		await queryRunner.query(`ALTER TABLE "discussion_visit" ADD CONSTRAINT "FK_af35c0da2a67e0b885f4e3a2124" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
		await queryRunner.query(`ALTER TABLE "discussion_visit" ADD CONSTRAINT "FK_4927a2ddceef88a7af87a6a1dd1" FOREIGN KEY ("noteId") REFERENCES "note"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
	}

	/**
	 * @param {QueryRunner} queryRunner
	 */
	async down(queryRunner) {
		await queryRunner.query(`ALTER TABLE "discussion_visit" DROP CONSTRAINT "FK_4927a2ddceef88a7af87a6a1dd1"`);
		await queryRunner.query(`ALTER TABLE "discussion_visit" DROP CONSTRAINT "FK_af35c0da2a67e0b885f4e3a2124"`);
		await queryRunner.query(`ALTER TABLE "event_entry" DROP CONSTRAINT "FK_dd718852e44c2a8803fa2ad7c8c"`);
		await queryRunner.query(`ALTER TABLE "event_entry" DROP CONSTRAINT "FK_2859a31bc624f7fa9d0bffe87fc"`);
		await queryRunner.query(`DROP TABLE "discussion_visit"`);
		await queryRunner.query(`DROP TABLE "event_entry"`);
	}
}
