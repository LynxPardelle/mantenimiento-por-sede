import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { computed, inject, Injectable, PLATFORM_ID, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

export interface RuntimeConfig {
  authMode: 'demo' | 'cognito';
  region?: string;
  userPoolId?: string;
  clientId?: string;
  authDomain?: string;
  redirectUri?: string;
  logoutUri?: string;
  signupEnabled?: boolean;
}
export class NativeAuthError extends Error {
  constructor(
    readonly kind:
      | 'unconfirmed'
      | 'reset'
      | 'invalid'
      | 'rate'
      | 'unavailable'
      | 'expired'
      | 'password'
      | 'temporary',
    message: string,
  ) {
    super(message);
  }
}

type Operation =
  'InitiateAuth' | 'RespondToAuthChallenge' | 'ForgotPassword' | 'ConfirmForgotPassword';
interface CognitoResponse {
  AuthenticationResult?: { AccessToken?: string; ExpiresIn?: number };
  ChallengeName?: string;
  Session?: string;
  ChallengeParameters?: { USER_ID_FOR_SRP?: string; USERNAME?: string };
}
interface Session {
  native?: boolean;
  accessToken: string;
  expiresAt: number;
}
interface LoginTransaction {
  state: string;
  verifier: string;
  createdAt: number;
  redirectUri: string;
}
const sessionKey = 'sedepulso.session';
const demoKey = 'sedepulso.demo';
const transactionKey = 'sedepulso.login';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private invitation?: { username: string; session: string };
  readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly config = signal<RuntimeConfig | undefined>(undefined);
  readonly error = signal('');
  readonly loading = signal(false);
  private readonly session = signal<Session | undefined>(undefined);
  private readonly demo = signal(false);
  private initialization?: Promise<void>;
  readonly isDemo = computed(() => this.config()?.authMode === 'demo' && this.demo());
  readonly authenticated = computed(() => this.isDemo() || !!this.session());

  initialize(): Promise<void> {
    if (!this.browser) return Promise.resolve();
    if (this.initialization) return this.initialization;
    this.initialization = this.loadConfig().catch((error: unknown) => {
      this.initialization = undefined;
      this.error.set('No se pudo preparar el acceso. Vuelve a intentarlo.');
      throw error;
    });
    return this.initialization;
  }

  private async loadConfig(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const config = await firstValueFrom(
        this.http.get<RuntimeConfig>('/api/config', { timeout: 10000, transferCache: false }),
      );
      if (config.authMode !== 'demo' && config.authMode !== 'cognito')
        throw new Error('Configuración de acceso inválida');
      this.config.set(config);
      this.demo.set(config.authMode === 'demo' && sessionStorage.getItem(demoKey) === 'true');
      if (config.authMode !== 'demo') sessionStorage.removeItem(demoKey);
      const raw = sessionStorage.getItem(sessionKey);
      if (raw && config.authMode === 'cognito') {
        try {
          const restored = JSON.parse(raw) as Session;
          if (
            restored.expiresAt > Date.now() &&
            this.validAccessToken(restored.accessToken, config.clientId)
          )
            this.session.set(restored);
          else sessionStorage.removeItem(sessionKey);
        } catch {
          sessionStorage.removeItem(sessionKey);
        }
      }
    } finally {
      this.loading.set(false);
    }
  }

  enterDemo(): void {
    if (!this.browser || this.config()?.authMode !== 'demo')
      throw new Error('La demostración sólo está disponible en el entorno local.');
    sessionStorage.setItem(demoKey, 'true');
    this.demo.set(true);
  }

  token(): string {
    const current = this.session();
    if (!current || current.expiresAt <= Date.now()) {
      if (current) this.clearSession();
      return '';
    }
    return current.accessToken;
  }

  async login(): Promise<void> {
    await this.initialize();
    const config = this.config();
    if (!this.browser || config?.authMode !== 'cognito' || !config.clientId) return;
    await this.router.navigateByUrl(this.token() ? '/app' : '/acceso');
  }

  async signIn(email: string, password: string): Promise<void> {
    this.cancelNewPassword();
    const username = email.trim().toLowerCase();
    const response = await this.call('InitiateAuth', {
      AuthFlow: 'USER_PASSWORD_AUTH',
      AuthParameters: { USERNAME: username, PASSWORD: password },
    });
    if (response?.ChallengeName === 'NEW_PASSWORD_REQUIRED' && response.Session) {
      this.invitation = {
        username:
          response.ChallengeParameters?.USER_ID_FOR_SRP ||
          response.ChallengeParameters?.USERNAME ||
          username,
        session: response.Session,
      };
      throw new NativeAuthError('temporary', 'Elige una contraseña nueva para entrar.');
    }
    this.acceptAuthentication(response);
  }

  cancelNewPassword(): void {
    this.invitation = undefined;
  }

  async finishNewPassword(password: string): Promise<void> {
    const invitation = this.invitation;
    if (!invitation) throw invitationExpired();
    const response = await this.call('RespondToAuthChallenge', {
      ChallengeName: 'NEW_PASSWORD_REQUIRED',
      Session: invitation.session,
      ChallengeResponses: { USERNAME: invitation.username, NEW_PASSWORD: password },
    });
    if (this.invitation !== invitation) throw invitationExpired();
    this.cancelNewPassword();
    this.acceptAuthentication(response);
  }

  async requestPasswordReset(email: string): Promise<void> {
    await this.call('ForgotPassword', { Username: email.trim().toLowerCase() });
  }

  async confirmPasswordReset(email: string, code: string, password: string): Promise<void> {
    if (!/^\d{6}$/.test(code.trim()))
      throw new NativeAuthError('invalid', 'Introduce los seis dígitos del correo.');
    await this.call('ConfirmForgotPassword', {
      Username: email.trim().toLowerCase(),
      ConfirmationCode: code.trim(),
      Password: password,
    });
    this.clearSession();
  }

  private async call(operation: Operation, payload: object): Promise<CognitoResponse> {
    try {
      await this.initialize();
      const config = this.config();
      if (
        !this.browser ||
        config?.authMode !== 'cognito' ||
        !config.clientId ||
        config.region !== 'us-east-1' ||
        !config.userPoolId?.startsWith('us-east-1_')
      ) {
        throw unavailable();
      }
      return await firstValueFrom(
        this.http.post<CognitoResponse>(
          'https://cognito-idp.us-east-1.amazonaws.com/',
          { ClientId: config.clientId, ...payload },
          {
            headers: {
              'Content-Type': 'application/x-amz-json-1.1',
              'X-Amz-Target': 'AWSCognitoIdentityProviderService.' + operation,
            },
            timeout: 15000,
            transferCache: false,
            redirect: 'error',
          },
        ),
      );
    } catch (cause) {
      const name = cause instanceof HttpErrorResponse ? cause.error?.__type : undefined;
      const type = typeof name === 'string' ? name.split('#').pop() : undefined;
      if (
        operation === 'ForgotPassword' &&
        ['UserNotFoundException', 'InvalidParameterException', 'NotAuthorizedException'].includes(
          type || '',
        )
      )
        return {};
      if (operation === 'RespondToAuthChallenge' && type === 'NotAuthorizedException') {
        this.cancelNewPassword();
        throw invitationExpired();
      }
      throw authError(type);
    }
  }

  private acceptAuthentication(response: CognitoResponse): void {
    const result = response?.AuthenticationResult;
    if (response?.ChallengeName || !result?.AccessToken || !result.ExpiresIn) throw unavailable();
    this.saveSession(result.AccessToken, result.ExpiresIn, true);
  }

  // Sólo se canjean transacciones PKCE ya iniciadas en una versión anterior.
  async completeLogin(search: string): Promise<void> {
    if (!this.browser) return;
    const params = new URLSearchParams(search);
    const raw = sessionStorage.getItem(transactionKey);
    sessionStorage.removeItem(transactionKey);
    let transaction: LoginTransaction | undefined;
    try {
      transaction = raw ? (JSON.parse(raw) as LoginTransaction) : undefined;
    } catch {
      /* rejected below */
    }
    if (
      !transaction ||
      transaction.state !== params.get('state') ||
      !params.get('code') ||
      params.has('error') ||
      Date.now() - transaction.createdAt > 600000 ||
      transaction.createdAt > Date.now()
    ) {
      throw new Error(
        'La solicitud de acceso venció o no corresponde a esta pestaña. Inicia sesión de nuevo.',
      );
    }
    await this.initialize();
    const config = this.config();
    if (config?.authMode !== 'cognito' || !config.clientId)
      throw new Error('El acceso no está configurado.');
    const expectedRedirect = config.redirectUri || `${location.origin}/auth/callback`;
    if (
      transaction.redirectUri !== expectedRedirect ||
      new URL(expectedRedirect).origin !== location.origin
    )
      throw new Error('El destino del acceso cambió. Inicia sesión de nuevo.');
    const response = await firstValueFrom(
      this.http.post<{ access_token: string; expires_in: number }>(
        `${this.authOrigin(config)}/oauth2/token`,
        new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: config.clientId,
          code: params.get('code')!,
          redirect_uri: transaction.redirectUri,
          code_verifier: transaction.verifier,
        }).toString(),
        {
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          timeout: 15000,
          transferCache: false,
        },
      ),
    );
    this.saveSession(response.access_token, response.expires_in, false);
  }

  private saveSession(accessToken: string, duration: number, native: boolean): void {
    if (
      !this.validAccessToken(accessToken, this.config()?.clientId) ||
      !Number.isFinite(duration) ||
      duration <= 0
    )
      throw unavailable();
    const claims = accessClaims(accessToken);
    const expiresAt = Math.min(Number(claims['exp']) * 1000, Date.now() + duration * 1000);
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) throw unavailable();
    const session = { accessToken, expiresAt, native };
    sessionStorage.setItem(sessionKey, JSON.stringify(session));
    this.session.set(session);
  }

  logout(): void {
    const legacy = this.session() && !this.session()?.native;
    this.clearSession();
    if (!this.browser) return;
    sessionStorage.removeItem(transactionKey);
    const config = this.config();
    if (legacy && config?.authMode === 'cognito' && config.clientId) {
      const logoutUri = config.logoutUri || `${location.origin}/`;
      if (new URL(logoutUri).origin !== location.origin) {
        location.assign('/');
        return;
      }
      const url = new URL('/logout', this.authOrigin(config));
      url.search = new URLSearchParams({
        client_id: config.clientId,
        logout_uri: logoutUri,
      }).toString();
      location.assign(url.href);
    } else location.assign('/');
  }

  clearSession(): void {
    this.cancelNewPassword();
    this.session.set(undefined);
    this.demo.set(false);
    if (this.browser) {
      sessionStorage.removeItem(sessionKey);
      sessionStorage.removeItem(demoKey);
    }
  }

  private authOrigin(config: RuntimeConfig): string {
    if (!config.authDomain) throw new Error('Falta el dominio de acceso.');
    const domain = new URL(
      config.authDomain.includes('://') ? config.authDomain : `https://${config.authDomain}`,
    );
    if (domain.protocol !== 'https:' || domain.username || domain.password)
      throw new Error('El dominio de acceso debe usar HTTPS.');
    return domain.origin;
  }
  private validAccessToken(token: string, clientId?: string): boolean {
    try {
      const claims = accessClaims(token);
      // La validación criptográfica del JWT corresponde al autorizador de la API.
      const config = this.config();
      if (
        config?.userPoolId &&
        claims['iss'] !==
          'https://cognito-idp.' + config.region + '.amazonaws.com/' + config.userPoolId
      )
        return false;
      return (
        !!clientId &&
        Number.isFinite(claims['exp']) &&
        claims['token_use'] === 'access' &&
        claims['client_id'] === clientId &&
        Number(claims['exp']) * 1000 > Date.now()
      );
    } catch {
      return false;
    }
  }
}

