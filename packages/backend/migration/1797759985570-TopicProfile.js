/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class TopicProfile1797759985570 {
	name = 'TopicProfile1797759985570';

	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "hashtag" ADD "topicTarget" varchar(128), ADD "topicProfile" jsonb');
		await queryRunner.query('CREATE INDEX "IDX_topic_target" ON "hashtag" ("topicTarget") WHERE "topicTarget" IS NOT NULL');
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "hashtag" DROP COLUMN "topicProfile", DROP COLUMN "topicTarget"');
	}
}
