-- Remove the "preview site" notice that early versions loaded as starting content.
-- Only that exact text is cleared, so a notice written by WiNK staff is kept.
update settings
set value = jsonb_set(value, '{banner}', '""'::jsonb), updated_at = now()
where key = 'site'
  and value->>'banner' = 'Preview site: some details are still being confirmed with WiNK.';
