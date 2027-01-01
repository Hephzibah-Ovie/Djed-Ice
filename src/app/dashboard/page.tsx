"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import {
  ButtonFx,
  MedosPage,
  MetricCard,
  Modal,
  Panel,
  PanelHeader,
  PatientsIcon,
  PrimaryButton,
  QueueIcon,
  ReportIcon,
  SettingsIcon,
  buttonClassName,
} from "../_components/medos-ui";
import { useWorkspaceUser } from "../_components/user-session-context";
import type { DashboardSummary } from "@/features/dashboard/summary";
import type { UserRole } from "@/lib/roles";

export default function DashboardPage() {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [failed,setFailed] = useState(false);
  const [revision,refresh] = useState(0);
  const [selectedAction, setSelectedAction] = useState<RoleAction | null>(null);
  const { role, session } = useWorkspaceUser();
  const router = useRouter();

  useEffect(() => {
    const c = new AbortController();
    setData(null); setFailed(false);
    async function load() {
      try {
        const response = await fetch("/api/dashboard/summary", {cache:"no-store", signal:c.signal});
        if (!response.ok) throw new Error();
        const summary: DashboardSummary = await response.json();
        if (!c.signal.aborted) setData(summary);
      } catch { if (!c.signal.aborted) setFailed(true); }
    }
    void load();
    return () => c.abort();
  }, [role, session.user.id, session.hospitalId, revision]);

  const metrics = data ? [
    {label:"Visible patients", value:data.patients, subtext:"Registered patients available to you"},
    {label:"Visible appointments", value:data.appointments, subtext:"All statuses in your queue"},
    {label:"Pending visits", value:data.pending, subtext:"Awaiting confirmation"},
    {label:"Confirmed visits", value:data.confirmed, subtext:"Confirmed and not yet completed"},
  ] : [];
  const canOpenReports = role === "admin" || role === "doctor";
  const actions = useMemo(() => getRoleActions(role), [role]);

  return (
    <MedosPage
      sectionNumber="01"
      sectionTitle="Hospital Command"
      title="Workspace overview"
      description="Patient and appointment counts visible to your staff account."
      action={
        canOpenReports ? (
          <Link href="/reports" className={buttonClassName({ subtle: true })}>
            <ButtonFx />
            <span className="relative z-10">Open reports</span>
          </Link>
        ) : undefined
      }
    >
      <p aria-live="polite">{failed ? "Dashboard counts unavailable." : !data ? "Loading dashboard counts…" : null}</p>
      <button type="button" onClick={() => refresh(n => n + 1)}>{failed ? "Retry" : "Refresh counts"}</button>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => (
          <MetricCard
            key={metric.label}
            label={metric.label}
            value={String(metric.value)}
            subtext={metric.subtext}
          />
        ))}
      </div>

      {actions.length ? (
        <Panel>
          <PanelHeader
            title="Action center"
            subtitle="Jump directly into the role-aware work that matters next."
          />
          <div className="grid gap-4 px-5 py-5 md:grid-cols-2 xl:grid-cols-3">
            {actions.map((action) => (
              <button
                key={action.id}
                type="button"
                onClick={() => setSelectedAction(action)}
                className="group med-surface-strong rounded-[24px] p-5 text-left transition hover:-translate-y-1"
              >
                <div className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl border ${action.iconTone}`}>
                  <action.icon className="h-4 w-4" />
                </div>
                <p className="mt-5 text-lg font-semibold tracking-[-0.03em] text-[color:var(--foreground-soft)]">
                  {action.title}
                </p>
                <p className="mt-2 text-sm leading-7 text-[color:var(--muted)]">{action.detail}</p>
              </button>
            ))}
          </div>
        </Panel>
      ) : null}


      <Modal
        open={Boolean(selectedAction)}
        onClose={() => setSelectedAction(null)}
        title={selectedAction?.title || "Role action"}
        description={selectedAction?.detail}
        footer={
          selectedAction ? (
            <>
              <PrimaryButton subtle onClick={() => setSelectedAction(null)}>
                Cancel
              </PrimaryButton>
              <PrimaryButton
                onClick={() => {
                  router.push(selectedAction.href);
                  setSelectedAction(null);
                }}
              >
                {selectedAction.cta}
              </PrimaryButton>
            </>
          ) : undefined
        }
      >
        <div className="space-y-3">
          {selectedAction?.points.map((point) => (
            <div
              key={point}
              className="med-surface-muted rounded-2xl px-4 py-3 text-sm leading-7 text-[color:var(--muted)]"
            >
              {point}
            </div>
          ))}
        </div>
      </Modal>
    </MedosPage>
  );
}


type RoleAction = {
  id: string;
  title: string;
  detail: string;
  href: string;
  cta: string;
  points: string[];
  icon: typeof QueueIcon;
  iconTone: string;
};

function getRoleActions(role: UserRole | null): RoleAction[] {
  switch (role) {
    case "admin":
      return [
        {
          id: "hospital",
          title: "Manage hospital settings",
          detail: "Review profile, AI behavior, subscription state, and session controls.",
          href: "/settings",
          cta: "Open settings",
          icon: SettingsIcon,
          iconTone: "border-amber-200/70 bg-amber-500/10 text-amber-700",
          points: [
            "Update hospital-wide settings and review account scope.",
            "Monitor subscription usage and current plan state.",
            "Keep workspace controls aligned with operations.",
          ],
        },
        {
          id: "records",
          title: "Review patient operations",
          detail: "Check patient records and current registration activity.",
          href: "/patients",
          cta: "Open patients",
          icon: PatientsIcon,
          iconTone: "border-sky-200/70 bg-sky-500/10 text-sky-700",
          points: [
            "Inspect current patient records and intake flow.",
            "Review the operational side of registration and follow-up.",
          ],
        },
        {
          id: "analytics",
          title: "Inspect operational flow",
          detail: "Look through activity, triage volume, and document load.",
          href: "/appointments",
          cta: "Open appointments",
          icon: QueueIcon,
          iconTone: "border-emerald-200/70 bg-emerald-500/10 text-emerald-700",
          points: [
            "Review the appointment queue and current flow pressure.",
            "Use dashboard metrics to spot operational bottlenecks.",
          ],
        },
      ];
    case "doctor":
      return [
        {
          id: "appointments",
          title: "Manage appointments",
          detail: "Open the clinical queue and update patient visit status.",
          href: "/appointments",
          cta: "Open appointments",
          icon: QueueIcon,
          iconTone: "border-emerald-200/70 bg-emerald-500/10 text-emerald-700",
          points: [
            "Adjust visit priority and status as the queue changes.",
            "Keep assigned consultations moving with current clinical context.",
          ],
        },
        {
          id: "reports",
          title: "Create reports",
          detail: "Generate clinical drafts and review AI summaries.",
          href: "/reports",
          cta: "Open reports",
          icon: ReportIcon,
          iconTone: "border-sky-200/70 bg-sky-500/10 text-sky-700",
          points: [
            "Draft discharge, referral, or summary reports.",
            "Use AI output as a draft, then review before final use.",
          ],
        },
        {
          id: "patients",
          title: "View patients",
          detail: "Review patient records before and during consultation.",
          href: "/patients",
          cta: "Open patients",
          icon: PatientsIcon,
          iconTone: "border-indigo-200/70 bg-indigo-500/10 text-indigo-700",
          points: [
            "Search records quickly by name, ID, or phone.",
            "Inspect current status and last visit details.",
          ],
        },
      ];
    case "nurse":
      return [
        {
          id: "register",
          title: "Register patient",
          detail: "Open patient intake and add a new record.",
          href: "/patients",
          cta: "Open patients",
          icon: PatientsIcon,
          iconTone: "border-sky-200/70 bg-sky-500/10 text-sky-700",
          points: [
            "Capture core patient details needed for the clinical workflow.",
            "Keep records current for downstream doctor and reception use.",
          ],
        },
        {
          id: "queue",
          title: "Manage appointments",
          detail: "Support scheduling flow and update queue status.",
          href: "/appointments",
          cta: "Open appointments",
          icon: QueueIcon,
          iconTone: "border-emerald-200/70 bg-emerald-500/10 text-emerald-700",
          points: [
            "Adjust queue state as patient flow changes.",
            "Coordinate follow-through between intake and consultation.",
          ],
        },
        {
          id: "records",
          title: "Review patient records",
          detail: "Check patient records during care coordination.",
          href: "/patients",
          cta: "Open records",
          icon: PatientsIcon,
          iconTone: "border-indigo-200/70 bg-indigo-500/10 text-indigo-700",
          points: [
            "Search and inspect patient history visible to nursing staff.",
            "Track status changes during coordination and follow-up.",
          ],
        },
      ];
    case "receptionist":
      return [
        {
          id: "new-patient",
          title: "Register new patient",
          detail: "Start intake and create a patient record.",
          href: "/patients",
          cta: "Open patients",
          icon: PatientsIcon,
          iconTone: "border-sky-200/70 bg-sky-500/10 text-sky-700",
          points: [
            "Capture the essential registration details at the front desk.",
            "Prepare the patient record before appointment booking.",
          ],
        },
        {
          id: "new-appointment",
          title: "Create appointment",
          detail: "Book a visit and assign the appointment time.",
          href: "/appointments",
          cta: "Open appointments",
          icon: QueueIcon,
          iconTone: "border-emerald-200/70 bg-emerald-500/10 text-emerald-700",
          points: [
            "Create the booking request with the visit reason.",
            "Track status from intake through confirmation.",
          ],
        },
        {
          id: "status",
          title: "Check appointment status",
          detail: "Inspect the queue without touching clinical-only controls.",
          href: "/appointments",
          cta: "Review queue",
          icon: QueueIcon,
          iconTone: "border-amber-200/70 bg-amber-500/10 text-amber-700",
          points: [
            "Track pending, confirmed, and completed appointments.",
            "Stay aligned with the current front desk workload.",
          ],
        },
      ];
    default:
      return [];
  }
}

