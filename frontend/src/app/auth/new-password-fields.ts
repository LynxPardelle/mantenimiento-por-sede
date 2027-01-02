import { Component, input, signal, Signal } from '@angular/core';
import {
  disabled,
  form,
  FormField,
  maxLength,
  minLength,
  pattern,
  required,
  validate,
} from '@angular/forms/signals';

export function newPasswordForm(busy: Signal<boolean>) {
  return form(signal({ password: '', confirmation: '' }), (path) => {
    required(path.password);
    minLength(path.password, 14);
    maxLength(path.password, 256);
    pattern(path.password, /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9\s]).+$/);
    required(path.confirmation);
    validate(path.confirmation, ({ value, valueOf }) =>
      value() === valueOf(path.password) ? undefined : { kind: 'mismatch' },
    );
    disabled(path, () => busy());
  });
}

@Component({
  imports: [FormField],
  selector: 'app-new-password-fields',
  templateUrl: './new-password-fields.html',
  styles: [
    '.field { margin: 1.1rem 0; } .field input { min-height: 47px; font-size: .92rem; }',
    '.field small { display: block; margin-top: .35rem; font-size: .8rem; color: var(--ink); }',
    '.field .error-text { color: #773f2d; }',
  ],
})
export class NewPasswordFields {
  readonly fields = input.required<ReturnType<typeof newPasswordForm>>();
  readonly prefix = input.required<'reset' | 'temporary'>();
}
