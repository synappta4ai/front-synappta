import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { unwrap } from '@utils/unwrap-api-response';
import { ProhancerRefineRequest, ProhancerRefineResponse } from '../interfaces';
import { ProhancerTranslateRequest, ProhancerTranslateResponse } from '../interfaces';
import { ProhancerApiRepository } from '../repositories/prohancer-api.repository';

/** Capa de negocio del refinador de prompts (Prohancer). */
@Injectable({ providedIn: 'root' })
export class ProhancerService {
  private readonly repository = inject(ProhancerApiRepository);

  refine(payload: ProhancerRefineRequest): Observable<ProhancerRefineResponse> {
    return unwrap(this.repository.refine(payload));
  }

  translate(payload: ProhancerTranslateRequest): Observable<ProhancerTranslateResponse> {
    return unwrap(this.repository.translate(payload));
  }
}
