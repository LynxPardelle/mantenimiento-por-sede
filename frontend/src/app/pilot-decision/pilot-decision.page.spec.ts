import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { PilotReviewsService } from '../pilot-reviews/pilot-reviews.service';
import { PilotDecisionPage } from './pilot-decision.page';
import { PilotDecisionService } from './pilot-decision.service';
import { closedReviewsContext, testDecision, testDecisionContext } from './pilot-decision.fixture';
import { DecisionContext, DecisionDraft, PilotDecision } from './pilot-decision.models';
import { ReviewsContext } from '../pilot-reviews/pilot-reviews.models';
import { testComparison, testWeeklyReview } from '../pilot-reviews/pilot-reviews.fixture';
import { routes } from '../app.routes';
import { serverRoutes } from '../app.routes.server';
import { RenderMode } from '@angular/ssr';
import { sessionGuard } from '../auth/auth.service';

describe('Cierre privado del piloto', () => {
  function setup(
    options: { context?: DecisionContext; reviews?: ReviewsContext; technician?: boolean } = {},
  ) {
    let current = options.context || testDecisionContext();
    const service = {
      context: vi.fn(async () => structuredClone(current)),
      save: vi.fn(async (_site: string, revision: number, input: DecisionDraft) => {
        const record = { ...testDecision(), ...input, revision: revision + 1 };
        current = { ...current, decision: record };
        return structuredClone(record);
      }),
      confirm: vi.fn(async (_site: string, revision: number) => {
        const record = {
          ...current.decision!,
          status: 'confirmed',
          revision: revision + 1,
          confirmedAt: '2026-11-30T12:00:00.000Z',
        } as PilotDecision;
        current = { ...current, decision: record };
        return structuredClone(record);
      }),
    };
    const reviews = {
      sites: vi.fn(async () => [
        { ...current.site, role: options.technician ? 'technician' : 'coordinator' },
      ]),
      context: vi.fn(async () => structuredClone(options.reviews || closedReviewsContext())),
    };
    TestBed.configureTestingModule({
      imports: [PilotDecisionPage],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { initialize: async () => {}, isDemo: () => false } },
        { provide: PilotReviewsService, useValue: reviews },
        { provide: PilotDecisionService, useValue: service },
      ],
    });
    return { fixture: TestBed.createComponent(PilotDecisionPage), service, reviews };
  }
  async function ready(fixture: ComponentFixture<PilotDecisionPage>) {
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.busy()).toBe(false));
    await fixture.whenStable();
  }
  function complete(page: PilotDecisionPage) {
    page.model.update((m) => ({
      ...m,
      outcome: 'continue-pilot',
      rationale: 'Revisamos la evidencia disponible.',
      nextAction: 'Acordar el siguiente alcance.',
      conditions: 'Sin condiciones adicionales acordadas.',
    }));
  }
  it('explica que el cierre registra una decisión y mantiene los cobros deshabilitados', async () => {
    const { fixture } = setup();
    await ready(fixture);
    expect(fixture.nativeElement.textContent).toContain('Cierre del piloto');
    expect(fixture.nativeElement.textContent).toContain('sin cobros');
    expect(fixture.nativeElement.querySelectorAll('.week-card').length).toBe(4);
    expect(fixture.componentInstance.model().offerIncluded).toBe(false);
    expect(fixture.componentInstance.model().amount).toBe('');
  });
  it('muestra sólo evidencia confirmada y conserva faltantes frente a ceros', async () => {
    const reviews = closedReviewsContext();
    reviews.weeks[0].review = testWeeklyReview('draft');
    reviews.weeks[0].review.summary = 'BORRADOR_PRIVADO_NO_EVIDENCIA';
    reviews.weeks[1].review = {
      ...testWeeklyReview('confirmed'),
      week: 2,
      period: reviews.weeks[1].period,
    };
    reviews.weeks[1].comparison = testComparison();
    reviews.weeks[1].comparison.history.reviewMedianSeconds = null;
    reviews.weeks[1].comparison.effortMinutes.total.review = 0;
    const { fixture } = setup({ reviews });
    await ready(fixture);
    const text = fixture.nativeElement.textContent;
    expect(text).not.toContain('BORRADOR_PRIVADO_NO_EVIDENCIA');
    expect(text).toContain('Sin medir');
    expect(text).toContain('0 min');
    expect(fixture.componentInstance.confirmedReviews()).toBe(1);
  });
  it('guarda y recupera borradores manteniendo valores ante error y revisión ante reintento', async () => {
    const { fixture, service } = setup();
    await ready(fixture);
    const page = fixture.componentInstance;
    complete(page);
    service.save.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    await page.saveDraft();
    expect(page.model().rationale).toContain('evidencia');
    await page.saveDraft();
    expect(service.save.mock.calls.map((c) => c[1])).toEqual([0, 0]);
    page.model.update((m) => ({ ...m, rationale: 'Local sin guardar' }));
    await page.reload();
    expect(page.model().rationale).toContain('evidencia');
    expect(page.dirty()).toBe(false);
  });
  it('exige declaración, conserva confirmación perdida y bloquea ediciones después', async () => {
    const { fixture, service } = setup();
    await ready(fixture);
    const page = fixture.componentInstance;
    complete(page);
    await page.confirm();
    expect(service.save).not.toHaveBeenCalled();
    expect(service.confirm).not.toHaveBeenCalled();
    page.attestation.set({ attested: true });
    service.confirm.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    await page.confirm();
    await page.confirm();
    expect(service.save).toHaveBeenCalledTimes(1);
    expect(service.confirm.mock.calls.map((c) => c[1])).toEqual([1, 1]);
    expect(page.confirmed()).toBe(true);
    await page.saveDraft();
    await page.confirm();
    expect(service.save).toHaveBeenCalledTimes(1);
    expect(service.confirm).toHaveBeenCalledTimes(2);
  });
  it('admite borradores antes del fin pero no permite confirmación prematura', async () => {
    const context = {
      ...testDecisionContext(),
      status: 'open' as const,
      checkedAt: '2026-11-20T12:00:00.000Z',
    };
    const { fixture, service } = setup({ context });
    await ready(fixture);
    const page = fixture.componentInstance;
    complete(page);
    page.attestation.set({ attested: true });
    await page.saveDraft();
    await page.confirm();
    expect(service.save).toHaveBeenCalledTimes(1);
    expect(service.confirm).not.toHaveBeenCalled();
  });
  it('preserva captura ante conflicto y exige recargar antes de cambiar una sede con cambios', async () => {
    const { fixture, service } = setup();
    await ready(fixture);
    const page = fixture.componentInstance;
    complete(page);
    page.sites.update((s) => [...s, { ...s[0], id: 'other' }]);
    await page.changeSite('other');
    expect(page.context()?.site.id).toBe('north');
    expect(service.context).toHaveBeenCalledTimes(1);
    service.save.mockRejectedValueOnce(new HttpErrorResponse({ status: 409 }));
    await page.saveDraft();
    expect(page.conflict()).toBe(true);
    expect(page.model().rationale).toContain('evidencia');
    await page.reload();
    expect(page.conflict()).toBe(false);
    expect(page.model().rationale).toBe('');
  });
  it('no consulta datos privados para técnicos o sin inscripción', async () => {
    const { fixture, service } = setup({ technician: true });
    await ready(fixture);
    expect(service.context).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Requiere coordinación');
  });
  it('explica la inscripción antes de permitir capturas', async () => {
    const { fixture, service } = setup({
      context: { ...testDecisionContext(), status: 'not-enrolled', period: null, enrollment: null },
      reviews: { ...closedReviewsContext(), enrollment: null, weeks: [] },
    });
    await ready(fixture);
    expect(fixture.nativeElement.textContent).toContain('Primero inscribe tu piloto');
    await fixture.componentInstance.saveDraft();
    expect(service.save).not.toHaveBeenCalled();
  });
  it('sirve la ruta privada con guardia de sesión y renderizado cliente', () => {
    expect(routes.find((r) => r.path === 'app/piloto/cierre')?.canActivate).toContain(sessionGuard);
    expect(serverRoutes.find((r) => r.path === 'app/piloto/cierre')?.renderMode).toBe(
      RenderMode.Client,
    );
  });
  it('serializa escrituras y bloquea selección de sede mientras guarda', async () => {
    const { fixture, service } = setup();
    await ready(fixture);
    const page = fixture.componentInstance;
    complete(page);
    const original = service.save.getMockImplementation()!;
    let finish!: () => void;
    const waiting = new Promise<void>((resolve) => (finish = resolve));
    service.save.mockImplementationOnce(async (...args) => {
      await waiting;
      return original(...args);
    });
    const first = page.saveDraft();
    page.sites.update((s) => [...s, { ...s[0], id: 'other' }]);
    await page.changeSite('other');
    await page.saveDraft();
    await page.confirm();
    expect(service.save).toHaveBeenCalledTimes(1);
    expect(service.confirm).not.toHaveBeenCalled();
    expect(page.context()?.site.id).toBe('north');
    finish();
    await first;
    expect(page.context()?.decision?.revision).toBe(1);
  });
  it('rechaza mezclar evidencia de otra inscripción y conserva el contexto actual', async () => {
    const { fixture, service } = setup();
    await ready(fixture);
    const page = fixture.componentInstance;
    service.context.mockResolvedValueOnce({
      ...testDecisionContext(),
      enrollment: { ...testDecisionContext().enrollment!, code: 'other-pilot' },
    });
    await page.reload();
    expect(page.error()).toContain('Conservamos tus valores');
    expect(page.context()?.enrollment?.code).toBe('pilot-example');
  });
});
