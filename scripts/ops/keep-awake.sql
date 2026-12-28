-- Keeps the live site's server from falling asleep (ADR-065): Postgres itself opens a staff page and a parents' page every
-- 4 minutes, without a login, so each only answers "go to sign-in". Production only: the db-push workflow runs this file
-- after the migrations, and it may run any number of times. To stop the visits: select cron.unschedule('keep-awake');
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'keep-awake',
  '*/4 * * * *',
  $$select net.http_get(url => 'https://app.raizlearning.ae' || page, timeout_milliseconds => 10000)
    from unnest(array['/portals', '/family']) page$$
);

-- pg_cron keeps a line for every run and never deletes one
select cron.schedule(
  'keep-awake-history',
  '30 0 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$
);
