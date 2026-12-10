import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiResponse } from '@interfaces/api.interface';
import { ProviderBalancesResponse } from '@interfaces/provider-balance.interface';
import { environment } from '@env/environment';

/** Única capa que toca HttpClient para los saldos de proveedores. */
@Injectable({ providedIn: 'root' })
export class ProviderBalanceApiRepository {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = environment.API_URL;

  balances(): Observable<ApiResponse<ProviderBalancesResponse>> {
    return this.http.get<ApiResponse<ProviderBalancesResponse>>(
      `${this.apiUrl}/credentials/balances`,
    );
  }
}
