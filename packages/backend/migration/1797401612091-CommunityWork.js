/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class CommunityWork1797401612091 {
	name = 'CommunityWork1797401612091'

	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE "community_work" (
			"id" uuid NOT NULL PRIMARY KEY,
			"tag" varchar NOT NULL,
			"category" varchar NOT NULL,
			"parent" varchar NOT NULL,
			"categoryName" varchar NOT NULL,
			"title" varchar NOT NULL,
			"aliases" varchar NOT NULL,
			"cover" varchar NOT NULL,
			"description" varchar NOT NULL,
			"year" integer NOT NULL,
			"total" integer NOT NULL,
			"episodes" integer NOT NULL,
			"characters" text[] NOT NULL,
			"featured" boolean NOT NULL,
			"visible" boolean NOT NULL,
			"searchText" text NOT NULL,
			"position" integer NOT NULL
		)`);
		await queryRunner.query('CREATE UNIQUE INDEX "IDX_community_work_tag" ON "community_work" ("tag")');

		const [meta] = await queryRunner.query('SELECT "interestCategories" FROM "meta" ORDER BY "id" DESC LIMIT 1 FOR UPDATE');
		const categories = meta?.interestCategories ?? [];
		const roots = new Set(categories.filter(row => !row.parent && !row.hidden).map(row => row.id));
		let position = 0;
		for (const row of categories) {
			for (const work of row.works ?? []) {
				const visible = !row.hidden && (!row.parent || roots.has(row.parent));
				await queryRunner.query(`INSERT INTO "community_work"
					("id", "tag", "category", "parent", "categoryName", "title", "aliases", "cover", "description",
					 "year", "total", "episodes", "characters", "featured", "visible", "searchText", "position")
					VALUES (gen_random_uuid(),$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`, [
					work.tag.normalize('NFKC').toLowerCase(), row.id, row.parent, row.name, work.title?.trim() || work.tag,
					work.aliases?.trim() ?? '', work.cover ?? '', work.description, work.year ?? 0, work.total ?? 0,
					work.episodes ?? 0, work.characters, work.featured ?? false, visible,
					[work.tag, work.title, work.aliases, ...work.characters].join(' ').normalize('NFKC').toLowerCase(), position++,
				]);
			}
		}
	}

	async down(queryRunner) {
		await queryRunner.query('DROP TABLE "community_work"');
	}
}
