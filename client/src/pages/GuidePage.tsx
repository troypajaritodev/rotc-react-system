import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Compass,
  GraduationCap,
  HelpCircle,
  Search,
  Shield,
  ShieldCheck,
  UserCog,
  Users,
  Workflow,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../app/AuthContext';
import {
  FAQ,
  GLOSSARY,
  MODULE_GUIDES,
  MODULE_ORDER,
  PRIVACY_RULES,
  ROLE_PROFILES,
  WORKFLOW_PHASES,
  type RoleKey,
} from '../lib/guide';
import { Badge, Callout, Card, PageHeader, Steps, Tips, cn } from '../components/ui';

const ROLE_ICON: Record<RoleKey, React.ComponentType<{ className?: string }>> = {
  ADMIN_S1: UserCog,
  INSTRUCTOR: GraduationCap,
  STUDENT_OP: Users,
};

const SECTIONS = [
  { id: 'roles', label: 'Roles & access', icon: Shield },
  { id: 'workflow', label: 'End-to-end workflow', icon: Workflow },
  { id: 'modules', label: 'Module instructions', icon: BookOpen },
  { id: 'glossary', label: 'Glossary', icon: Compass },
  { id: 'privacy', label: 'Privacy & security', icon: ShieldCheck },
  { id: 'faq', label: 'FAQ', icon: HelpCircle },
];

function matches(haystack: string[], query: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  return haystack.some((h) => h.toLowerCase().includes(q));
}

