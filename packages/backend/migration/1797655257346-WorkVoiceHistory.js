/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class WorkVoiceHistory1797655257346 {
	name = 'WorkVoiceHistory1797655257346'

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "community_work" ADD "voiceVersion" integer NOT NULL DEFAULT 0')
		await queryRunner.query(`CREATE TABLE "community_work_voice_history" (
			"workId" uuid NOT NULL,
			"version" integer NOT NULL,
			"key" varchar NOT NULL,
			"editorId" varchar NOT NULL,
			"username" varchar NOT NULL,
			"createdAt" TIMESTAMP WITH TIME ZONE NOT NULL,
			"rollbackOf" integer,
			"before" jsonb NOT NULL,
			"after" jsonb NOT NULL,
			PRIMARY KEY ("workId", "version"),
			CONSTRAINT "FK_voice_history_work" FOREIGN KEY ("workId") REFERENCES "community_work"("id") ON DELETE CASCADE
		)`)
		await queryRunner.query('CREATE INDEX "IDX_voice_history_pair" ON "community_work_voice_history" ("workId", "key", "version")')
	}

	async down(queryRunner) {
		await queryRunner.query('DROP TABLE "community_work_voice_history"')
		await queryRunner.query('ALTER TABLE "community_work" DROP COLUMN "voiceVersion"')
	}
}
