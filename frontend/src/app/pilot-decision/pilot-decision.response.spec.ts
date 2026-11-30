import { decisionContextResponse, pilotDecisionResponse } from './pilot-decision.response';
import { testDecision, testDecisionContext } from './pilot-decision.fixture';

describe('Contrato privado del cierre', () => {
  it('acepta borradores y cierres con periodo completo de 28 días', () => {
    expect(pilotDecisionResponse(testDecision()).offer).toBeNull();
    const context = { ...testDecisionContext(), decision: testDecision('confirmed') };
    expect(decisionContextResponse(context, 'north').decision?.status).toBe('confirmed');
  });
  it('rechaza sedes ajenas, periodo incoherente y estado prematuro', () => {
    const c = testDecisionContext();
    expect(() => decisionContextResponse(c, 'other')).toThrow(
      'pilot_decision_response_unavailable',
    );
    expect(() => decisionContextResponse({ ...c, status: 'open' }, 'north')).toThrow();
    expect(() =>
      decisionContextResponse(
        { ...c, period: { ...c.period, endDateExclusive: '2026-11-28' } },
        'north',
      ),
    ).toThrow();
    expect(() =>
      pilotDecisionResponse({
        ...testDecision('confirmed'),
        confirmedAt: '2026-11-28T12:00:00.000Z',
      }),
    ).toThrow();
  });
  it('no acepta actores, claves privadas ni campos incompatibles en los DTO', () => {
    for (const extra of [{ createdBy: 'private' }, { pk: 'private' }, { confirmedFromRevision: 1 }])
      expect(() => pilotDecisionResponse({ ...testDecision(), ...extra })).toThrow();
    expect(() => pilotDecisionResponse({ ...testDecision(), outcome: 'subscribe' })).toThrow();
    expect(() =>
      decisionContextResponse({ ...testDecisionContext(), enrollment: null }, 'north'),
    ).toThrow();
  });
  it('conserva cero explícito y rechaza una oferta confirmada incompleta', () => {
    const offer = {
      version: 'v1',
      availableScope: 'Inventario e inspecciones.',
      unit: 'sede',
      amountMinor: 0,
      currency: 'MXN',
      cadence: 'monthly',
      terms: 'Sin cobros durante evaluación.',
      response: 'pending',
      decisionMakerRole: 'Dirección',
    };
    expect(pilotDecisionResponse({ ...testDecision('confirmed'), offer }).offer?.amountMinor).toBe(
      0,
    );
    expect(() =>
      pilotDecisionResponse({
        ...testDecision('confirmed'),
        offer: { ...offer, amountMinor: null },
      }),
    ).toThrow();
    expect(() =>
      pilotDecisionResponse({ ...testDecision(), offer: { ...offer, amountMinor: 0.1 } }),
    ).toThrow();
  });
});
