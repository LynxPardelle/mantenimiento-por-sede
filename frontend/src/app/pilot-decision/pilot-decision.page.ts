import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { disabled, form, FormField, maxLength } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { displayLocalDate, Site } from '../maintenance/maintenance.models';
import { ReviewsContext, ReviewWeek } from '../pilot-reviews/pilot-reviews.models';
import { PilotReviewsService } from '../pilot-reviews/pilot-reviews.service';
import {
  DecisionContext,
  decisionFormModel,
  decisionIssues,
  decisionPayload,
  emptyDecisionModel,
  PilotDecision,
} from './pilot-decision.models';
import { PilotDecisionService } from './pilot-decision.service';

@Component({
  imports: [RouterLink, FormField],
  selector: 'app-pilot-decision',
  styleUrl: './pilot-decision.page.css',
  templateUrl: './pilot-decision.page.html',
})
export class PilotDecisionPage {
  readonly auth = inject(AuthService);
  private readonly service = inject(PilotDecisionService);
  private readonly reviewsService = inject(PilotReviewsService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  readonly sites = signal<Site[]>([]);
  readonly eligibleSites = computed(() =>
    this.sites().filter((site) => site.role === 'coordinator'),
  );
  readonly context = signal<DecisionContext | undefined>(undefined);
  readonly reviews = signal<ReviewsContext | undefined>(undefined);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly conflict = signal(false);
  readonly issues = signal<string[]>([]);
  readonly model = signal(emptyDecisionModel());
  readonly attestation = signal({ attested: false });
  private readonly savedSignature = signal(JSON.stringify(emptyDecisionModel()));
  readonly dirty = computed(() => JSON.stringify(this.model()) !== this.savedSignature());
  readonly confirmed = computed(() => this.context()?.decision?.status === 'confirmed');
  readonly canEdit = computed(
    () => this.context()?.enrollment?.status === 'enrolled' && !this.confirmed() && !this.busy(),
  );
  readonly confirmedReviews = computed(
    () => this.reviews()?.weeks.filter((w) => w.review?.status === 'confirmed').length ?? 0,
  );
  readonly decisionForm = form(this.model, (path) => {
    for (const key of ['rationale', 'nextAction', 'conditions', 'availableScope', 'terms'] as const)
      maxLength(path[key], 1000);
    for (const key of ['offerVersion', 'unit', 'decisionMakerRole'] as const)
      maxLength(path[key], 120);
    disabled(path, () => !this.canEdit());
  });
  readonly attestationForm = form(this.attestation, (path) =>
    disabled(path, () => !this.canEdit() || this.context()?.status !== 'closed'),
  );
  readonly localDate = displayLocalDate;
  readonly outcomeOptions = [
    { value: 'continue-pilot', label: 'Continuar Piloto' },
    { value: 'build-capability', label: 'Priorizar una capacidad' },
    { value: 'extend-evaluation', label: 'Ampliar la evaluación' },
    { value: 'stop', label: 'Detener la evaluación' },
  ];
  constructor() {
    afterNextRender(() => void this.initialize());
  }
  async initialize(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.auth.initialize();
      this.sites.set(await this.reviewsService.sites());
      const first = this.eligibleSites()[0];
      if (first) await this.load(first.id);
    } catch (error) {
      this.handleError(error, 'No se pudo consultar el cierre del piloto. Vuelve a intentarlo.');
    } finally {
      this.busy.set(false);
    }
  }
  async selectSite(event: Event): Promise<void> {
    const select = event.target as HTMLSelectElement;
    await this.changeSite(select.value);
    select.value = this.context()?.site.id || '';
  }
  async changeSite(site: string): Promise<void> {
    if (
      this.busy() ||
      site === this.context()?.site.id ||
      !this.eligibleSites().some((s) => s.id === site)
    )
      return;
    if (this.dirty()) {
      this.error.set('Guarda el borrador o recarga los datos guardados antes de cambiar de sede.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      await this.load(site);
    } catch (error) {
      this.handleError(error, 'No se pudo consultar la sede. Conservamos el cierre actual.');
    } finally {
      this.busy.set(false);
    }
  }
  async reload(): Promise<void> {
    if (this.busy()) return;
    const site = this.context()?.site.id;
    if (!site) return this.initialize();
    this.busy.set(true);
    this.error.set('');
    try {
      await this.load(site);
      this.notice.set('Datos guardados recuperados.');
    } catch (error) {
      this.handleError(error, 'No se pudo recargar. Conservamos tus valores.');
    } finally {
      this.busy.set(false);
    }
  }
  async saveDraft(): Promise<void> {
    if (!this.canEdit()) return;
    const issues = decisionIssues(this.model());
    if (issues.length) return this.showIssues(issues);
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    this.issues.set([]);
    try {
      await this.persistDraft();
      this.notice.set('Borrador de cierre guardado. Puedes retomarlo desde otro dispositivo.');
    } catch (error) {
      this.handleError(error, 'No se pudo guardar. Conservamos tus valores; vuelve a intentarlo.');
    } finally {
      this.busy.set(false);
    }
  }
  async confirm(): Promise<void> {
    if (!this.canEdit() || this.context()?.status !== 'closed') return;
    const issues = decisionIssues(this.model(), true);
    if (!this.attestation().attested)
      issues.push(
        'Declara que revisaste la evidencia disponible y tienes autoridad para registrar esta decisión.',
      );
    if (issues.length) return this.showIssues(issues);
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    this.issues.set([]);
    try {
      let record = this.context()!.decision;
      if (!record || this.dirty()) record = await this.persistDraft();
      this.acceptRecord(await this.service.confirm(this.context()!.site.id, record!.revision));
      this.notice.set(
        'Cierre confirmado. La decisión y sus condiciones quedan conservadas, sin cobros ni renovación automática.',
      );
    } catch (error) {
      this.handleError(
        error,
        'No pudimos comprobar la confirmación. Conservamos tu captura; vuelve a intentarlo para recuperar el resultado.',
      );
    } finally {
      this.busy.set(false);
    }
  }
  value(value: number | null, suffix = ''): string {
    return value === null
      ? 'Sin medir'
      : new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 }).format(value) + suffix;
  }
  rate(value: number | null): string {
    return this.value(value === null ? null : value * 100, ' %');
  }
  lastDay(end: string): string {
    return new Date(Date.parse(end + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
  }
  weekLabel(week: ReviewWeek): string {
    return week.review?.status === 'confirmed'
      ? 'Revisión confirmada'
      : week.review?.status === 'draft'
        ? 'Borrador sin confirmar'
        : week.status === 'future'
          ? 'Próxima'
          : 'Sin revisión confirmada';
  }
  lookupCount(week: ReviewWeek): string {
    const attempts = week.review?.historyAttempts;
    return !attempts?.length
      ? 'Sin medir'
      : attempts.filter((a) => a.success === true).length + ' de ' + attempts.length;
  }
  capturedTime(value: string, zone: string): string {
    return (
      new Intl.DateTimeFormat('es-MX', {
        timeZone: zone,
        dateStyle: 'medium',
        timeStyle: 'short',
        hourCycle: 'h23',
      }).format(new Date(value)) +
      ' (' +
      zone +
      ')'
    );
  }
  private async load(site: string): Promise<void> {
    const [context, reviews] = await Promise.all([
      this.service.context(site),
      this.reviewsService.context(site),
    ]);
    if (
      context.site.id !== reviews.site.id ||
      context.site.timeZone !== reviews.site.timeZone ||
      context.enrollment?.status !== reviews.enrollment?.status ||
      context.enrollment?.code !== reviews.enrollment?.code ||
      context.enrollment?.startDate !== reviews.enrollment?.startDate
    )
      throw new Error('pilot_decision_context_mismatch');
    this.context.set(context);
    this.reviews.set(reviews);
    this.model.set(context.decision ? decisionFormModel(context.decision) : emptyDecisionModel());
    this.savedSignature.set(JSON.stringify(this.model()));
    this.attestation.set({ attested: false });
    this.conflict.set(false);
    this.notice.set('');
    this.issues.set([]);
  }
  private acceptRecord(record: PilotDecision): void {
    const current = this.context(),
      period = current?.period;
    if (
      !current ||
      !period ||
      record.period.startDate !== period.startDate ||
      record.period.endDateExclusive !== period.endDateExclusive ||
      record.period.timeZone !== period.timeZone
    )
      throw new Error('pilot_decision_response_unavailable');
    this.context.set({ ...current, decision: record });
    this.model.set(decisionFormModel(record));
    this.savedSignature.set(JSON.stringify(this.model()));
    this.conflict.set(false);
  }
  private async persistDraft(): Promise<PilotDecision> {
    const current = this.context()!;
    const record = await this.service.save(
      current.site.id,
      current.decision?.revision ?? 0,
      decisionPayload(this.model()),
    );
    this.acceptRecord(record);
    return record;
  }
  private showIssues(issues: string[]): void {
    this.issues.set(issues);
    this.error.set('Revisa los datos indicados para continuar.');
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>('[role="alert"]')?.focus(),
      { injector: this.injector },
    );
  }
  private handleError(error: unknown, fallback: string): void {
    const status = error instanceof HttpErrorResponse ? error.status : 0;
    this.conflict.set(status === 409);
    this.error.set(
      status === 409
        ? 'El cierre cambió en otra sesión, el periodo aún no terminó o ya fue confirmado. Conservamos tus valores. Recarga la versión guardada para revisarla.'
        : status === 403 || status === 404
          ? 'Esta sede requiere acceso de coordinación. Revisa tu acceso desde la operación.'
          : fallback,
    );
  }
}