export function GuidePage() {
  const { user, hasRole } = useAuth();
  const [query, setQuery] = useState('');

  const activeRole = hasRole('ADMIN_S1')
    ? 'ADMIN_S1'
    : hasRole('INSTRUCTOR')
    ? 'INSTRUCTOR'
    : hasRole('STUDENT_OP')
    ? 'STUDENT_OP'
    : null;

  const modules = useMemo(
    () =>
      MODULE_ORDER.map((path) => MODULE_GUIDES[path]).filter((m) =>
        matches(
          [m.title, m.summary, ...m.steps.flatMap((s) => [s.title, s.detail ?? '']), ...m.tips],
          query
        )
      ),
    [query]
  );

  const glossary = useMemo(
    () => GLOSSARY.filter((g) => matches([g.term, g.definition], query)),
    [query]
  );

  const faq = useMemo(
    () => FAQ.filter((f) => matches([f.question, f.answer], query)),
    [query]
  );

  const totalHits = modules.length + glossary.length + faq.length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="System documentation"
        title="How the ROTC OPMS works"
        description="Roles, the complete duty workflow, and step-by-step instructions for every module. Written to be read once, then used as a reference."
        icon={BookOpen}
      >
        <div className="relative max-w-xl">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search instructions, terms or questions…"
            className="input pl-9"
            aria-label="Search the guide"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Clear search"
            >
              <XCircle className="h-4 w-4" />
            </button>
          )}
        </div>
        {query && (
          <p className="text-xs text-slate-500">
            {totalHits} match{totalHits === 1 ? '' : 'es'} for “{query}”
          </p>
        )}
      </PageHeader>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        {/* Section nav */}
        <nav className="hidden lg:block">
          <div className="sticky top-6 space-y-1">
            <div className="px-3 pb-2 text-[11px] font-bold uppercase tracking-widest text-slate-400">
              On this page
            </div>
            {SECTIONS.map((s) => {
              const Icon = s.icon;
              return (
                <a
                  key={s.id}
                  href={`#${s.id}`}
                  className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  <Icon className="h-4 w-4 text-slate-400" />
                  {s.label}
                </a>
              );
            })}
          </div>
        </nav>

        <div className="min-w-0 space-y-10">
          {/* ---------------- Roles ---------------- */}
          <section id="roles" className="scroll-mt-6 space-y-3">
            <SectionHeading
              icon={Shield}
              title="Roles & access"
              description="Three roles, three portals. Access is enforced on the server, not just hidden in the interface."
            />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {ROLE_PROFILES.map((role) => {
                const Icon = ROLE_ICON[role.key];
                const isYou = role.key === activeRole;
                return (
                  <Card
                    key={role.key}
                    className={cn(
                      'flex flex-col p-5',
                      isYou && 'ring-2 ring-brand-600/40'
                    )}
                  >
                    <div className="flex items-start justify-between">
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-800 text-gold-300">
                        <Icon className="h-4 w-4" />
                      </span>
                      {isYou && <Badge tone="gold">Your role</Badge>}
                    </div>
                    <h3 className="mt-3 text-sm font-bold text-slate-900">{role.label}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500">{role.short}</p>

                    <dl className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-xs">
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Portal</dt>
                        <dd className="text-right font-medium text-slate-700">{role.portalPort}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Creates</dt>
                        <dd className="text-right font-medium text-slate-700">{role.accounts}</dd>
                      </div>
                    </dl>

                    <ul className="mt-3 space-y-1.5">
                      {role.canDo.map((item) => (
                        <li key={item} className="flex gap-1.5 text-[11px] leading-relaxed text-slate-600">
                          <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-brand-600" />
                          {item}
                        </li>
                      ))}
                      {role.cannotDo.map((item) => (
                        <li key={item} className="flex gap-1.5 text-[11px] leading-relaxed text-slate-400">
                          <XCircle className="mt-0.5 h-3 w-3 shrink-0" />
                          {item}
                        </li>
                      ))}
                    </ul>
                  </Card>
                );
              })}
            </div>
            <Callout tone="blue" title="Signed in as">
              {user?.fullName} — {user?.roles.join(', ')}
              {user?.campus ? ` · ${user.campus.campusName}` : ''}. Items your role cannot reach are
              hidden from the sidebar.
            </Callout>
          </section>

          {/* ---------------- Workflow ---------------- */}
          <section id="workflow" className="scroll-mt-6 space-y-3">
            <SectionHeading
              icon={Workflow}
              title="End-to-end workflow"
              description="The order that keeps the system consistent: accounts, then configuration, then duty, then evaluation."
            />
            <ol className="relative space-y-2 border-l border-slate-200 pl-6">
              {WORKFLOW_PHASES.map((phase) => {
                const Icon = ROLE_ICON[phase.owner];
                return (
                  <li key={phase.phase} className="relative">
                    <span className="absolute -left-[31px] flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-[10px] font-bold text-brand-800">
                      {phase.phase}
                    </span>
                    <div className="card p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">{phase.title}</h3>
                        <Badge tone="slate">
                          <Icon className="h-3 w-3" />
                          {ROLE_PROFILES.find((r) => r.key === phase.owner)?.label}
                        </Badge>
                        {phase.path && (
                          <Link
                            to={phase.path}
                            className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
                          >
                            Open <ArrowRight className="h-3 w-3" />
                          </Link>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">{phase.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          {/* ---------------- Modules ---------------- */}
          <section id="modules" className="scroll-mt-6 space-y-3">
            <SectionHeading
              icon={BookOpen}
              title="Module instructions"
              description="What each screen is for and the exact steps to use it."
            />
            {modules.length === 0 && (
              <Card className="p-6 text-center text-sm text-slate-500">
                No module instructions match “{query}”.
              </Card>
            )}
            <div className="space-y-3">
              {modules.map((module) => (
                <details key={module.id} className="card group overflow-hidden" open={!!query}>
                  <summary className="flex cursor-pointer items-center gap-3 px-5 py-4 transition hover:bg-slate-50">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                      <BookOpen className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">{module.title}</h3>
                        {module.roles.map((r) => (
                          <Badge key={r} tone="slate">
                            {ROLE_PROFILES.find((p) => p.key === r)?.label ?? r}
                          </Badge>
                        ))}
                      </div>
                      <p className="truncate text-xs text-slate-500">{module.summary}</p>
                    </div>
                    <ChevronRight className="ml-auto h-4 w-4 shrink-0 text-slate-400 transition group-open:rotate-90" />
                  </summary>
                  <div className="space-y-4 border-t border-slate-100 px-5 py-4">
                    <Steps items={module.steps} />
                    <div className="border-t border-slate-100 pt-3">
                      <Tips items={module.tips} />
                    </div>
                    <Link
                      to={module.path}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
                    >
                      Go to {module.title} <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                </details>
              ))}
            </div>
          </section>

          {/* ---------------- Glossary ---------------- */}
          <section id="glossary" className="scroll-mt-6 space-y-3">
            <SectionHeading
              icon={Compass}
              title="Glossary"
              description="The vocabulary used across screens, statuses and reports."
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {glossary.map((item) => (
                <Card key={item.term} className="p-4">
                  <dt className="text-sm font-semibold text-slate-900">{item.term}</dt>
                  <dd className="mt-1 text-xs leading-relaxed text-slate-600">{item.definition}</dd>
                </Card>
              ))}
            </div>
            {glossary.length === 0 && (
              <Card className="p-6 text-center text-sm text-slate-500">No terms match “{query}”.</Card>
            )}
          </section>

          {/* ---------------- Privacy ---------------- */}
          <section id="privacy" className="scroll-mt-6 space-y-3">
            <SectionHeading
              icon={ShieldCheck}
              title="Privacy & security"
              description="Rules the system enforces for confidential student records under RA 10173."
            />
            <Card className="p-5">
              <ul className="space-y-2.5">
                {PRIVACY_RULES.map((rule) => (
                  <li key={rule} className="flex gap-2.5 text-sm leading-relaxed text-slate-700">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
                    {rule}
                  </li>
                ))}
              </ul>
            </Card>
          </section>

          {/* ---------------- FAQ ---------------- */}
          <section id="faq" className="scroll-mt-6 space-y-3">
            <SectionHeading
              icon={HelpCircle}
              title="Frequently asked questions"
              description="Common blockers and what they actually mean."
            />
            <div className="space-y-2">
              {faq.map((item) => (
                <details key={item.question} className="card group overflow-hidden">
                  <summary className="flex cursor-pointer items-center gap-2 px-5 py-3.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50">
                    {item.question}
                    <ChevronRight className="ml-auto h-4 w-4 shrink-0 text-slate-400 transition group-open:rotate-90" />
                  </summary>
                  <p className="border-t border-slate-100 px-5 py-3 text-[13px] leading-relaxed text-slate-600">
                    {item.answer}
                  </p>
                </details>
              ))}
            </div>
            {faq.length === 0 && (
              <Card className="p-6 text-center text-sm text-slate-500">
                No questions match “{query}”.
              </Card>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function SectionHeading({
  icon: Icon,
  title,
  description,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-100 text-brand-800">
        <Icon className="h-4 w-4" />
      </span>
      <div>
        <h2 className="text-base font-bold tracking-tight text-slate-900">{title}</h2>
        <p className="text-xs text-slate-500">{description}</p>
      </div>
    </div>
  );
}
