-- The minimum is weekly (Wednesday…Tuesday), not daily. A filled day now carries the
-- status of its week so far: the sums from Wednesday up to that day against the minimums.
-- Recompute the stored statuses of every day once (current dictionary minimums).
WITH logs AS (
  SELECT l.id, l."userId", l.date,
         l.date - ((EXTRACT(ISODOW FROM l.date)::int - 3 + 7) % 7) AS week_start,
         EXISTS (SELECT 1 FROM "DailyEntry" e WHERE e."dailyLogId" = l.id AND e.value > 0) AS filled
  FROM "DailyLog" l
),
sums AS (
  SELECT a.id, x."minValue", x."fullValue",
         COALESCE((
           SELECT SUM(e.value)
           FROM logs b
           JOIN "DailyEntry" e ON e."dailyLogId" = b.id AND e."exerciseId" = x.id
           WHERE b."userId" = a."userId" AND b.week_start = a.week_start AND b.date <= a.date
         ), 0) AS total
  FROM logs a
  CROSS JOIN "Exercise" x
  WHERE x."isActive"
),
statuses AS (
  SELECT l.id,
         CASE
           WHEN NOT l.filled THEN 'NOT_FILLED'
           WHEN bool_or(s."fullValue" IS NOT NULL)
                AND bool_and(s.total >= COALESCE(s."fullValue", s."minValue")) THEN 'FULL_NORM'
           WHEN bool_and(s.total >= s."minValue") THEN 'MIN_MET'
           ELSE 'BELOW_MIN'
         END AS status
  FROM logs l
  JOIN sums s ON s.id = l.id
  GROUP BY l.id, l.filled
)
UPDATE "DailyLog" d
SET status = statuses.status::"DayStatus"
FROM statuses
WHERE statuses.id = d.id AND d.status <> statuses.status::"DayStatus";
