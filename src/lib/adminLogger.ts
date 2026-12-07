import { supabase } from '@/integrations/supabase/client';

interface LogActionParams {
  actionType: string;
  entityType: string;
  entityId?: string;
  details?: Record<string, any>;
}

export const logAdminAction = async ({ actionType, entityType, entityId, details }: LogActionParams) => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    await supabase.from('admin_action_logs').insert({
      admin_id: user.id,
      action_type: actionType,
      entity_type: entityType,
      entity_id: entityId || null,
      details: details || {},
    } as any);
  } catch (err) {
    console.error('Failed to log admin action:', err);
  }
};
