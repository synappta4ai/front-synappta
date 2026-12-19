export type BalanceProvider = 'openrouter' | 'higgsfield';

export type ProviderBalanceStatus = 'ok' | 'usage_only' | 'not_configured' | 'error';

export interface ProviderBalance {
  provider: BalanceProvider | string;
  status: ProviderBalanceStatus | string;
  currency?: string;
  balance?: number;
  total?: number;
  used?: number;
  spent?: number;
  budget?: number;
  reason?: string;
  updated_at?: string;
}

export interface ProviderBalancesResponse {
  providers: ProviderBalance[];
}
