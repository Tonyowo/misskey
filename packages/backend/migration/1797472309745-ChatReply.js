/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class ChatReply1797472309745 {
	async up(queryRunner) {
		await queryRunner.query('ALTER TABLE "chat_message" ADD "replyId" character varying(32)');
	}

	async down(queryRunner) {
		await queryRunner.query('ALTER TABLE "chat_message" DROP COLUMN "replyId"');
	}
}
