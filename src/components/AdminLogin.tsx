"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";

export function AdminLogin() {
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "Unable to sign in.");
        return;
      }
      window.location.reload();
    } catch {
      setError("Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="pb-16">
      <header className="brand-bar">
        <div className="shell">
          <p className="brand-kicker">Dunagan-Farms Meat Market & Mercantile</p>
          <h1 className="serif">Owner dashboard</h1>
          <p className="delivery-chip">Customer orders stay private. Enter the admin passcode to continue.</p>
        </div>
      </header>
      <div className="shell mt-6">
        <form className="card p-5" onSubmit={onSubmit}>
          <label className="field">
            <span>Admin passcode</span>
            <input
              type="password"
              autoComplete="current-password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              required
            />
          </label>
          {error ? <p className="mt-3 font-bold text-[var(--barn)]">{error}</p> : null}
          <button className="primary-btn mt-4 w-full" type="submit" disabled={busy}>
            {busy ? "Checking…" : "Open dashboard"}
          </button>
          <p className="mt-4 text-center text-sm">
            <Link className="underline" href="/">
              Back to the order sheet
            </Link>
          </p>
        </form>
      </div>
    </main>
  );
}
