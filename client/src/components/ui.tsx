import React from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Info,
  Lightbulb,
  Inbox,
  XCircle,
} from 'lucide-react';

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

/* ------------------------------------------------------------------ */
/* Badge                                                               */
/* ------------------------------------------------------------------ */

export type Tone = 'brand' | 'gold' | 'slate' | 'red' | 'amber' | 'blue';

const BADGE_TONE: Record<Tone, string> = {
  brand: 'badge-brand',
  gold: 'badge-gold',
  slate: 'badge-slate',
  red: 'badge-red',
  amber: 'badge-amber',
  blue: 'badge-blue',
};

export function Badge({
  tone = 'slate',
  children,
  className,
}: {
  tone?: Tone;
  children: React.ReactNode;
  className?: string;
}) {
  return <span className={cn(BADGE_TONE[tone], className)}>{children}</span>;
}

/** Maps the domain statuses used across the system to a consistent colour. */
export function StatusBadge({ status }: { status?: string | null }) {
  const value = (status ?? '').toUpperCase();
  const tone: Tone =
    value === 'ACTIVE' || value === 'APPROVED' || value === 'VERIFIED' || value === 'RELEASED'
      ? 'brand'
      : value === 'LOCKED' || value === 'PENDING' || value === 'PROVISIONAL'
      ? 'amber'
      : value === 'REJECTED' || value === 'INACTIVE'
      ? 'red'
      : 'slate';
  return <Badge tone={tone}>{value || '—'}</Badge>;
}

/* ------------------------------------------------------------------ */
/* Buttons                                                             */
/* ------------------------------------------------------------------ */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'gold';

const BUTTON_VARIANT: Record<ButtonVariant, string> = {
  primary: 'btn-primary',
  secondary: 'btn-secondary',
  ghost: 'btn-ghost',
  danger: 'btn-danger',
  gold: 'btn-gold',
};