function accessClaims(token: string): Record<string, unknown> {
  const encoded = token.split('.')[1];
  if (!encoded) throw new Error('Token inválido');
  return JSON.parse(atob(encoded.replace(/-/g, '+').replace(/_/g, '/'))) as Record<string, unknown>;
}
function unavailable(): NativeAuthError {
  return new NativeAuthError(
    'unavailable',
    'No pudimos completar la solicitud. Vuelve a intentarlo.',
  );
}
function invitationExpired(): NativeAuthError {
  return new NativeAuthError('expired', 'El acceso temporal venció. Inicia sesión de nuevo.');
}
function authError(type?: string): NativeAuthError {
  switch (type) {
    case 'UserNotConfirmedException':
      return new NativeAuthError('unconfirmed', 'Confirma tu correo antes de entrar.');
    case 'PasswordResetRequiredException':
      return new NativeAuthError('reset', 'Recupera tu contraseña para volver a entrar.');
    case 'NotAuthorizedException':
    case 'UserNotFoundException':
      return new NativeAuthError('invalid', 'Revisa tu correo y contraseña e inténtalo de nuevo.');
    case 'CodeMismatchException':
      return new NativeAuthError(
        'invalid',
        'El código no coincide. Revisa los seis dígitos del correo.',
      );
    case 'ExpiredCodeException':
      return new NativeAuthError('expired', 'El código venció. Solicita uno nuevo.');
    case 'InvalidPasswordException':
    case 'PasswordHistoryPolicyViolationException':
      return new NativeAuthError(
        'password',
        'Elige otra contraseña de al menos 14 caracteres con mayúscula, minúscula, número y símbolo.',
      );
    case 'TooManyRequestsException':
    case 'TooManyFailedAttemptsException':
    case 'LimitExceededException':
      return new NativeAuthError('rate', 'Espera unos minutos antes de volver a intentarlo.');
    default:
      return unavailable();
  }
}

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(AuthService);
  const token = request.url.startsWith('/api/v1/') ? auth.token() : '';
  return next(
    token ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : request,
  );
};

export const sessionGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.browser) return true;
  try {
    await auth.initialize();
  } catch {
    return router.parseUrl('/');
  }
  return auth.isDemo() || !!auth.token() ? true : router.parseUrl('/?session=required');
};
