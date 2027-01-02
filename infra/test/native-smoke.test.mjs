import assert from 'node:assert/strict';
import test from 'node:test';
import { nativeSignIn, verifyNativeRoutes } from '../tools/native-smoke.mjs';

const synthetic = { clientId: 'client', username: 'smoke@example.invalid', password: 'synthetic' };
test('public login smoke sends the ephemeral proof only to Cognito over HTTPS', async () => {
  const token = await nativeSignIn(synthetic, async (url, options) => {
    assert.equal(url, 'https://cognito-idp.us-east-1.amazonaws.com/');
    assert.equal(options.redirect, 'error');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers['x-amz-target'], 'AWSCognitoIdentityProviderService.InitiateAuth');
    assert.deepEqual(JSON.parse(options.body), {
      AuthFlow: 'USER_PASSWORD_AUTH', ClientId: synthetic.clientId,
      AuthParameters: { USERNAME: synthetic.username, PASSWORD: synthetic.password },
    });
    return Response.json({ AuthenticationResult: { AccessToken: 'access' } });
  });
  assert.equal(token, 'access');
});

test('an error, challenge or unexpected payload cannot complete the native smoke or disclose the body', async () => {
  for (const response of [
    new Response('synthetic', { status: 400 }), new Response('synthetic'),
    Response.json({ ChallengeName: 'NEW_PASSWORD_REQUIRED' }), Response.json({ AuthenticationResult: { IdToken: 'synthetic' } }),
  ]) await assert.rejects(nativeSignIn(synthetic, async () => response), error => /^native_smoke_\w+$/.test(error.message));
});

test('public smoke rejects old login, redirects and mixed frontend versions', async () => {
  const home = '<a href="/acceso">Entrar <span></span></a><a href="/registro">Crear cuenta</a>';
  const base = 'https://app.example.invalid';
  const shell = (entry = 'main-abc.js') => new Response(`<script src="${entry}"></script>`, { headers: { 'content-type': 'text/html' } });
  const paths = [];
  await verifyNativeRoutes(base, home, 'main-abc.js', async (url, options) => {
    paths.push(new URL(url).pathname);
    assert.equal(options.redirect, 'manual');
    return shell();
  });
  assert.deepEqual(paths, ['/acceso', '/recuperar', '/registro']);
  await assert.rejects(verifyNativeRoutes(base, home.replace('/acceso', '/login'), 'main-abc.js', shell), /acceso/);
  await assert.rejects(verifyNativeRoutes(base, home, 'main-abc.js', async () => Response.redirect(base)), /Ruta nativa/);
  await assert.rejects(verifyNativeRoutes(base, home, 'main-abc.js', async () => shell('old.js')), /Entrada de aplicación/);
});
