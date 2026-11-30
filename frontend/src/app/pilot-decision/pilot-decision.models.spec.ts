import {
  decisionFormModel,
  decisionIssues,
  decisionPayload,
  emptyDecisionModel,
} from './pilot-decision.models';

describe('Captura de decisión y oferta sin valores inventados', () => {
  it('conserva ausencia de decisión/oferta y deja todos los selectores vacíos', () => {
    const model = emptyDecisionModel();
    expect(decisionPayload(model)).toEqual({
      outcome: null,
      rationale: '',
      nextAction: '',
      conditions: '',
      offer: null,
    });
    model.offerIncluded = true;
    const offer = decisionPayload(model).offer!;
    expect([offer.amountMinor, offer.currency, offer.cadence, offer.response]).toEqual([
      null,
      null,
      null,
      null,
    ]);
    expect(decisionIssues(model)).toEqual([]);
    expect(decisionIssues(model, true).length).toBeGreaterThan(5);
  });
  it('distingue importe no observado de cero y calcula centavos sin redondeo binario', () => {
    const model = { ...emptyDecisionModel(), offerIncluded: true, amount: '0.29' };
    expect(decisionPayload(model).offer?.amountMinor).toBe(29);
    model.amount = '0';
    expect(decisionPayload(model).offer?.amountMinor).toBe(0);
    expect(decisionFormModel(decisionPayload(model)).amount).toBe('0.00');
    model.amount = '';
    expect(decisionPayload(model).offer?.amountMinor).toBeNull();
  });
  it('rechaza importes ambiguos, negativos, con más decimales o fuera de rango', () => {
    for (const amount of ['-1', '1e2', '1,20', '1.001', '100000000.01', 'NaN'])
      expect(
        decisionIssues({ ...emptyDecisionModel(), offerIncluded: true, amount }).length,
      ).toBeGreaterThan(0);
    expect(
      decisionIssues({ ...emptyDecisionModel(), offerIncluded: true, amount: '100000000.00' }),
    ).toEqual([]);
  });
});
