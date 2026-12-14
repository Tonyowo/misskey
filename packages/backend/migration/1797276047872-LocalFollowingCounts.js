/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class LocalFollowingCounts1797276047872 {
	name = 'LocalFollowingCounts1797276047872';

	async up(queryRunner) {
		await queryRunner.query(`
			CREATE OR REPLACE FUNCTION mk_local_follow_delta() RETURNS trigger LANGUAGE plpgsql AS $$
			DECLARE
				src varchar;
				dst varchar;
				delta integer;
				active integer;
			BEGIN
				IF TG_OP = 'INSERT' THEN
					src := NEW."followerId"; dst := NEW."followeeId"; delta := 1;
				ELSE
					src := OLD."followerId"; dst := OLD."followeeId"; delta := -1;
				END IF;
				-- Serialize opposite edges and moves without conflicting with FK key-share locks.
				SELECT count(*) FILTER (WHERE "movedToUri" IS NULL) INTO active FROM (
					SELECT "movedToUri" FROM "user" WHERE id IN (src, dst)
					ORDER BY id FOR NO KEY UPDATE
				) locked;
				-- Cascades have already been accounted for before the parent disappeared.
				IF active = 2 THEN
					UPDATE "user" SET "followingCount" = greatest(0, "followingCount" + delta) WHERE id = src AND host IS NULL;
					UPDATE "user" SET "followersCount" = greatest(0, "followersCount" + delta) WHERE id = dst AND host IS NULL;
				END IF;
				RETURN NULL;
			END $$;
			CREATE TRIGGER mk_local_follow_delta AFTER INSERT OR DELETE ON following
				FOR EACH ROW EXECUTE FUNCTION mk_local_follow_delta();

			CREATE OR REPLACE FUNCTION mk_local_follow_boundary() RETURNS trigger LANGUAGE plpgsql AS $$
			DECLARE delta integer;
			BEGIN
				IF TG_OP = 'DELETE' THEN
					IF OLD."movedToUri" IS NOT NULL THEN RETURN OLD; END IF;
					delta := -1;
				ELSE
					IF (OLD."movedToUri" IS NULL) = (NEW."movedToUri" IS NULL) THEN RETURN NEW; END IF;
					delta := CASE WHEN NEW."movedToUri" IS NULL THEN 1 ELSE -1 END;
					IF NEW.host IS NULL THEN
						NEW."followingCount" := 0;
						NEW."followersCount" := 0;
						IF delta = 1 THEN
							SELECT count(*) INTO NEW."followingCount" FROM following f JOIN "user" u ON u.id = f."followeeId"
								WHERE f."followerId" = OLD.id AND u."movedToUri" IS NULL;
							SELECT count(*) INTO NEW."followersCount" FROM following f JOIN "user" u ON u.id = f."followerId"
								WHERE f."followeeId" = OLD.id AND u."movedToUri" IS NULL;
						END IF;
					END IF;
				END IF;
				UPDATE "user" u SET "followingCount" = greatest(0, u."followingCount" + delta)
					FROM following f WHERE f."followeeId" = OLD.id AND f."followerId" = u.id
					AND u.id <> OLD.id AND u.host IS NULL AND u."movedToUri" IS NULL;
				UPDATE "user" u SET "followersCount" = greatest(0, u."followersCount" + delta)
					FROM following f WHERE f."followerId" = OLD.id AND f."followeeId" = u.id
					AND u.id <> OLD.id AND u.host IS NULL AND u."movedToUri" IS NULL;
				IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
				RETURN NEW;
			END $$;
			CREATE TRIGGER mk_local_follow_boundary BEFORE DELETE OR UPDATE OF "movedToUri" ON "user"
				FOR EACH ROW EXECUTE FUNCTION mk_local_follow_boundary();
		`);
	}

	async down(queryRunner) {
		await queryRunner.query(`
			DROP TRIGGER mk_local_follow_boundary ON "user";
			DROP TRIGGER mk_local_follow_delta ON following;
			DROP FUNCTION mk_local_follow_boundary();
			DROP FUNCTION mk_local_follow_delta();
		`);
	}
}
