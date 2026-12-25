select cron.schedule('ump-map-sync', '17 */2 * * *', $$set statement_timeout = '10min'; select private.sync_all();$$);
select cron.schedule('ump-map-geocode', '*/2 * * * *', $$set statement_timeout = '110s'; select private.geocode_pending(20);$$);
select cron.schedule('ump-map-cron-cleanup', '5 3 * * *', $$delete from cron.job_run_details where end_time < now() - interval '14 days';$$);
