-- Weeks now run Wednesday to Tuesday: move every weekly plan two days forward
-- (Monday sheets become Wednesday sheets). All sheets move together, so the
-- unique (teamId, weekStart) pairs stay unique.
UPDATE "WeeklyPlan" SET "weekStart" = "weekStart" + 2;
