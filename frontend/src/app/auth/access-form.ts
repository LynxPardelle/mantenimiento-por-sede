import { afterNextRender, computed, DestroyRef, inject, Injector, signal } from '@angular/core';
import { AuthService, NativeAuthError } from './auth.service';

export function accessForm() {
  const auth = inject(AuthService);
  const destroy = inject(DestroyRef);
  const injector = inject(Injector);
  const available = computed(() => auth.config()?.authMode === 'cognito');
  const busy = signal(false);
  const error = signal('');
  const kind = signal<NativeAuthError['kind'] | undefined>(undefined);

  async function prepare(): Promise<void> {
    try {
      await auth.initialize();
    } catch {
      // AuthService exposes a safe, retryable configuration error.
    }
  }

  function clearError(): void {
    error.set('');
    kind.set(undefined);
  }

  function showError(cause: unknown): void {
    kind.set(cause instanceof NativeAuthError ? cause.kind : undefined);
    error.set(
      cause instanceof NativeAuthError
        ? cause.message
        : 'No pudimos completar la solicitud. Vuelve a intentarlo.',
    );
  }

  function focusAfterRender(field: { focusBoundControl(): void }): void {
    if (!destroy.destroyed) afterNextRender(() => field.focusBoundControl(), { injector });
  }

  afterNextRender(() => void prepare());
  return {
    auth,
    destroy,
    available,
    busy,
    error,
    kind,
    prepare,
    clearError,
    showError,
    focusAfterRender,
  };
}
