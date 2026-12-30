export interface Budget {
  id: string;
  owner_type: '' | 'project' | 'user';
  owner_id: string;
  owner_name: string;
  amount_usd: number;
  currency: string;
  transferable: boolean;
  overspend_enabled: boolean;
  overspend_cap_pct: number;
  expires_at: string | null;
  applies_to_video: boolean;
  applies_to_image: boolean;
  active: boolean;
  created_by: number;
  creator_email?: string;
  created_at: string;
  updated_at: string;
  overspend_usd: number;
  cap_usd: number;
  spent_usd: number;
  balance_usd: number;
}

export interface CreateBudgetRequest {
  owner_type?: '' | 'project' | 'user';
  owner_id?: string;
  amount_usd: number;
  transferable?: boolean;
  overspend_enabled?: boolean;
  overspend_cap_pct?: number;
  expires_at?: string | null;
  applies_to_video?: boolean;
  applies_to_image?: boolean;
}

export interface UpdateBudgetRequest {
  owner_type?: 'project' | 'user';
  owner_id?: string;
  amount_usd?: number;
  transferable?: boolean;
  overspend_enabled?: boolean;
  overspend_cap_pct?: number;
  expires_at?: string | null;
  clear_expiry?: boolean;
  applies_to_video?: boolean;
  applies_to_image?: boolean;
  active?: boolean;
  reason?: string;
}

export interface BudgetMovement {
  id: string;
  budget_id: string;
  kind: string;
  amount_usd: number;
  estimated_usd: number;
  real_usd: number;
  actor_user_id: number;
  actor_user_name: string;
  project_id?: string;
  project_name?: string;
  task_id?: string;
  generation_log_id?: string;
  related_budget_id?: string;
  reason: string;
  balance_after: number;
  created_at: string;
}

export interface BudgetMovementsResponse {
  budget: Budget;
  movements: BudgetMovement[];
}

export interface BudgetCharge {
  id: string;
  budget_id: string;
  project_id?: string;
  generation_log_id?: string;
  task_id: string;
  modality: string;
  estimated_usd: number;
  real_usd: number;
  charged_usd: number;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface BudgetAlertRule {
  id: string;
  budget_id: string;
  threshold_pct: number;
  channel: string;
}
