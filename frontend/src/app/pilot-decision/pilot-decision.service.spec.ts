import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { PilotDecisionService } from './pilot-decision.service';
import { testDecision, testDecisionContext } from './pilot-decision.fixture';
import { decisionPayload, emptyDecisionModel } from './pilot-decision.models';

describe('API de decisión privada', () => {
  const setup = () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    return {
      service: TestBed.inject(PilotDecisionService),
      http: TestBed.inject(HttpTestingController),
    };
  };
  it('consulta por sede sin caché de transferencia SSR', async () => {
    const { service, http } = setup();
    const promise = service.context('north');
    const req = http.expectOne('/api/v1/sites/north/pilot/decision');
    expect(req.request.transferCache).toBe(false);
    req.flush(testDecisionContext());
    expect((await promise).status).toBe('closed');
    http.verify();
  });
  it('envía captura/revisión y declaración explícita sin organización ni actor', async () => {
    const { service, http } = setup(),
      input = decisionPayload(emptyDecisionModel());
    const save = service.save('north', 0, input),
      put = http.expectOne('/api/v1/sites/north/pilot/decision');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ expectedRevision: 0, ...input });
    put.flush(testDecision());
    await save;
    const confirm = service.confirm('north', 1),
      post = http.expectOne('/api/v1/sites/north/pilot/decision/confirmation');
    expect(post.request.body).toEqual({ expectedRevision: 1, attested: true });
    post.flush(testDecision('confirmed'));
    await confirm;
    http.verify();
  });
  it('rechaza respuestas incompletas sin mostrar su contenido', async () => {
    const { service, http } = setup(),
      promise = service.context('north');
    const rejection = expect(promise).rejects.toThrow('pilot_decision_response_unavailable');
    http.expectOne('/api/v1/sites/north/pilot/decision').flush({ private: 'never render' });
    await rejection;
    http.verify();
  });
});
