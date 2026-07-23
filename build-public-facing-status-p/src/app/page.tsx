"use client";
import { useEffect, useState, useCallback } from "react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";
const ORG_NAME = process.env.NEXT_PUBLIC_ORG_NAME || "StatusHub";
const POLL_MS = 30_000;

type Status = "operational" | "degraded" | "down" | "maintenance";
type Incident = { id: string; title: string; status: string; severity: string; startedAt: string; updatedAt: string; updates: { body: string; status: string; at: string }[] };
type Service = { id: string; name: string; group: string; status: Status; uptime90d: number[]; lastChecked: string };
type Summary = { overall: Status; updatedAt: string };

const STATUS_CFG: Record<Status, { label: string; color: string; bg: string; ring: string }> = {
  operational: { label: "Operational", color: "text-emerald-700", bg: "bg-emerald-500", ring: "ring-emerald-500/30" },
  degraded: { label: "Degraded", color: "text-amber-700", bg: "bg-amber-500", ring: "ring-amber-500/30" },
  down: { label: "Major Outage", color: "text-red-700", bg: "bg-red-500", ring: "ring-red-500/30" },
  maintenance: { label: "Maintenance", color: "text-blue-700", bg: "bg-blue-500", ring: "ring-blue-500/30" },
};

function StatusDot({ status }: { status: Status }) {
  const c = STATUS_CFG[status] ?? STATUS_CFG.operational;
  return <span className={`inline-block h-2.5 w-2.5 rounded-full ring-4 ${c.bg} ${c.ring}`} />;
}

function OverallBanner({ status }: { status: Status }) {
  const c = STATUS_CFG[status];
  const msgs: Record<Status, string> = {
    operational: "All systems operational",
    degraded: "Some systems are experiencing issues",
    down: "Major system outage in progress",
    maintenance: "Scheduled maintenance in progress",
  };
  return (
    <div className={`${c.bg}/10 border ${c.bg}/30 rounded-lg px-4 py-3 flex items-center gap-3`}>
      <StatusDot status={status} />
      <span className={`font-semibold ${c.color}`}>{msgs[status]}</span>
    </div>
  );
}

function UptimeBar({ uptime }: { uptime: number[] }) {
  const last90 = uptime.slice(-90);
  return (
    <div className="flex gap-[2px] h-8 items-end" title={`Uptime: ${(last90.filter((v) => v === 1).length / last90.length * 100).toFixed(2)}%`}>
      {last90.map((v, i) => (
        <div
          key={i}
          className={`flex-1 min-w-[3px] rounded-sm ${v === 1 ? "bg-emerald-400" : v === 0.5 ? "bg-amber-400" : "bg-red-400"}`}
          style={{ height: "100%" }}
        />
      ))}
    </div>
  );
}

function RelativeTime({ iso }: { iso: string }) {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return <span>just now</span>;
  if (mins < 60) return <span>{mins}m ago</span>;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return <span>{hrs}h ago</span>;
  return <span>{Math.floor(hrs / 24)}d ago</span>;
}

function ServiceRow({ svc }: { svc: Service }) {
  const c = STATUS_CFG[svc.status];
  return (
    <div className="flex items-center justify-between py-3 border-b border-gray-100 last:border-0">
      <div className="flex items-center gap-3">
        <StatusDot status={svc.status} />
        <span className="font-medium">{svc.name}</span>
      </div>
      <span className={`text-sm font-medium ${c.color}`}>{c.label}</span>
    </div>
  );
}

function IncidentCard({ inc }: { inc: Incident }) {
  const latest = inc.updates?.[inc.updates.length - 1];
  return (
    <div className="border border-gray-200 rounded-lg p-4 bg-white">
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-semibold text-gray-900">{inc.title}</h3>
        <span className="shrink-0 text-xs font-medium px-2 py-0.5 rounded-full bg-red-100 text-red-700">{inc.severity}</span>
      </div>
      <p className="text-sm text-gray-500 mt-1">Started <RelativeTime iso={inc.startedAt} /></p>
      {latest && (
        <div className="mt-3 pl-3 border-l-2 border-gray-200">
          <p className="text-sm text-gray-700">{latest.body}</p>
          <p className="text-xs text-gray-400 mt-1"><RelativeTime iso={latest.at} /> · {latest.status}</p>
        </div>
      )}
    </div>
  );
}

