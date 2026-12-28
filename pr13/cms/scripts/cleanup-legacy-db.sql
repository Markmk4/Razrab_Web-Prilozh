-- Очистка устаревших объектов БД от старого Express-бэкенда (папка legacy/server).
-- Перед выполнением убедитесь, что Strapi читает схему public (DATABASE_SCHEMA=public).
-- Скрипт безопасно запускать повторно.
--
-- Удаляются только пустые/неиспользуемые legacy-объекты:
--   * колонки public.warehouses.owner_id и public.warehouses.photo_url;
--   * таблица public.users (пользователи Strapi хранятся в public.up_users).
-- ВНИМАНИЕ: перед удалением проверьте, что в legacy-колонках и таблице users нет нужных данных.

BEGIN;

ALTER TABLE IF EXISTS public.warehouses DROP COLUMN IF EXISTS owner_id;
ALTER TABLE IF EXISTS public.warehouses DROP COLUMN IF EXISTS photo_url;

DO $$
BEGIN
  IF to_regclass('public.users') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.users LIMIT 1) THEN
      RAISE EXCEPTION 'Таблица public.users не пуста — удаление отменено. Перенесите данные вручную и повторите.';
    END IF;
    DROP TABLE public.users;
  END IF;
END
$$;

COMMIT;
