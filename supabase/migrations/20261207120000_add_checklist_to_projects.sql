-- Per-project onboarding checklist: [{ id, text, done, dueDate, responsible }].
-- NULL means never edited; the app then shows the standard items.
ALTER TABLE projects
ADD COLUMN IF NOT EXISTS checklist JSONB;
