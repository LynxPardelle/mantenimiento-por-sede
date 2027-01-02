import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { AuthService, NativeAuthError } from './auth.service';
import { SignInPage } from './sign-in.page';

describe('Acceso propio de SedePulso', () => {
  async function page(authMode: 'cognito' | 'demo' = 'cognito') {
    const auth = {
      config: signal({ authMode, signupEnabled: false }),
      error: signal(''),
      initialize: vi.fn(async () => {}),
      signIn: vi.fn(async (_email: string, _password: string) => {}),
      finishNewPassword: vi.fn(async (_password: string) => {}),
      cancelNewPassword: vi.fn(),
    };
    TestBed.configureTestingModule({
      imports: [SignInPage],
      providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(SignInPage);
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

  it('ofrece acceso, registro y recuperación sin pedir una sesión previa', async () => {
    const { root, input, fill, submit, auth, navigate } = await page();
    expect(auth.initialize).toHaveBeenCalledOnce();
    expect(root.querySelector('a[href="/registro"]')?.textContent).toContain('Crear cuenta');
    expect(root.querySelector('a[href="/recuperar"]')?.textContent).toContain(
      'Olvidé mi contraseña',
    );
    expect(input('sign-in-email').autocomplete).toBe('username');
    expect(input('sign-in-password').autocomplete).toBe('current-password');
    expect(input('sign-in-submit').disabled).toBe(true);
    fill('sign-in-email', 'incompleto');
    fill('sign-in-password', 'EntradaPrueba!42');
    await submit();
    expect(auth.signIn).not.toHaveBeenCalled();
    fill('sign-in-email', 'Persona@example.com');
    await submit();
    expect(auth.signIn).toHaveBeenCalledWith('persona@example.com', 'EntradaPrueba!42');
    expect(navigate).toHaveBeenCalledWith('/app', { replaceUrl: true });
    expect(input('sign-in-password').value).toBe('');
  });

  it('impide el doble envío y no muestra detalles de errores inesperados', async () => {
    const { root, input, fill, auth, submit, navigate } = await page();
    let reject!: (cause: Error) => void;
    auth.signIn.mockImplementationOnce(() => new Promise<void>((_, fail) => (reject = fail)));
    fill('sign-in-email', 'persona@example.com');
    fill('sign-in-password', 'EntradaPrueba!42');
    const first = submit();
    const duplicate = submit();
    expect(auth.signIn).toHaveBeenCalledOnce();
    reject(new Error('Información privada del servidor'));
    await Promise.all([first, duplicate]);
    expect(root.querySelector('[role=alert]')?.textContent).toContain('No pudimos');
    expect(root.textContent).not.toContain('Información privada');
    expect(input('sign-in-password').value).toBe('');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('permite confirmar el correo desde el registro si la cuenta está pendiente', async () => {
    const { root, fill, submit, auth } = await page();
    auth.signIn.mockRejectedValueOnce(
      new NativeAuthError('unconfirmed', 'Falta verificar tu correo.'),
    );
    fill('sign-in-email', 'persona@example.com');
    fill('sign-in-password', 'EntradaPrueba!42');
    await submit();
    expect(root.querySelector('[role=alert]')?.textContent).toContain('Falta verificar');
    expect(root.querySelector('[role=alert] a[href="/registro"]')).not.toBeNull();
  });

  it('reemplaza una clave de invitación antes de conceder acceso', async () => {
    const { fill, input, submit, auth, navigate } = await page();
    auth.signIn.mockRejectedValueOnce(new NativeAuthError('temporary', 'Tu clave es temporal.'));
    fill('sign-in-email', 'persona@example.com');
    fill('sign-in-password', 'Invitacion!42');
    await submit();
    expect(navigate).not.toHaveBeenCalled();
    expect(input('sign-in-password')).toBeNull();
    expect(input('temporary-password').autocomplete).toBe('new-password');
    fill('temporary-password', 'NuevaPruebaSegura!42');
    fill('temporary-confirm-password', 'Diferente!');
    await submit();
    expect(auth.finishNewPassword).not.toHaveBeenCalled();
    fill('temporary-confirm-password', 'NuevaPruebaSegura!42');
    await submit();
    expect(auth.finishNewPassword).toHaveBeenCalledWith('NuevaPruebaSegura!42');
    expect(navigate).toHaveBeenCalledOnce();
  });

  it('cancela el desafío y limpia la clave temporal al volver', async () => {
    const { fill, input, submit, auth, navigate, fixture } = await page();
    auth.signIn.mockRejectedValueOnce(new NativeAuthError('temporary', 'Elige una contraseña.'));
    fill('sign-in-email', 'persona@example.com');
    fill('sign-in-password', 'Invitacion!42');
    await submit();
    input('temporary-cancel').click();
    await fixture.whenStable();
    expect(auth.cancelNewPassword).toHaveBeenCalledOnce();
    expect(input('sign-in-password').value).toBe('');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('la demostración local no solicita credenciales reales', async () => {
    const { root, auth } = await page('demo');
    expect(root.querySelector('form')).toBeNull();
    expect(auth.signIn).not.toHaveBeenCalled();
  });
});
