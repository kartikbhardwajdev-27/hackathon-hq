-- Runs the watchdog on the server, so alerts fire even if every phone is closed.
create extension if not exists pg_cron;
select cron.schedule('minute-checks', '* * * * *', 'select private.run_minute_checks()');
-- The scheduler writes a line for every run. Keep one day of them.
select cron.schedule('clean-schedule-log', '30 0 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '1 day'$$);