function SubscribeForm() {
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    try {
      await fetch(`${API_BASE}/subscribers`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
      setDone(true);
    } catch {}
  };
  if (done) return <p className="text-sm text-emerald-600">✓ Subscribed! You&apos;ll receive incident updates.</p>;
  return (
    <form onSubmit={submit} className="flex gap-2">
      <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className="flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm focus:ring-2 focus:ring-[var(--primary)] focus:border-[var(--primary)] outline-none" />
      <button type="submit" className="rounded-md px-4 py-2 text-sm font-medium text-white bg-[var(--primary)] hover:opacity-90 transition">Subscribe</button>
    </form>
  );
}

export default function StatusPage() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [uptimeMap, setUptimeMap] = useState<Record<string, number[]>>({});
  const [loading, setLoading] = useState(true);

  const fetchAll = useCallback(async () => {
    try {
      const [sumR, svcR, incR, upR] = await Promise.all([
        fetch(`${API_BASE}/summary`).then((r) => r.json()),
        fetch(`${API_BASE}/services`).then((r) => r.json()),
        fetch(`${API_BASE}/incidents?active=true`).then((r) => r.json()),
        fetch(`${API_BASE}/uptime`).then((r) => r.json()),
      ]);
      setSummary(sumR);
      setServices(svcR.services ?? svcR);
      setIncidents(incR.incidents ?? incR);
      setUptimeMap(upR);
    } catch {
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
    const id = setInterval(fetchAll, POLL_MS);
    return () => clearInterval(id);
  }, [fetchAll]);

  const groups = services.reduce<Record<string, Service[]>>((acc, s) => {
    const g = s.group || "Default";
    (acc[g] ??= []).push(s);
    return acc;
  }, {});

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 animate-pulse space-y-4">
        <div className="h-8 bg-gray-200 rounded w-48" />
        <div className="h-20 bg-gray-200 rounded" />
        <div className="h-40 bg-gray-200 rounded" />
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-8">
      <header className="text-center space-y-2">
        <h1 className="text-2xl font-bold text-gray-900">{ORG_NAME}</h1>
        <p className="text-gray-500 text-sm">System Status</p>
      </header>

      {summary && <OverallBanner status={summary.overall} />}

      <section className="space-y-6">
        {Object.entries(groups).map(([group, svcs]) => (
          <div key={group} className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
            {Object.keys(groups).length > 1 && <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">{group}</h2>}
            {svcs.map((svc) => <ServiceRow key={svc.id} svc={svc} />)}
            {uptimeMap[svcs[0]?.id] && <div className="mt-3"><UptimeBar uptime={uptimeMap[svcs[0].id]} /></div>}
          </div>
        ))}
        {services.length > 0 && uptimeMap[services[0]?.id] && (
          <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
            <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">90-Day Uptime</h2>
            {services.map((svc) => (
              <div key={svc.id} className="mb-3 last:mb-0">
                <p className="text-sm font-medium text-gray-700 mb-1">{svc.name}</p>
                <UptimeBar uptime={uptimeMap[svc.id] || []} />
              </div>
            ))}
          </div>
        )}
      </section>

      {incidents.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-gray-900">Active Incidents</h2>
          {incidents.map((inc) => <IncidentCard key={inc.id} inc={inc} />)}
        </section>
      )}

      <section className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm space-y-2">
        <h2 className="text-sm font-semibold text-gray-900">Get Notified</h2>
        <p className="text-xs text-gray-500">Subscribe to receive email updates for incidents.</p>
        <SubscribeForm />
      </section>

      <footer className="text-center text-xs text-gray-400 pt-4">
        {summary && <p>Last updated <RelativeTime iso={summary.updatedAt} /></p>}
        <p className="mt-1">Powered by StatusHub</p>
      </footer>
    </div>
  );
}