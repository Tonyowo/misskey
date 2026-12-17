/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class GalleryCreation1797389944523 {
    name = 'GalleryCreation1797389944523'

    async up(queryRunner) {
        await queryRunner.query('ALTER TABLE "gallery_post" ADD "creation" jsonb');
    }

    async down(queryRunner) {
        await queryRunner.query('ALTER TABLE "gallery_post" DROP COLUMN "creation"');
    }
}
