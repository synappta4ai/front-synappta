import { formatDate } from '@angular/common';
import { inject, LOCALE_ID, Pipe, PipeTransform } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

export type AppDateMode = 'date' | 'time' | 'datetime';

/**
 * Formato de fecha único de la aplicación.
 *
 * Antes convivían `'short'`, `'medium'`, `'shortDate'` y `'dd MMM'` en la misma
 * pantalla («mar, nov 24» al lado de «mar, 24 nov»), así que dos tarjetas
 * vecinas mostraban la misma fecha de dos maneras distintas.
 *
 * Un solo formato por modo, respetando el idioma activo:
 * - `date`     → «24 nov 2026» / «Nov 24, 2026»
 * - `time`     → «14:35»
 * - `datetime` → «24 nov 2026, 14:35»
 */
@Pipe({ name: 'appDate', pure: false })
export class AppDatePipe implements PipeTransform {
  private readonly locale = inject(LOCALE_ID);
  private readonly translate = inject(TranslateService);

  transform(value: string | number | Date | null | undefined, mode: AppDateMode = 'date'): string {
    if (value === null || value === undefined || value === '') {
      return '—';
    }

    const pattern =
      mode === 'time' ? 'HH:mm' : mode === 'datetime' ? 'd MMM y, HH:mm' : 'd MMM y';

    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) {
      return '—';
    }

    // LOCALE_ID suele quedar en 'en-US' aunque la interfaz esté en español: el
    // idioma de la app manda y LOCALE_ID es solo el respaldo.
    const active = this.translate.getCurrentLang();
    const locale = active === 'es' || active === 'en' ? active : this.locale;

    return formatDate(date, pattern, locale);
  }
}
