import assert from 'node:assert/strict';

// Use the browser's public Cognito flow with the existing disposable identity.
// Never pass the password to an app origin, redirect, shell or test assertion.
export async function nativeSignIn({ clientId, username, password }, request = fetch) {
  const response = await request('https://cognito-idp.us-east-1.amazonaws.com/', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: {
      'content-type': 'application/x-amz-json-1.1',
      'x-amz-target': 'AWSCognitoIdentityProviderService.InitiateAuth',
    },
    body: JSON.stringify({ AuthFlow: 'USER_PASSWORD_AUTH', ClientId: clientId, AuthParameters: { USERNAME: username, PASSWORD: password } }),
  });
  if (response.status !== 200) throw new Error('native_smoke_sign_in_failed');
  let result;
  try { result = await response.json(); } catch { throw new Error('native_smoke_invalid_response'); }
  const token = result?.AuthenticationResult?.AccessToken;
  if (result?.ChallengeName || !token) throw new Error('native_smoke_token_missing');
  return token;
}

export async function verifyNativeRoutes(base, html, script, request = fetch) {
  assert.ok(/<a\b[^>]*\bhref="\/acceso"[^>]*>\s*Entrar\b/.test(html), 'El acceso de la portada debe apuntar a /acceso');
  assert.ok(/<a\b[^>]*\bhref="\/registro"[^>]*>\s*Crear cuenta\b/.test(html), 'El alta de la portada debe apuntar a /registro');
  for (const path of ['/acceso', '/recuperar', '/registro']) {
    const page = await request(base + path, { redirect: 'manual', signal: AbortSignal.timeout(15000) });
    assert.equal(page.status, 200, `Ruta nativa ${path}`);
    assert.match(page.headers.get('content-type') || '', /text\/html/i);
    assert.ok((await page.text()).includes(`src="${script}"`), `Entrada de aplicación en ${path}`);
  }
}
