-- Round 4: when each person's widget last loaded, so the website can show "updated 3 min ago"
-- and mark notes that have reached the partner's widget.
CREATE TABLE widget_seen (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  seen_at INTEGER NOT NULL,   -- last time the widget loaded its data
  code_at INTEGER,            -- last time it loaded the self-updating widget code (the new loader)
  family TEXT                 -- widget size it last drew, e.g. medium or accessoryRectangular
);
