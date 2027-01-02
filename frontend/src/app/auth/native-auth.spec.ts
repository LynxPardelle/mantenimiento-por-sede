import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService, authInterceptor } from './auth.service';

const endpoint = 'https://cognito-idp.us-east-1.amazonaws.com/';
const email = 'prueba@example.org';
const config = {
  authMode: 'cognito',
  region: 'us-east-1',
  userPoolId: 'us-east-1_pool',
  clientId: 'client',
  signupEnabled: false,
};
function result(overrides: object = {}) {
  const claims = {
    iss: endpoint + config.userPoolId,
    token_use: 'access',
    client_id: config.clientId,
    exp: Math.floor(Date.now() / 1000) + 600,
    ...overrides,
  };
  return {
    AuthenticationResult: {
      AccessToken: 'h.' + btoa(JSON.stringify(claims)) + '.s',
      ExpiresIn: 900,
      RefreshToken: 'no-persistir',
      IdToken: 'tampoco',
    },
  };
}

describe('Acceso de Cognito en SedePulso', () => {
  let auth: AuthService;
  let http: HttpTestingController;
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    sessionStorage.clear();
  });
  async function prepare(settings: object = config) {
    const init = auth.initialize();
    http.expectOne('/api/config').flush(settings);
    await init;
  }
  function request(name: string) {
    const req = http.expectOne({ url: endpoint, method: 'POST' });
    expect(req.request.headers.get('X-Amz-Target')).toBe(
      'AWSCognitoIdentityProviderService.' + name,
    );
    expect(req.request.headers.has('Authorization')).toBe(false);
    expect(req.request.redirect).toBe('error');
    expect(req.request.body.ClientId).toBe(config.clientId);
    return req;
  }

  it('permite entrar aunque no haya altas y sólo guarda el token de acceso', async () => {
    await prepare();
    const login = auth.signIn(' PRUEBA@Example.ORG ', ' sin recortar ');
    await Promise.resolve();
    const req = request('InitiateAuth');
    expect(req.request.body).toEqual({
      ClientId: 'client',
      AuthFlow: 'USER_PASSWORD_AUTH',
      AuthParameters: { USERNAME: email, PASSWORD: ' sin recortar ' },
    });
    const response = result();
    req.flush(response);
    await login;
    expect(auth.token()).toBe(response.AuthenticationResult.AccessToken);
    expect(Object.keys(JSON.parse(sessionStorage.getItem('sedepulso.session')!)).sort()).toEqual([
      'accessToken',
      'expiresAt',
      'native',
    ]);
    expect(sessionStorage.length).toBe(1);
    expect(localStorage.length).toBe(0);
  });
  it.each([{ iss: endpoint + 'other' }, { token_use: 'id' }, { client_id: 'other' }, { exp: 1 }])(
    'rechaza un token ajeno o vencido (%j)',
    async (claims) => {
      await prepare();
      const login = auth.signIn(email, 'test');
      await Promise.resolve();
      request('InitiateAuth').flush(result(claims));
      await expect(login).rejects.toMatchObject({ kind: 'unavailable' });
      expect(auth.token()).toBe('');
    },
  );
  it('no envía credenciales con configuración ajena', async () => {
    await prepare({ ...config, region: 'example.invalid' });
    await expect(auth.signIn(email, 'test')).rejects.toMatchObject({ kind: 'unavailable' });
    http.expectNone(() => true);
  });
  it('conserva el desafío temporal en memoria únicamente hasta resolverlo', async () => {
    await prepare();
    const login = auth.signIn(email, 'temporary');
    await Promise.resolve();
    request('InitiateAuth').flush({
      ChallengeName: 'NEW_PASSWORD_REQUIRED',
      Session: 'opaque',
      ChallengeParameters: { USER_ID_FOR_SRP: 'subject' },
    });
    await expect(login).rejects.toMatchObject({ kind: 'temporary' });
    expect(sessionStorage.length).toBe(0);
    const finished = auth.finishNewPassword('changed');
    await Promise.resolve();
    const req = request('RespondToAuthChallenge');
    expect(req.request.body).toEqual({
      ClientId: 'client',
      ChallengeName: 'NEW_PASSWORD_REQUIRED',
      Session: 'opaque',
      ChallengeResponses: { USERNAME: 'subject', NEW_PASSWORD: 'changed' },
    });
    req.flush(result());
    await finished;
    expect(auth.authenticated()).toBe(true);
    await expect(auth.finishNewPassword('again')).rejects.toMatchObject({ kind: 'expired' });
  });
  it('la recuperación exige seis dígitos y obliga a entrar con la contraseña nueva', async () => {
    await prepare();
    const reset = auth.requestPasswordReset(email);
    await Promise.resolve();
    const start = request('ForgotPassword');
    expect(start.request.body.Username).toBe(email);
    start.flush({ CodeDeliveryDetails: { DeliveryMedium: 'EMAIL' } });
    await reset;
    await expect(auth.confirmPasswordReset(email, '123', 'changed')).rejects.toMatchObject({
      kind: 'invalid',
    });
    const confirm = auth.confirmPasswordReset(email, '123456', 'changed');
    await Promise.resolve();
    const req = request('ConfirmForgotPassword');
    expect(req.request.body).toEqual({
      ClientId: 'client',
      Username: email,
      ConfirmationCode: '123456',
      Password: 'changed',
    });
    req.flush({});
    await confirm;
    expect(auth.authenticated()).toBe(false);
    expect(sessionStorage.length).toBe(0);
  });
  it('no revela si el correo existe al solicitar un cambio', async () => {
    await prepare();
    const reset = auth.requestPasswordReset(email);
    await Promise.resolve();
    request('ForgotPassword').flush(
      { __type: 'UserNotFoundException' },
      { status: 400, statusText: 'Bad Request' },
    );
    await expect(reset).resolves.toBeUndefined();
  });
  it.each([
    ['UserNotConfirmedException', 'unconfirmed'],
    ['PasswordResetRequiredException', 'reset'],
    ['NotAuthorizedException', 'invalid'],
    ['UserNotFoundException', 'invalid'],
    ['TooManyRequestsException', 'rate'],
    ['UnexpectedLambdaException', 'unavailable'],
  ])('traduce %s sin exponer detalles de Cognito', async (type, kind) => {
    await prepare();
    const login = auth.signIn(email, 'test');
    await Promise.resolve();
    request('InitiateAuth').flush(
      { __type: 'cognito#' + type, message: email },
      { status: 400, statusText: 'Bad Request' },
    );
    await expect(login).rejects.toMatchObject({
      kind,
      message: expect.not.stringContaining(email),
    });
    expect(auth.authenticated()).toBe(false);
  });
});
