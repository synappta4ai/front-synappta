import { Pipe, PipeTransform } from '@angular/core';
import { AbstractControl } from '@angular/forms';

@Pipe({
  name: 'formControlErrorClass',
  pure: false,
  standalone: true,
})
export class FormControlErrorClassPipe implements PipeTransform {
  transform(
    control: AbstractControl<unknown, unknown> | null,
    classError: string = 'ng-invalid ng-dirty',
  ): string | false {
    const existErrorAndTouched = control?.touched && control?.invalid;
    if (existErrorAndTouched) {
      return classError;
    }
    // `false`, no `''`: los inputs booleanos de PrimeNG usan `booleanAttribute`,
    // donde la cadena vacía se interpreta como atributo presente (true) y
    // marcaba todos los campos como inválidos desde el primer render.
    return false;
  }
}
