-- v0.47: how a follow-up was made (email, text or WhatsApp), for the contact log
ALTER TABLE followups ADD COLUMN via TEXT;   -- email | text | whatsapp | NULL (ticked Done without sending from admin)
