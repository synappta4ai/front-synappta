import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { ProviderBalance } from '@interfaces/provider-balance.interface';
import { unwrap } from '@utils/unwrap-api-response';
import { ProviderBalanceApiRepository } from '@repositories/provider-balance-api.repository';

/** Capa de negocio de los saldos de OpenRouter y Higgsfield. */
@Injectable({ providedIn: 'root' })
export class ProviderBalanceService {
  private readonly repository = inject(ProviderBalanceApiRepository);

  balances(): Observable<ProviderBalance[]> {
    return unwrap(this.repository.balances()).pipe(map((data) => data?.providers ?? []));
  }
}
