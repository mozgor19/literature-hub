-- Pending field operations that require approval from other article owners
CREATE TABLE pending_field_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action_type text NOT NULL CHECK (action_type IN ('move_up_delete', 'rename')),
  field_id uuid NOT NULL REFERENCES fields(id),
  initiated_by uuid NOT NULL REFERENCES users(id),
  new_name text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'completed', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

-- Per-user approval status for pending field actions
CREATE TABLE pending_field_action_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action_id uuid NOT NULL REFERENCES pending_field_actions(id) ON DELETE CASCADE,
  approver_id uuid NOT NULL REFERENCES users(id),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (action_id, approver_id)
);

-- Link notifications to pending actions
ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS pending_action_id uuid
    REFERENCES pending_field_actions(id) ON DELETE SET NULL;

-- RLS (server-side service role bypasses these; guards direct DB access)
ALTER TABLE pending_field_actions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Initiators and approvers can see pending actions"
  ON pending_field_actions FOR SELECT USING (
    initiated_by = auth.uid()
    OR id IN (
      SELECT action_id FROM pending_field_action_approvals
      WHERE approver_id = auth.uid()
    )
  );

ALTER TABLE pending_field_action_approvals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Approvers see their own rows"
  ON pending_field_action_approvals FOR SELECT USING (approver_id = auth.uid());
CREATE POLICY "Approvers can update their own row"
  ON pending_field_action_approvals FOR UPDATE USING (approver_id = auth.uid());
