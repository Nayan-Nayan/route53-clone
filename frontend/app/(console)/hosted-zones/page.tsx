"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { Zone } from "@/lib/types";
import { zoneDisplayId } from "@/lib/format";
import Modal from "@/components/Modal";
import Flash, { FlashMsg } from "@/components/Flash";

const PAGE_SIZE = 10;
type ModalKind = null | "create" | "edit" | "delete";

export default function HostedZones() {
  const [zones, setZones] = useState<Zone[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number | null>(null);
  const [modal, setModal] = useState<ModalKind>(null);
  const [flash, setFlash] = useState<FlashMsg | null>(null);

  // form state
  const [name, setName] = useState("");
  const [type, setType] = useState("Public");
  const [comment, setComment] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setZones(await api<Zone[]>("/api/zones"));
    } catch (e: any) {
      setFlash({ type: "error", text: e.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return zones;
    return zones.filter((z) =>
      [z.name, z.type, z.comment, zoneDisplayId(z.id)].some((v) => v.toLowerCase().includes(q))
    );
  }, [zones, search]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const rows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const selectedZone = zones.find((z) => z.id === selected) || null;

  function openModal(kind: ModalKind) {
    setFormError("");
    setConfirmText("");
    if (kind === "create") {
      setName("");
      setType("Public");
      setComment("");
    } else if (kind === "edit" && selectedZone) {
      setComment(selectedZone.comment || "");
    }
    setModal(kind);
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setFormError("");
    try {
      await fn();
      setModal(null);
      await load();
    } catch (e: any) {
      setFormError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const createZone = () =>
    run(async () => {
      const z = await api<Zone>("/api/zones", {
        method: "POST",
        body: JSON.stringify({ name, type, comment }),
      });
      setFlash({ type: "success", text: `Successfully created hosted zone ${z.name}.` });
    });

  const editZone = () =>
    run(async () => {
      await api(`/api/zones/${selectedZone!.id}`, {
        method: "PUT",
        body: JSON.stringify({ comment }),
      });
      setFlash({ type: "success", text: `Successfully updated hosted zone ${selectedZone!.name}.` });
    });

  const deleteZone = () =>
    run(async () => {
      await api(`/api/zones/${selectedZone!.id}`, { method: "DELETE" });
      setFlash({ type: "success", text: `Successfully deleted hosted zone ${selectedZone!.name}.` });
      setSelected(null);
    });

  const pageButtons = Array.from({ length: pages }, (_, i) => i + 1);

  return (
    <>
      <div className="breadcrumb">Route 53 <span>›</span> Hosted zones</div>
      {flash && <Flash msg={flash} onClose={() => setFlash(null)} />}
      <div className="panel">
        <div className="panel-head">
          <h2>
            Hosted zones <span className="count">({filtered.length})</span>
          </h2>
          <div className="spacer" />
          <Link href={selectedZone ? `/hosted-zones/${selectedZone.id}` : "#"}>
            <button className="btn" disabled={!selectedZone}>View details</button>
          </Link>
          <button className="btn" disabled={!selectedZone} onClick={() => openModal("edit")}>
            Edit
          </button>
          <button className="btn" disabled={!selectedZone} onClick={() => openModal("delete")}>
            Delete
          </button>
          <button className="btn primary" onClick={() => openModal("create")}>
            Create hosted zone
          </button>
        </div>

        <div className="filter-row">
          <input
            className="input search"
            placeholder="Filter hosted zones by property or value"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <table className="tbl">
          <thead>
            <tr>
              <th style={{ width: 40 }}></th>
              <th>Hosted zone name</th>
              <th>Type</th>
              <th>Created by</th>
              <th>Record count</th>
              <th>Description</th>
              <th>Hosted zone ID</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((z) => (
              <tr key={z.id} className={selected === z.id ? "sel" : ""}>
                <td>
                  <input
                    type="radio"
                    name="zone"
                    checked={selected === z.id}
                    onChange={() => setSelected(z.id)}
                    aria-label={`Select ${z.name}`}
                  />
                </td>
                <td>
                  <Link href={`/hosted-zones/${z.id}`}>{z.name}</Link>
                </td>
                <td>{z.type}</td>
                <td>Route 53</td>
                <td>{z.record_count}</td>
                <td>{z.comment || "-"}</td>
                <td>{zoneDisplayId(z.id)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {!loading && rows.length === 0 && (
          <div className="empty">
            <strong>{zones.length === 0 ? "No hosted zones" : "No matches"}</strong>
            {zones.length === 0
              ? "You have no hosted zones in this account."
              : "No hosted zones match the filter."}
            {zones.length === 0 && (
              <div style={{ marginTop: 12 }}>
                <button className="btn primary" onClick={() => openModal("create")}>
                  Create hosted zone
                </button>
              </div>
            )}
          </div>
        )}

        {pages > 1 && (
          <div className="pagination">
            <button disabled={current === 1} onClick={() => setPage(current - 1)}>‹</button>
            {pageButtons.map((p) => (
              <button key={p} className={p === current ? "cur" : ""} onClick={() => setPage(p)}>
                {p}
              </button>
            ))}
            <button disabled={current === pages} onClick={() => setPage(current + 1)}>›</button>
          </div>
        )}
      </div>

      {modal === "create" && (
        <Modal
          title="Create hosted zone"
          onClose={() => setModal(null)}
          footer={
            <>
              <button className="btn" onClick={() => setModal(null)}>Cancel</button>
              <button className="btn primary" disabled={busy || !name.trim()} onClick={createZone}>
                Create hosted zone
              </button>
            </>
          }
        >
          {formError && <div className="error-box">{formError}</div>}
          <div className="field">
            <label>Domain name</label>
            <div className="desc">This is the name of the domain that you want to route traffic for.</div>
            <input className="input" placeholder="example.com" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </div>
          <div className="field">
            <label>Description <span className="opt">- optional</span></label>
            <div className="desc">This value lets you distinguish hosted zones that have the same name.</div>
            <textarea className="textarea" rows={2} value={comment} onChange={(e) => setComment(e.target.value)} />
          </div>
          <div className="field">
            <label>Type</label>
            <div className="desc">The type indicates whether you want to route traffic on the internet or in an Amazon VPC.</div>
            <select className="select" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="Public">Public hosted zone</option>
              <option value="Private">Private hosted zone</option>
            </select>
          </div>
        </Modal>
      )}

      {modal === "edit" && selectedZone && (
        <Modal
          title="Edit hosted zone"
          onClose={() => setModal(null)}
          footer={
            <>
              <button className="btn" onClick={() => setModal(null)}>Cancel</button>
              <button className="btn primary" disabled={busy} onClick={editZone}>Save changes</button>
            </>
          }
        >
          {formError && <div className="error-box">{formError}</div>}
          <div className="field">
            <label>Domain name</label>
            <input className="input" value={selectedZone.name} disabled />
          </div>
          <div className="field">
            <label>Type</label>
            <input className="input" value={selectedZone.type} disabled />
          </div>
          <div className="field">
            <label>Description <span className="opt">- optional</span></label>
            <textarea className="textarea" rows={2} value={comment} onChange={(e) => setComment(e.target.value)} autoFocus />
          </div>
        </Modal>
      )}

      {modal === "delete" && selectedZone && (
        <Modal
          title={`Delete ${selectedZone.name}`}
          onClose={() => setModal(null)}
          footer={
            <>
              <button className="btn" onClick={() => setModal(null)}>Cancel</button>
              <button className="btn danger" disabled={busy || confirmText !== "delete"} onClick={deleteZone}>
                Delete
              </button>
            </>
          }
        >
          {formError && <div className="error-box">{formError}</div>}
          <p>
            This permanently deletes the hosted zone and all {selectedZone.record_count} of its records.
          </p>
          <div className="field">
            <label>To confirm deletion, type <em>delete</em> in the field.</label>
            <input className="input" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="delete" autoFocus />
          </div>
        </Modal>
      )}
    </>
  );
}
