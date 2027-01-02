import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { AuthService, NativeAuthError } from './auth.service';
import { PasswordResetPage } from './password-reset.page';

describe('Recuperación de la contraseña de SedePulso', () => {
  async function page(authMode: 'cognito' | 'demo' = 'cognito') {
    const auth = {
      initialize: vi.fn(async () => {}),
      error: signal(''),
      config: signal({ authMode, signupEnabled: false }),
      requestPasswordReset: vi.fn(async (_email: string) => {}),
      confirmPasswordReset: vi.fn(async (_email: string, _code: string, _password: string) => {}),
    };
    TestBed.configureTestingModule({
      imports: [PasswordResetPage],
      providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(PasswordResetPage);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const input = (id: string) => root.querySelector<HTMLInputElement>('#' + id)!;
    const fill = (id: string, value: string) => {
      input(id).value = value;
      input(id).dispatchEvent(new Event('input', { bubbles: true }));
    };
    const submit = async () => {
      root
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
      await fixture.whenStable();
    };
    return { auth, navigate, root, input, fill, submit, fixture };
  }

  it('solicita un código sin confirmar la existencia de una cuenta y limita reenvíos', async () => {
    const { root, input, fill, submit, auth } = await page();
    expect(input('reset-request').disabled).toBe(true);
    fill('reset-email', 'incompleto');
    await submit();
    expect(auth.requestPasswordReset).not.toHaveBeenCalled();
    fill('reset-email', 'Persona@example.com');
    await submit();
    expect(auth.requestPasswordReset).toHaveBeenCalledWith('persona@example.com');
    expect(root.querySelector('[role=status]')?.textContent).toContain('Si el correo');
    expect(input('reset-code').autocomplete).toBe('one-time-code');
    expect(input('reset-password').autocomplete).toBe('new-password');
    expect(root.querySelector<HTMLButtonElement>('.form-links button')?.disabled).toBe(true);
  });

  it('valida el código, los requisitos de la contraseña y su confirmación antes de guardar', async () => {
    const { input, fill, submit, auth, navigate } = await page();
    fill('reset-email', 'persona@example.com');
    await submit();
    fill('reset-code', '01234');
    fill('reset-password', 'corta');
    fill('reset-confirm-password', 'corta');
    await submit();
    expect(auth.confirmPasswordReset).not.toHaveBeenCalled();
    fill('reset-code', '012345');
    await submit();
    expect(auth.confirmPasswordReset).not.toHaveBeenCalled();
    fill('reset-password', 'CambioDePrueba!42');
    await submit();
    expect(auth.confirmPasswordReset).not.toHaveBeenCalled();
    fill('reset-confirm-password', 'CambioDePrueba!42');
    await submit();
    expect(auth.confirmPasswordReset).toHaveBeenCalledWith(
      'persona@example.com',
      '012345',
      'CambioDePrueba!42',
    );
    expect(navigate).toHaveBeenCalledWith('/acceso', {
      replaceUrl: true,
      state: { passwordReset: true },
    });
    expect(input('reset-code').value).toBe('');
    expect(input('reset-password').value).toBe('');
  });

  it('permite usar un código anterior y corregir uno vencido sin iniciar sesión', async () => {
    const { root, fixture, input, fill, submit, auth, navigate } = await page();
    fill('reset-email', 'persona@example.com');
    await fixture.whenStable();
    root.querySelector<HTMLButtonElement>('.form-links button')!.click();
    await fixture.whenStable();
    expect(auth.requestPasswordReset).not.toHaveBeenCalled();
    auth.confirmPasswordReset.mockRejectedValueOnce(
      new NativeAuthError('expired', 'Ese código venció.'),
    );
    fill('reset-code', '123456');
    fill('reset-password', 'CambioDePrueba!42');
    fill('reset-confirm-password', 'CambioDePrueba!42');
    await submit();
    expect(root.querySelector('[role=alert]')?.textContent).toContain('Ese código venció');
    expect(input('reset-code').value).toBe('');
    expect(navigate).not.toHaveBeenCalled();
    root.querySelector<HTMLButtonElement>('.form-links button:last-child')!.click();
    await fixture.whenStable();
    expect(input('reset-email').value).toBe('persona@example.com');
    expect(input('reset-password')).toBeNull();
  });

  it('no muestra la confirmación al alcanzar el límite de solicitudes', async () => {
    const { root, input, fill, submit, auth } = await page();
    auth.requestPasswordReset.mockRejectedValueOnce(
      new NativeAuthError('rate', 'Espera para volver a intentarlo.'),
    );
    fill('reset-email', 'persona@example.com');
    await submit();
    expect(root.querySelector('[role=alert]')?.textContent).toContain('Espera');
    expect(input('reset-request').disabled).toBe(true);
    expect(input('reset-code')).toBeNull();
    await submit();
    expect(auth.requestPasswordReset).toHaveBeenCalledOnce();
  });

  it('la demostración local no solicita un código', async () => {
    const { root, auth } = await page('demo');
    expect(root.querySelector('form')).toBeNull();
    expect(root.querySelector('a[href="/acceso"]')).not.toBeNull();
    expect(auth.requestPasswordReset).not.toHaveBeenCalled();
  });
});
