/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class InterestCategories1797386515710 {
    name = 'InterestCategories1797386515710'

    async up(queryRunner) {
        await queryRunner.query('ALTER TABLE "meta" ADD "interestCategories" jsonb');
    }

    async down(queryRunner) {
        await queryRunner.query('ALTER TABLE "meta" DROP COLUMN "interestCategories"');
    }
}
