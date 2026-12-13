"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { DnsRecord, RecordPage, Zone } from "@/lib/types";
import { zoneDisplayId } from "@/lib/format";
import Modal from "@/components/Modal";
import Flash, { FlashMsg } from "@/components/Flash";

const PAGE_SIZE = 10;
const TYPES = ["A", "AAAA", "CNAME", "TXT", "MX", "NS", "PTR", "SRV", "CAA"];
const HINTS: Record<string, string> = {
  A: "192.0.2.1",
  AAAA: "2001:db8::1",
  CNAME: "target.example.com",
  TXT: "\"v=spf1 include:example.com ~all\"",
  MX: "10 mail.example.com",
  NS: "ns-1.example.com",
  PTR: "host.example.com",
  SRV: "10 5 5060 sip.example.com",
  CAA: "0 issue \"letsencrypt.org\"",
};
type ModalKind = null | "create" | "edit" | "delete";

export default function ZoneDetail() {
  const params = useParams<{ id: string }>();
  const zoneId = params.id;

  const [zone, setZone] = useState<Zone | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [data, setData] = useState<RecordPage | null>(null);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number | null>(null);
  const [modal, setModal] = useState<ModalKind>(null);
  const [flash, setFlash] = useState<FlashMsg | null>(null);

  // form state
  const [rName, setRName] = useState("");
  const [rType, setRType] = useState("A");
  const [rValue, setRValue] = useState("");
  const [rTtl, setRTtl] = useState("300");
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  const loadZone = useCallback(async () => {
    try {
      setZone(await api<Zone>(`/api/zones/${zoneId}`));
    } catch {
      setNotFound(true);
    }
  }, [zoneId]);

  const loadRecords = useCallback(async () => {
    const q = new URLSearchParams({
      search,
      type: typeFilter,
      page: String(page),
      page_size: String(PAGE_SIZE),
    });
    try {
      const d = await api<RecordPage>(`/api/zones/${zoneId}/records?${q}`);
      if (d.items.length === 0 && page > 1) setPage(page - 1);
      else setData(d);
    } catch (e: any) {
      setFlash({ type: "error", text: e.message });
    }
  }, [zoneId, search, typeFilter, page]);

  useEffect(() => {
    loadZone();
  }, [loadZone]);

  useEffect(() => {
    const t = setTimeout(loadRecords, 250);
    return () => clearTimeout(t);
  }, [loadRecords]);

  const records = data?.items ?? [];
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const selectedRec = records.find((r) => r.id === selected) || null;
  const isDefaultRecord =
    !!selectedRec && !!zone && selectedRec.name === zone.name && ["NS", "SOA"].includes(selectedRec.type);

  const prefixOf = (rec: DnsRecord) =>
    zone && rec.name !== zone.name ? rec.name.slice(0, -(zone.name.length + 1)) : "";

  function openModal(kind: ModalKind) {
    setFormError("");
    if (kind === "create") {
      setRName("");
      setRType("A");
      setRValue("");
      setRTtl("300");
    } else if (kind === "edit" && selectedRec) {
      setRName(prefixOf(selectedRec));
      setRType(selectedRec.type);
      setRValue(selectedRec.value);
      setRTtl(String(selectedRec.ttl));
    }
    setModal(kind);
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setFormError("");
    try {
      await fn();
      setModal(null);
      await Promise.all([loadZone(), loadRecords()]);
    } catch (e: any) {
      setFormError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const body = () =>
    JSON.stringify({ name: rName, type: rType, value: rValue, ttl: Number(rTtl) || 0 });

  const createRecord = () =>
    run(async () => {
      const r = await api<DnsRecord>(`/api/zones/${zoneId}/records`, { method: "POST", body: body() });
      setFlash({ type: "success", text: `Successfully created record ${r.name}.` });
    });

  const editRecord = () =>
    run(async () => {
      const r = await api<DnsRecord>(`/api/zones/${zoneId}/records/${selectedRec!.id}`, {
        method: "PUT",
        body: body(),
      });
      setFlash({ type: "success", text: `Successfully edited record ${r.name}.` });
    });

  const deleteRecord = () =>
    run(async () => {
      await api(`/api/zones/${zoneId}/records/${selectedRec!.id}`, { method: "DELETE" });
      setFlash({ type: "success", text: `Successfully deleted record ${selectedRec!.name}.` });
      setSelected(null);
    });

  if (notFound) {
    return (
      <>
        <h1>Hosted zone not found</h1>
        <Link href="/hosted-zones">Back to hosted zones</Link>
      </>
    );
  }

  const recordForm = (
    <>
      {formError && <div className="error-box">{formError}</div>}
      <div className="field">
        <label>Record name</label>
        <div className="desc">Leave blank to create a record for the root domain.</div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <input className="input" value={rName} onChange={(e) => setRName(e.target.value)} placeholder="www" />
          <span style={{ whiteSpace: "nowrap", color: "#5f6b7a" }}>.{zone?.name}</span>
        </div>
      </div>
      <div className="field">
        <label>Record type</label>
        <select className="select" value={rType} onChange={(e) => setRType(e.target.value)}>
          {TYPES.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Value</label>
        <div className="desc">Enter multiple values on separate lines.</div>
        <textarea
          className="textarea"
          rows={3}
          value={rValue}
          onChange={(e) => setRValue(e.target.value)}
          placeholder={HINTS[rType]}
        />
      </div>
      <div className="field">
        <label>TTL (seconds)</label>
        <input className="input" type="number" min={0} value={rTtl} onChange={(e) => setRTtl(e.target.value)} />
      </div>
      <div className="field">
        <label>Routing policy</label>
        <select className="select" disabled>
          <option>Simple routing</option>
        </select>
      </div>
    </>
  );

  return (
    <>
      <div className="breadcrumb">
        Route 53 <span>›</span> <Link href="/hosted-zones">Hosted zones</Link> <span>›</span> {zone?.name}
      </div>
      {flash && <Flash msg={flash} onClose={() => setFlash(null)} />}
      <h1>{zone?.name ?? "Loading…"}</h1>

      {zone && (
        <div className="panel" style={{ marginBottom: 16 }}>
          <div className="details-grid">
            <div><div className="k">Hosted zone ID</div>{zoneDisplayId(zone.id)}</div>
            <div><div className="k">Type</div>{zone.type} hosted zone</div>
            <div><div className="k">Record count</div>{zone.record_count}</div>
            <div><div className="k">Description</div>{zone.comment || "-"}</div>
          </div>
        </div>
      )}

      <div className="panel">
        <div className="panel-head">
          <h2>
            Records <span className="count">({total})</span>
          </h2>
          <div className="spacer" />
          <button className="btn" disabled={!selectedRec} onClick={() => openModal("edit")}>
            Edit record
          </button>
          <button
            className="btn"
            disabled={!selectedRec || isDefaultRecord}
            title={isDefaultRecord ? "The default NS and SOA records can't be deleted" : ""}
            onClick={() => openModal("delete")}
          >
            Delete record
          </button>
          <button className="btn primary" onClick={() => openModal("create")}>
            Create record
          </button>
        </div>

        <div className="filter-row">
          <input
            className="input search"
            placeholder="Filter records by property or value"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <select
            className="select"
            style={{ width: 160 }}
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Type: All</option>
            {[...TYPES, "SOA"].map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>

        <table className="tbl">
          <thead>
            <tr>
              <th style={{ width: 40 }}></th>
              <th>Record name</th>
              <th>Type</th>
              <th>Routing policy</th>
              <th>Value/Route traffic to</th>
              <th>TTL (seconds)</th>
            </tr>
          </thead>
          <tbody>
            {records.map((r) => (
              <tr key={r.id} className={selected === r.id ? "sel" : ""}>
                <td>
                  <input
                    type="radio"
                    name="record"
                    checked={selected === r.id}
                    onChange={() => setSelected(r.id)}
                    aria-label={`Select ${r.name}`}
                  />
                </td>
                <td>{r.name}</td>
                <td>{r.type}</td>
                <td>{r.routing_policy}</td>
                <td style={{ whiteSpace: "pre-line", wordBreak: "break-all" }}>{r.value}</td>
                <td>{r.ttl}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {data && records.length === 0 && (
          <div className="empty">
            <strong>No records</strong>
            {search || typeFilter ? "No records match the filter." : "This hosted zone has no records."}
          </div>
        )}

        {pages > 1 && (
          <div className="pagination">
            <button disabled={page === 1} onClick={() => setPage(page - 1)}>‹</button>
            {Array.from({ length: pages }, (_, i) => i + 1).map((p) => (
              <button key={p} className={p === page ? "cur" : ""} onClick={() => setPage(p)}>
                {p}
              </button>
            ))}
            <button disabled={page === pages} onClick={() => setPage(page + 1)}>›</button>
          </div>
        )}
      </div>

      {modal === "create" && (
        <Modal
          title="Create record"
          onClose={() => setModal(null)}
          footer={
            <>
              <button className="btn" onClick={() => setModal(null)}>Cancel</button>
              <button className="btn primary" disabled={busy || !rValue.trim()} onClick={createRecord}>
                Create record
              </button>
            </>
          }
        >
          {recordForm}
        </Modal>
      )}

      {modal === "edit" && selectedRec && (
        <Modal
          title="Edit record"
          onClose={() => setModal(null)}
          footer={
            <>
              <button className="btn" onClick={() => setModal(null)}>Cancel</button>
              <button className="btn primary" disabled={busy || !rValue.trim()} onClick={editRecord}>
                Save
              </button>
            </>
          }
        >
          {recordForm}
        </Modal>
      )}

      {modal === "delete" && selectedRec && (
        <Modal
          title="Delete record"
          onClose={() => setModal(null)}
          footer={
            <>
              <button className="btn" onClick={() => setModal(null)}>Cancel</button>
              <button className="btn danger" disabled={busy} onClick={deleteRecord}>
                Delete
              </button>
            </>
          }
        >
          {formError && <div className="error-box">{formError}</div>}
          <p>
            Are you sure you want to delete the <strong>{selectedRec.type}</strong> record{" "}
            <strong>{selectedRec.name}</strong>?
          </p>
        </Modal>
      )}
    </>
  );
}
