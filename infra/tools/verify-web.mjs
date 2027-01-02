import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyNativeRoutes } from './native-smoke.mjs';
import { aws, stackOutputs } from './aws.mjs';

const args = process.argv.slice(2);
const environment = args.includes('--environment') ? args[args.indexOf('--environment') + 1] : 'development';
if (!['development', 'testing', 'production'].includes(environment)) throw new Error('Ambiente no válido.');
const platform = stackOutputs(`sedepulso-${environment}-platform`);
const front = stackOutputs(`sedepulso-${environment}-frontend`);
const response = await fetch(front.AppUrl, { signal: AbortSignal.timeout(30000) });
assert.equal(response.status, 200, 'HTML público');
const html = await response.text();
assert.ok(html.includes('SedePulso'));
assert.ok(html.includes('Crear cuenta'), 'CTA de registro presente en HTML SSR');
const script = html.match(/<script[^>]+src="([^"]*main[-.][^"]+\.js)"/);
assert.ok(script, 'Entrada JavaScript presente');
const asset = await fetch(new URL(script[1], front.AppUrl), { signal: AbortSignal.timeout(30000) });
assert.equal(asset.status, 200);
assert.match(asset.headers.get('content-type'), /javascript/);
const configResponse = await fetch(`${front.AppUrl}/api/config`, { signal: AbortSignal.timeout(15000) });
assert.equal(configResponse.status, 200);
assert.match(configResponse.headers.get('cache-control'), /no-store/);
const config = await configResponse.json();
assert.equal(config.authMode, 'cognito');
assert.equal(config.region, 'us-east-1');
assert.equal(config.userPoolId, platform.UserPoolId);
assert.equal(config.clientId, platform.ClientId);
assert.equal(config.authDomain, platform.AuthDomain);
assert.equal(config.signupEnabled, true);
assert.equal(config.billingEnabled, false);
assert.equal(config.redirectUri, `${front.AppUrl}/auth/callback`);
const functionUrl = aws(['lambda', 'get-function-url-config', '--region', 'us-east-1', '--function-name', front.SsrFunctionName]).FunctionUrl;
assert.equal((await fetch(functionUrl, { signal: AbortSignal.timeout(15000) })).status, 403);
assert.equal((await fetch(`https://${front.StaticBucketName}.s3.us-east-1.amazonaws.com/${script[1].replace(/^\//, '')}`, { signal: AbortSignal.timeout(15000) })).status, 403);
await verifyNativeRoutes(front.AppUrl, html, script[1]);
const parameters = new URLSearchParams({ client_id: config.clientId, response_type: 'code', redirect_uri: config.redirectUri, scope: 'openid email profile' });
// Preserve Cognito redirects already in flight and the original recovery endpoint.
for (const path of ['/login', '/forgotPassword']) {
  assert.equal((await fetch(`${config.authDomain}${path}?${parameters}`, { signal: AbortSignal.timeout(15000) })).status, 200, `Cognito ${path} sigue disponible`);
}
const report = { product: 'SedePulso', environment, url: front.AppUrl, checkedAt: new Date().toISOString(), ssr: 200, staticAsset: 200, registration: 200, login: 200, passwordRecovery: 200, cognitoLogin: 200, cognitoPasswordRecovery: 200, signupEnabled: true, billingEnabled: false, directLambda: 403, directS3: 403 };
const out = join(dirname(fileURLToPath(import.meta.url)), '..', '.artifacts');
await mkdir(out, { recursive: true });
await writeFile(join(out, `web-${environment}.json`), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
