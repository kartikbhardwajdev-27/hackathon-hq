-- Runs the watchdog on the server, so alerts fire even if every phone is closed.
create extension if not exists pg_cron;
select cron.schedule('minute-checks', '* * * * *', 'select public.run_minute_checks()');
