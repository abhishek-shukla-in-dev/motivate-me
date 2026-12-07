-- Motivate Me: longer challenges. Two-week and three-week runs.
--
-- Content only: the schema already allows any length (duration_days > 0), and the
-- enrollment copies the length when someone joins. Rows that already exist are left alone.

insert into public.challenges (id, title, description, duration_days, xp_reward) values
  ('deep-read-14', 'Read 20 minutes a day', 'Read for twenty minutes every day for two weeks.', 14, 150),
  ('same-bedtime-14', 'Same bedtime for two weeks', 'Go to bed at the same time every night for two weeks.', 14, 150),
  ('move-15-21', 'Move for 15 minutes a day', 'Get your body moving for fifteen minutes every day for three weeks.', 21, 200),
  ('three-good-21', 'Three good things, every day', 'Write down three good things from your day, every day for three weeks.', 21, 200)
on conflict (id) do nothing;
