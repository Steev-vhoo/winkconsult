-- WiNK's social links (Dec 2026): Facebook, Instagram and the WhatsApp channel.
-- Fills each link only where it is still empty, so links already set in the dashboard are kept.
update settings
set value = jsonb_set(value, '{contact}',
      coalesce(value->'contact', '{}'::jsonb)
      || case when coalesce(value->'contact'->>'facebook', '') = '' then jsonb_build_object('facebook', 'https://www.facebook.com/share/19t6D6s9JE/') else '{}'::jsonb end
      || case when coalesce(value->'contact'->>'instagram', '') = '' then jsonb_build_object('instagram', 'https://www.instagram.com/wink.consult/') else '{}'::jsonb end
      || case when coalesce(value->'contact'->>'whatsappChannel', '') = '' then jsonb_build_object('whatsappChannel', 'https://whatsapp.com/channel/0029Vb92Mmi4Y9loXCLws021') else '{}'::jsonb end),
    updated_at = now()
where key = 'site';
