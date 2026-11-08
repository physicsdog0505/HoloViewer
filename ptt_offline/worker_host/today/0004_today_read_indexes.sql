-- Additive read-path indexes for bounded Today lifecycle selection.
-- Applying this file to production requires separate Owner approval.
CREATE INDEX IF NOT EXISTS public_today_canonical_ended_at
  ON public_today_canonical(lifecycle_state, actual_end);
CREATE INDEX IF NOT EXISTS public_today_canonical_started_at
  ON public_today_canonical(lifecycle_state, actual_start);
CREATE INDEX IF NOT EXISTS public_today_canonical_scheduled_at
  ON public_today_canonical(lifecycle_state, scheduled_start);