export function Button({
  variant = 'primary',
  size,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: 'sm';
}) {
  return (
    <button
      className={cn(BUTTON_VARIANT[variant], size === 'sm' && 'btn-sm', className)}
      {...props}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Page header                                                         */
/* ------------------------------------------------------------------ */

export function PageHeader({
  eyebrow,
  title,
  description,
  icon: Icon,
  actions,
  children,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  icon?: React.ComponentType<{ className?: string }>;
  actions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <header className="animate-[var(--animate-rise)] space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          {Icon && (
            <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-800 text-gold-300 shadow-sm">
              <Icon className="h-5 w-5" />
            </span>
          )}
          <div>
            {eyebrow && (
              <div className="mb-0.5 text-[11px] font-bold uppercase tracking-widest text-brand-700">
                {eyebrow}
              </div>
            )}
            <h1 className="page-title">{title}</h1>
            {description && <p className="mt-1 max-w-3xl text-sm text-slate-500">{description}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* Cards                                                               */
/* ------------------------------------------------------------------ */

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <section className={cn('card', className)}>{children}</section>;
}

export function SectionCard({
  title,
  description,
  icon: Icon,
  action,
  className,
  bodyClassName,
  children,
}: {
  title: string;
  description?: string;
  icon?: React.ComponentType<{ className?: string }>;
  action?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn('card', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
        <div className="flex items-center gap-2">
          {Icon && <Icon className="h-4 w-4 text-brand-700" />}
          <div>
            <h2 className="section-title">{title}</h2>
            {description && <p className="text-xs text-slate-500">{description}</p>}
          </div>
        </div>
        {action}
      </div>
      <div className={cn('p-5', bodyClassName)}>{children}</div>
    </section>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'brand',
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon?: React.ComponentType<{ className?: string }>;
  tone?: Tone;
}) {
  const accent: Record<Tone, string> = {
    brand: 'bg-brand-700',
    gold: 'bg-gold-400',
    slate: 'bg-slate-400',
    red: 'bg-red-500',
    amber: 'bg-amber-500',
    blue: 'bg-sky-500',
  };
  return (
    <div className="card card-lift relative overflow-hidden p-4">
      <span className={cn('absolute inset-y-0 left-0 w-1', accent[tone])} aria-hidden />
      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        <span>{label}</span>
        {Icon && <Icon className="h-4 w-4 text-brand-700" />}
      </div>
      <div className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-slate-500">{hint}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Callout                                                             */
/* ------------------------------------------------------------------ */

const CALLOUT_TONE: Record<
  Tone,
  { wrap: string; icon: React.ComponentType<{ className?: string }> }
> = {
  brand: { wrap: 'border-brand-200 bg-brand-50 text-brand-900', icon: CheckCircle2 },
  gold: { wrap: 'border-gold-300 bg-gold-100 text-gold-600', icon: Info },
  slate: { wrap: 'border-slate-200 bg-slate-50 text-slate-700', icon: Info },
  red: { wrap: 'border-red-200 bg-red-50 text-red-700', icon: XCircle },
  amber: { wrap: 'border-amber-200 bg-amber-50 text-amber-900', icon: AlertTriangle },
  blue: { wrap: 'border-sky-200 bg-sky-50 text-sky-900', icon: Info },
};

export function Callout({
  tone = 'slate',
  title,
  children,
  icon,
}: {
  tone?: Tone;
  title?: string;
  children?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  const conf = CALLOUT_TONE[tone];
  const Icon = icon ?? conf.icon;
  return (
    <div className={cn('flex gap-2.5 rounded-lg border p-3 text-sm', conf.wrap)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 space-y-0.5">
        {title && <div className="font-semibold">{title}</div>}
        {children && <div className="text-[13px] leading-relaxed opacity-90">{children}</div>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Empty state                                                         */
/* ------------------------------------------------------------------ */

export function EmptyState({
  title,
  description,
  action,
  icon: Icon = Inbox,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-400">
        <Icon className="h-5 w-5" />
      </span>
      <div className="text-sm font-semibold text-slate-700">{title}</div>
      {description && <p className="max-w-sm text-xs leading-relaxed text-slate-500">{description}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Instructions                                                        */
/* ------------------------------------------------------------------ */

export interface Step {
  title: string;
  detail?: string;
}

export function Steps({
  items,
  className,
  dark,
}: {
  items: Step[];
  className?: string;
  dark?: boolean;
}) {
  return (
    <ol className={cn('space-y-2.5', className)}>
      {items.map((step, index) => (
        <li key={step.title} className="flex gap-2.5">
          <span
            className={cn(
              'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
              dark ? 'bg-gold-400 text-brand-950' : 'bg-brand-800 text-white'
            )}
          >
            {index + 1}
          </span>
          <div className="min-w-0">
            <div
              className={cn(
                'text-[13px] font-semibold',
                dark ? 'text-white' : 'text-slate-800'
              )}
            >
              {step.title}
            </div>
            {step.detail && (
              <p
                className={cn(
                  'text-xs leading-relaxed',
                  dark ? 'text-brand-200' : 'text-slate-600'
                )}
              >
                {step.detail}
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function Tips({ items, dark }: { items: string[]; dark?: boolean }) {
  return (
    <ul className="space-y-1.5">
      {items.map((tip) => (
        <li
          key={tip}
          className={cn(
            'flex gap-2 text-xs leading-relaxed',
            dark ? 'text-brand-200' : 'text-slate-600'
          )}
        >
          <Lightbulb
            className={cn('mt-0.5 h-3.5 w-3.5 shrink-0', dark ? 'text-gold-300' : 'text-gold-500')}
          />
          <span>{tip}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Collapsible, always-available instructions for a page.
 * Uses native <details> so it works without extra state and stays keyboard accessible.
 */
export function HelpPanel({
  title = 'How to use this page',
  steps,
  tips,
  note,
  defaultOpen = false,
}: {
  title?: string;
  steps?: Step[];
  tips?: string[];
  note?: React.ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <details
      className="group overflow-hidden rounded-xl border border-brand-200/80 bg-brand-50/50"
      open={defaultOpen}
    >
      <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 text-sm font-semibold text-brand-900 transition hover:bg-brand-100/60">
        <BookOpen className="h-4 w-4" />
        {title}
        <span className="ml-1 hidden text-xs font-normal text-brand-700/80 sm:inline">
          {steps ? `${steps.length} steps` : 'guidance'}
        </span>
        <ChevronDown className="ml-auto h-4 w-4 shrink-0 transition group-open:rotate-180" />
      </summary>
      <div className="space-y-3 border-t border-brand-200/70 bg-white/70 px-4 py-4">
        {steps && <Steps items={steps} />}
        {tips && tips.length > 0 && (
          <div className="border-t border-brand-100 pt-3">
            <Tips items={tips} />
          </div>
        )}
        {note && <div className="text-xs leading-relaxed text-slate-600">{note}</div>}
      </div>
    </details>
  );
}

/* ------------------------------------------------------------------ */
/* Form field                                                          */
/* ------------------------------------------------------------------ */

export function Field({
  label,
  hint,
  required,
  children,
  className,
}: {
  label: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cn('block', className)}>
      <span className="label">
        {label}
        {required && <span className="ml-0.5 text-red-500">*</span>}
      </span>
      {children}
      {hint && <span className="mt-1 block text-[11px] leading-snug text-slate-500">{hint}</span>}
    </label>
  );
}

/* ------------------------------------------------------------------ */
/* Table helpers                                                       */
/* ------------------------------------------------------------------ */

export function TableWrap({ children }: { children: React.ReactNode }) {
  return <div className="table-wrap">{children}</div>;
}

export function InlineCode({ children }: { children: React.ReactNode }) {
  return (
    <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
      {children}
    </code>
  );
}
