-- Maintenance only. Run with psql -X -v ON_ERROR_STOP=1 after saving the trigger DDL.
BEGIN;
SET LOCAL lock_timeout = '5s';
LOCK TABLE public.note IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
	IF EXISTS (SELECT FROM pg_trigger WHERE tgrelid = 'public.note'::regclass AND tgname = 'notes_insert_delete') THEN
		IF NOT EXISTS (
			SELECT FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
			WHERE t.tgrelid = 'public.note'::regclass AND t.tgname = 'notes_insert_delete'
			AND NOT t.tgisinternal AND t.tgtype = 13 AND t.tgnargs = 0
			AND p.proname = 'sync_user_notes_count' AND p.pronamespace = 'public'::regnamespace
		) THEN RAISE EXCEPTION 'Unexpected trigger definition; inspect manually'; END IF;
		DROP TRIGGER notes_insert_delete ON public.note;
	END IF;
END $$;
COMMIT;
