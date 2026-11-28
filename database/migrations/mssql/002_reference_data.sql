-- Momentum — achievement catalogue (reference data, identical in both dialects)
INSERT INTO dbo.Achievements (Id, Name, Description, Icon, Tier, XpReward, SortOrder) VALUES
  ('first_step',   'First Step',       'Complete your first habit.',                                   'footprints', 'bronze', 25,  1),
  ('foundation',   'The Foundation',   'Maintain a seven-day streak on any habit.',                    'layers',     'bronze', 50,  2),
  ('unbreakable',  'Unbreakable',      'Maintain a thirty-day streak on any habit.',                   'shield',     'gold',   200, 3),
  ('renaissance',  'Renaissance',      'Complete habits across five different categories.',           'palette',    'silver', 100, 4),
  ('comeback',     'The Comeback',     'Return to a habit after missing scheduled days.',              'rotate-ccw', 'silver', 50,  5),
  ('century',      'Century',          'Complete one hundred habit occurrences.',                      'award',      'gold',   250, 6),
  ('reflective',   'Reflective',       'Write seven journal entries or reflections.',                  'notebook',   'bronze', 40,  7),
  ('self_aware',   'Self-Aware',       'Check in with your mood on seven different days.',             'smile',      'bronze', 40,  8),
  ('deep_focus',   'Deep Focus',       'Complete ten focus sessions.',                                  'timer',      'silver', 75,  9),
  ('goal_getter',  'Goal Getter',      'Complete a personal goal.',                                    'flag',       'silver', 100, 10);
