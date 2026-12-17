-- Round 3: what tapping your widget does, kept apart from notifications.
--   site    = open LEO in Safari (default)
--   refresh = open Scriptable, which refreshes the widget right away
--   app     = try to open LEO's home screen app (webapp:// link, works on some iPhones)
ALTER TABLE users ADD COLUMN widget_tap TEXT NOT NULL DEFAULT 'site';

-- 1 = sent quietly: the partner's widget and LEO update, but no notification pops up.
ALTER TABLE posts ADD COLUMN quiet INTEGER NOT NULL DEFAULT 0;
