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
import { newPasswordForm, NewPasswordFields } from './new-password-fields';

@Component({
  selector: 'app-password-reset',
  imports: [RouterLink, FormField, NewPasswordFields],
  templateUrl: './password-reset.page.html',
  styleUrls: ['../registration/registration.page.css', './access.css'],
})
export class PasswordResetPage {
  private readonly router = inject(Router);
  protected readonly access = accessForm();
  protected readonly confirming = signal(false);
  protected readonly notice = signal('');
  protected readonly cooldown = signal(0);
  private timer?: ReturnType<typeof setInterval>;
  protected readonly account = form(signal({ email: '' }), (path) => {
    required(path.email);
    email(path.email);
    pattern(path.email, /^[^\s@]+@[^\s@]+\.[^\s@]+$/);
    maxLength(path.email, 254);
    disabled(path, () => this.access.busy());
  });
  protected readonly verification = form(signal({ code: '' }), (path) => {
    required(path.code);
    pattern(path.code, /^\d{6}$/);
    disabled(path, () => this.access.busy());
  });
  protected readonly replacement = newPasswordForm(this.access.busy);

  constructor() {
    this.access.destroy.onDestroy(() => {
      clearInterval(this.timer);
      this.clearSecrets();
    });
  }

  private clearSecrets(): void {
    this.verification.code().reset('');
    this.replacement().reset({ password: '', confirmation: '' });
  }

  private startCooldown(): void {
    clearInterval(this.timer);
    this.cooldown.set(60);
    this.timer = setInterval(() => {
      this.cooldown.update((remaining) => remaining - 1);
      if (this.cooldown() === 0) clearInterval(this.timer);
    }, 1000);
  }

  protected async request(event?: Event): Promise<void> {
    event?.preventDefault();
    const { available, busy, auth, clearError, showError, kind, destroy } = this.access;
    if (!available() || busy() || this.account().invalid() || this.cooldown()) return;
    this.notice.set('');
    clearError();
    busy.set(true);
    try {
      await auth.requestPasswordReset(this.account().value().email.trim().toLowerCase());
      if (destroy.destroyed) return;
      this.useCode();
      this.notice.set(
        'Si el correo corresponde a una cuenta, recibirás un código. Revisa también el correo no deseado.',
      );
      this.startCooldown();
    } catch (error) {
      if (destroy.destroyed) return;
      showError(error);
      if (kind() === 'rate') this.startCooldown();
    } finally {
      busy.set(false);
    }
  }

  protected useCode(): void {
    if (!this.access.available() || this.account().invalid()) return;
    this.clearSecrets();
    this.access.clearError();
    this.confirming.set(true);
    this.access.focusAfterRender(this.verification.code());
  }

  protected changeEmail(): void {
    if (this.access.busy()) return;
    this.clearSecrets();
    this.access.clearError();
    this.notice.set('');
    this.confirming.set(false);
    this.access.focusAfterRender(this.account.email());
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const { auth, available, busy, clearError, showError, kind, destroy, focusAfterRender } =
      this.access;
    if (
      !available() ||
      busy() ||
      !this.confirming() ||
      this.account().invalid() ||
      this.verification().invalid() ||
      this.replacement().invalid()
    )
      return;
    busy.set(true);
    clearError();
    this.notice.set('');
    try {
      await auth.confirmPasswordReset(
        this.account().value().email.trim().toLowerCase(),
        this.verification().value().code,
        this.replacement().value().password,
      );
      if (!destroy.destroyed) {
        this.clearSecrets();
        await this.router.navigateByUrl('/acceso', {
          replaceUrl: true,
          state: { passwordReset: true },
        });
      }
    } catch (error) {
      if (destroy.destroyed) return;
      showError(error);
      if (kind() === 'password') {
        this.replacement().reset({ password: '', confirmation: '' });
        focusAfterRender(this.replacement.password());
      } else {
        this.verification.code().reset('');
        focusAfterRender(this.verification.code());
      }
    } finally {
      busy.set(false);
    }
  }
}
