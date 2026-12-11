import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiResponse } from '@interfaces/api.interface';
import { environment } from '@env/environment';
import { ProhancerRefineRequest, ProhancerRefineResponse } from '../interfaces';
import { ProhancerTranslateRequest, ProhancerTranslateResponse } from '../interfaces';

/** Única capa que toca HttpClient para el refinador de prompts. */
@Injectable({ providedIn: 'root' })
export class ProhancerApiRepository {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = environment.API_URL;

  refine(payload: ProhancerRefineRequest): Observable<ApiResponse<ProhancerRefineResponse>> {
    return this.http.post<ApiResponse<ProhancerRefineResponse>>(
      `${this.apiUrl}/writing-copilot/refine`,
      payload,
    );
  }

  translate(
    payload: ProhancerTranslateRequest,
  ): Observable<ApiResponse<ProhancerTranslateResponse>> {
    return this.http.post<ApiResponse<ProhancerTranslateResponse>>(
      `${this.apiUrl}/writing-copilot/translate`,
      payload,
    );
  }
}
