import { Component, inject, signal } from '@angular/core';
import {
  disabled,
  email,
  form,
  FormField,
  maxLength,
  pattern,
  required,
} from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { accessForm } from './access-form';
import { NativeAuthError } from './auth.service';
import { newPasswordForm, NewPasswordFields } from './new-password-fields';

@Component({
  selector: 'app-sign-in',
  imports: [RouterLink, FormField, NewPasswordFields],
  templateUrl: './sign-in.page.html',
  styleUrls: ['../registration/registration.page.css', './access.css'],
})
export class SignInPage {
  private readonly router = inject(Router);
  protected readonly access = accessForm();
  protected readonly temporary = signal(false);
  protected readonly resetComplete = signal(
    this.router.currentNavigation()?.extras.state?.['passwordReset'] === true,
  );
  protected readonly credentials = form(signal({ email: '', password: '' }), (path) => {
    required(path.email);
    email(path.email);
    pattern(path.email, /^[^\s@]+@[^\s@]+\.[^\s@]+$/);
    maxLength(path.email, 254);
    required(path.password);
    maxLength(path.password, 256);
    disabled(path, () => this.access.busy());
  });
  protected readonly replacement = newPasswordForm(this.access.busy);

  constructor() {
    this.access.destroy.onDestroy(() => {
      this.credentials().reset({ email: '', password: '' });
      this.replacement().reset({ password: '', confirmation: '' });
      if (this.temporary()) this.access.auth.cancelNewPassword();
    });
  }

  protected async enter(event: Event): Promise<void> {
    event.preventDefault();
    const { auth, busy, available, clearError, showError, destroy, focusAfterRender } = this.access;
    const replacing = this.temporary();
    if (busy() || !available() || (replacing ? this.replacement : this.credentials)().invalid())
      return;
    busy.set(true);
    clearError();
    this.resetComplete.set(false);
    try {
      if (replacing) {
        await auth.finishNewPassword(this.replacement().value().password);
      } else {
        const { email, password } = this.credentials().value();
        await auth.signIn(email.trim().toLowerCase(), password);
      }
      if (destroy.destroyed) return;
      this.temporary.set(false);
      await this.router.navigateByUrl('/app', { replaceUrl: true });
    } catch (cause) {
      if (destroy.destroyed) {
        if (cause instanceof NativeAuthError && cause.kind === 'temporary')
          auth.cancelNewPassword();
        return;
      }
      if (cause instanceof NativeAuthError && cause.kind === 'temporary') {
        this.temporary.set(true);
        focusAfterRender(this.replacement.password());
      } else {
        if (replacing && cause instanceof NativeAuthError && cause.kind === 'expired') {
          auth.cancelNewPassword();
          this.temporary.set(false);
        }
        showError(cause);
        focusAfterRender(
          this.temporary() ? this.replacement.password() : this.credentials.password(),
        );
      }
    } finally {
      if (!destroy.destroyed) {
        this.credentials.password().reset('');
        this.replacement().reset({ password: '', confirmation: '' });
        busy.set(false);
      }
    }
  }

  protected cancel(): void {
    if (this.access.busy()) return;
    this.access.auth.cancelNewPassword();
    this.replacement().reset({ password: '', confirmation: '' });
    this.access.clearError();
    this.temporary.set(false);
    this.access.focusAfterRender(this.credentials.password());
  }
}
