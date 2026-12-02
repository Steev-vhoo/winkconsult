-- Content corrections from WiNK (Dec 2026):
--   * MOH International Clearance can be done after school.
--   * The clearance must be approved before requesting NMC Foreign Verification.
--   * UK-NMC Registration: confirmed description (draft note removed).
--   * Research Work: for diploma, degree and master's programmes, not only nurses and midwives (draft note removed).
--   * Partner services: US Board Registration for Nurses (first), visa applications and business certificates added.
-- Replaces only the original wording, so text already edited in the dashboard is kept.
update services
set body_md = replace(body_md,
      'Depending on your cadre, clearance could be needed after school, after your rotation, or when you are permanently posted.',
      'Clearance can be done after school.'),
    updated_at = now()
where body_md like '%Depending on your cadre, clearance could be needed after school, after your rotation, or when you are permanently posted.%';

update faqs
set answer_md = 'Clearance can be done after school.', updated_at = now()
where answer_md = 'Depending on your cadre, it could be after school, after your rotation, or when you are permanently posted.';

update posts
set body_md = replace(body_md,
      'Depending on your cadre, it could be after school, after your rotation, or when you are permanently posted.',
      'Clearance can be done after school.'),
    updated_at = now()
where body_md like '%Depending on your cadre, it could be after school, after your rotation, or when you are permanently posted.%';

update services
set body_md = replace(body_md, 'Yes, you need your MOH International Clearance before requesting NMC Foreign Verification.', 'Yes, you need your MOH International Clearance approved before requesting NMC Foreign Verification.'), updated_at = now()
where body_md like '%Yes, you need your MOH International Clearance before requesting NMC Foreign Verification.%';

update services
set body_md = E'### How we help\nWe guide you through your UK-NMC registration and help you with your verification process, so you become eligible to sit your CBT and OSCE.', updated_at = now()
where slug = 'uk-nmc' and body_md = E'### How we help\nWe guide you through your UK-NMC registration, alongside your Ghana documents such as NMC verification and the Certificate of Good Standing.\n\n_Draft: WiNK to confirm the details for this service._';

update services
set summary = 'Support with research work for diploma, degree and master''s programmes.', updated_at = now()
where slug = 'research' and summary = 'Support with research work for nurses and midwives.';

update services
set body_md = E'### How we help\nWe support students on diploma, degree and master''s programmes with their research work, not just nurses and midwives. Ask us on WhatsApp about what you need.', updated_at = now()
where slug = 'research' and body_md = E'### How we help\nSupport with research work. Ask us on WhatsApp about what you need.\n\n_Draft: WiNK to confirm the details for this service._';

update services
set summary = 'Through trusted partners: US Board Registration for Nurses, OSCE & NCLEX tuition, visa applications, passports, birth and business certificates, bank statements, police reports and more.', updated_at = now()
where slug = 'partner-services' and summary = 'Through trusted partners: OSCE & NCLEX tuition, passports, birth certificates, bank statements, police reports and more.';

update services
set whatsapp_message = 'Hello WiNK CONSULT, I''d like help with partner services (e.g. US Board Registration, OSCE/NCLEX tuition, passport, police report).', updated_at = now()
where slug = 'partner-services' and whatsapp_message = 'Hello WiNK CONSULT, I''d like help with partner services (e.g. OSCE/NCLEX tuition, passport, police report).';

update services
set body_md = E'We have trustworthy partners who can help with:\n\n- US Board Registration for Nurses\n- OSCE & NCLEX tuition\n- Visa applications\n- Passports\n- Birth certificates\n- Business certificates\n- Bank statements\n- Police reports\n- And more', updated_at = now()
where slug = 'partner-services' and body_md = E'We have trustworthy partners who can help with:\n\n- OSCE & NCLEX tuition\n- Passports\n- Birth certificates\n- Bank statements\n- Police reports\n- And more';
