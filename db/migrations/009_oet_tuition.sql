-- WiNK now offers OET tuition alongside IELTS (Dec 2026).
-- Changes only the original wording, so text already edited in the dashboard is kept.
update services set title = 'IELTS & OET Tuition & Booking', updated_at = now()
where slug = 'ielts' and title = 'IELTS Tuition & Booking';

update services set summary = 'IELTS and OET lessons and exam booking to help you reach the score your destination needs.', updated_at = now()
where slug = 'ielts' and summary = 'IELTS lessons and exam booking to help you reach the score your destination needs.';

update services set whatsapp_message = 'Hello WiNK CONSULT, I''m interested in your IELTS or OET tuition.', updated_at = now()
where slug = 'ielts' and whatsapp_message = 'Hello WiNK CONSULT, I''m interested in your IELTS tuition.';

update services set body_md = replace(body_md,
    E'### Exam booking\nWe help you register for the right IELTS test. The type you need depends on your purpose and the country you''re taking it to.',
    E'### OET tuition\nOET (Occupational English Test) is the English test made for healthcare professionals, with a version for nurses. We prepare you for the grades you need to practise abroad. See open classes on our [Classes page](/classes).\n\n### Exam booking\nWe help you register for the right IELTS or OET test. The one you need depends on your purpose and the country you''re taking it to.'),
  updated_at = now()
where slug = 'ielts'
  and body_md like E'%### Exam booking\nWe help you register for the right IELTS test. The type you need depends on your purpose and the country you''re taking it to.%'
  and body_md not like '%### OET tuition%';

insert into faqs (category, question, answer_md, sort_order, published)
select 'IELTS', 'Should I take IELTS or OET?',
  'Both are English tests accepted for nursing registration in many countries. OET is made for healthcare professionals and uses healthcare situations. Message us and we''ll help you choose the right one for your destination.',
  coalesce((select max(sort_order) from faqs where category = 'IELTS'), 0) + 1, true
where exists (select 1 from faqs where category = 'IELTS')
  and not exists (select 1 from faqs where question = 'Should I take IELTS or OET?');

-- Home page and About text, if saved in Site settings with the original wording.
update settings set value = jsonb_set(value, '{hero,lead}', to_jsonb(replace(value->'hero'->>'lead', 'CBT and IELTS tuition', 'CBT, IELTS and OET tuition'))), updated_at = now()
where key = 'site' and value->'hero'->>'lead' like '%CBT and IELTS tuition%';

update settings set value = jsonb_set(value, '{about,mission}', to_jsonb(replace(value->'about'->>'mission', 'expert IELTS tuition', 'expert IELTS and OET tuition'))), updated_at = now()
where key = 'site' and value->'about'->>'mission' like '%expert IELTS tuition%';
