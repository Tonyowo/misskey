/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * @typedef {import('typeorm').MigrationInterface} MigrationInterface
 * @typedef {import('typeorm').QueryRunner} QueryRunner
 */

/**
 * @class
 * @implements {MigrationInterface}
 */
export class ChatMessageReceipt1797292683510 {
    name = 'ChatMessageReceipt1797292683510'

    /**
     * @param {QueryRunner} queryRunner
     */
    async up(queryRunner) {
        await queryRunner.query(`CREATE TABLE "chat_message_receipt" ("fromUserId" character varying(32) NOT NULL, "clientMessageId" uuid NOT NULL, "messageId" character varying(32) NOT NULL, CONSTRAINT "PK_f90d3779df93968362e438187eb" PRIMARY KEY ("fromUserId", "clientMessageId"))`);
        await queryRunner.query(`ALTER TABLE "chat_message_receipt" ADD CONSTRAINT "FK_e64f11982f1d6f887d39bacbfc6" FOREIGN KEY ("fromUserId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    /**
     * @param {QueryRunner} queryRunner
     */
    async down(queryRunner) {
        await queryRunner.query(`ALTER TABLE "chat_message_receipt" DROP CONSTRAINT "FK_e64f11982f1d6f887d39bacbfc6"`);
        await queryRunner.query(`DROP TABLE "chat_message_receipt"`);
    }
}
