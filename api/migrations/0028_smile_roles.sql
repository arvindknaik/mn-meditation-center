-- v0.32: SMiLE roles. lead = SMiLE Coordinator with full control of the program (appoints assistants, publishes guidelines and training,
-- approves withdrawals). assistant = junior admin with limits (reviews registrations, programs; no publishing, withdrawals or appointing).
ALTER TABLE smile_coordinators ADD COLUMN role TEXT NOT NULL DEFAULT 'lead' CHECK (role IN ('lead', 'assistant'));
