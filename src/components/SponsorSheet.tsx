"use client";

import type { AnchorWallet } from "@solana/wallet-adapter-react";
import Link from "next/link";
import { PublicKey } from "@solana/web3.js";
import { useCallback, useEffect, useState } from "react";
import {
  createSponsorCup,
  fetchCupView,
  fetchSponsorUsdcBalance,
  fundSponsorCup,
  parseUsdcAmount,
  requestCupSeed,
  sponsorCupAction,
  type CupView,
} from "@/lib/chain/cup-client";
import { StatePanels } from "@/components/StatePanels";
import { publicConfig } from "@/lib/config";
import {
  formatCountdown,
  formatUsdc,
  shortAddress,
} from "@/lib/format";

function localInput(seconds: number) {
  const date = new Date(seconds * 1000);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export function SponsorSheet({ wallet }: { wallet: AnchorWallet | null }) {
  const [cupAddress, setCupAddress] = useState(publicConfig.demoCupAddress);
  const [cup, setCup] = useState<CupView | null>(null);
  const [balance, setBalance] = useState<bigint>(0n);
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const [title, setTitle] = useState("");
  const [sponsorName, setSponsorName] = useState("");
  const [sponsorUrl, setSponsorUrl] = useState("");
  const [tagline, setTagline] = useState("");
  const [prize, setPrize] = useState("5");
  const [startsAt, setStartsAt] = useState(() => localInput(Math.floor(Date.now() / 1000) - 30));
  const [endsAt, setEndsAt] = useState(() => localInput(Math.floor(Date.now() / 1000) + 3600));
  const [claimDeadline, setClaimDeadline] = useState(() => localInput(Math.floor(Date.now() / 1000) + 10_800));
  const [minRating, setMinRating] = useState("0");

  useEffect(() => {
    const clock = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1_000);
    return () => window.clearInterval(clock);
  }, []);

  const refresh = useCallback(async (address = cupAddress) => {
    if (!address) {
      setCup(null);
      return;
    }
    const view = await fetchCupView(address, wallet?.publicKey.toBase58());
    setCup(view);
    if (wallet) setBalance(await fetchSponsorUsdcBalance(wallet.publicKey));
  }, [cupAddress, wallet]);

  useEffect(() => {
    let active = true;
    const initialLoad = window.setTimeout(() => {
      void refresh().catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : String(cause));
      });
    }, 0);
    const poll = window.setInterval(() => {
      if (cupAddress) void refresh().catch(() => undefined);
    }, 5_000);
    return () => {
      active = false;
      window.clearTimeout(initialLoad);
      window.clearInterval(poll);
    };
  }, [cupAddress, refresh]);

  const run = async (
    name: string,
    action: () => Promise<string | { signature: string; address: string }>,
  ) => {
    if (!wallet) {
      setError("Connect the sponsor wallet first.");
      return;
    }
    setBusy(name);
    setError(null);
    setStatus(`${name} submitted…`);
    try {
      const result = await action();
      if (typeof result === "string") {
        setStatus(`${name} confirmed · ${shortAddress(result)}`);
        await refresh();
      } else {
        setCupAddress(result.address);
        setStatus(`${name} confirmed · ${shortAddress(result.signature)}`);
        await refresh(result.address);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setStatus(null);
    } finally {
      setBusy(null);
    }
  };

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!wallet) return;
    await run("create cup", async () => {
      const created = await createSponsorCup({
        wallet,
        title,
        sponsorName,
        sponsorUrl,
        tagline,
        prizeTotal: parseUsdcAmount(prize),
        startsAt: Math.floor(new Date(startsAt).getTime() / 1000),
        endsAt: Math.floor(new Date(endsAt).getTime() / 1000),
        claimDeadline: Math.floor(new Date(claimDeadline).getTime() / 1000),
        minRatingPoints: Number(minRating),
      });
      setCupAddress(created.cup.toBase58());
      return { signature: created.signature, address: created.cup.toBase58() };
    });
  };

  const isSponsor = Boolean(cup && wallet && cup.sponsor === wallet.publicKey.toBase58());
  const funded = cup ? cup.vaultBalance >= cup.prizeTotal : false;

  return (
    <div className="sponsor-layout">
      <section className="panel sponsor-create" aria-labelledby="create-title">
        <div className="panel-head">
          <h2 className="panel-title" id="create-title">Post a sponsor cup</h2>
          <span className="network-tag">Devnet USDC only</span>
        </div>
        <form className="panel-body sponsor-form" onSubmit={(event) => void create(event)}>
          <label>
            Cup title
            <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Daily Signal Cup" maxLength={64} required />
          </label>
          <label>
            Sponsor name
            <input value={sponsorName} onChange={(event) => setSponsorName(event.target.value)} placeholder="Project or community" maxLength={32} required />
          </label>
          <label>
            Campaign URL · optional
            <input type="url" value={sponsorUrl} onChange={(event) => setSponsorUrl(event.target.value)} placeholder="https://" maxLength={120} />
          </label>
          <label>
            Campaign line · optional
            <input value={tagline} onChange={(event) => setTagline(event.target.value)} placeholder="One short line for players" maxLength={80} />
          </label>
          <label>
            Prize total · USDC
            <input value={prize} onChange={(event) => setPrize(event.target.value)} inputMode="decimal" required />
          </label>
          <label>
            Starts
            <input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} required />
          </label>
          <label>
            Ends
            <input type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} required />
          </label>
          <label>
            Claim deadline
            <input type="datetime-local" value={claimDeadline} onChange={(event) => setClaimDeadline(event.target.value)} required />
          </label>
          <label>
            Minimum rating
            <input value={minRating} onChange={(event) => setMinRating(event.target.value)} inputMode="numeric" required />
          </label>
          <p className="overlay-note">The program stores the title hash and terms. A signed Solana Memo carries the readable campaign identity, bound to this cup and sponsor.</p>
          <Link className="risk-link" href="/fair-play">Read sponsor and fair-play limits</Link>
          <button className="button button-primary" type="submit" disabled={!wallet || Boolean(busy)}>
            {busy === "create cup" ? "Creating…" : "Create cup"}
          </button>
        </form>
      </section>

      <section className="panel sponsor-sheet" aria-labelledby="manage-title">
        <div className="panel-head">
          <h2 className="panel-title" id="manage-title">Sponsor timing sheet</h2>
          <span className="network-tag">{wallet ? `${formatUsdc(balance)} USDC available` : "Sponsor wallet required"}</span>
        </div>
        <div className="panel-body">
          <form
            className="verifier-form cup-loader"
            onSubmit={(event) => {
              event.preventDefault();
              setError(null);
              void refresh(cupAddress).catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)));
            }}
          >
            <label htmlFor="cup-address">Cup address</label>
            <div className="verifier-input-row">
              <input id="cup-address" value={cupAddress} onChange={(event) => setCupAddress(event.target.value)} spellCheck={false} />
              <button className="button" type="submit">Load cup</button>
            </div>
          </form>

          {error ? <p className="status-error" role="alert">{error}</p> : null}
          {status ? <p className="status-message">{status}</p> : null}

          {cup ? (
            <>
              {cup.courseState === "pending" ? <StatePanels kind="vrf-pending" actionLabel="Check again" href="/sponsor" /> : null}
              {cup.state === "draft" && balance < cup.prizeTotal ? <StatePanels kind="insufficient-usdc" actionLabel="Open Circle faucet" href="https://faucet.circle.com" /> : null}
              {cup.state === "closed" ? <StatePanels kind={cup.rows.length === 0 ? "no-qualifiers" : "cup-closed"} /> : null}
              {wallet && cup.rows.some((row) => row.player === wallet.publicKey.toBase58() && row.claimed) ? <StatePanels kind="already-claimed" /> : null}
              <div className="sponsor-purse">
                <p className="cup-campaign-title">{cup.metadata?.title ?? "Signal Run cup"}</p>
                <p className="slip-score">{formatUsdc(cup.prizeTotal)}</p>
                <p className="slip-label">
                  USDC · {cup.metadata?.sponsorName ?? shortAddress(cup.sponsor)} · {funded ? "FUNDED" : "AWAITING FUNDING"}
                </p>
                {cup.metadata?.tagline ? <p className="campaign-line">{cup.metadata.tagline}</p> : null}
                {cup.metadata?.sponsorUrl ? (
                  <a className="campaign-link" href={cup.metadata.sponsorUrl} target="_blank" rel="noreferrer">
                    Visit sponsor campaign
                  </a>
                ) : null}
              </div>
              <dl className="slip-table">
                <dt>State</dt><dd>{cup.state}</dd>
                <dt>Title hash</dt><dd>{cup.titleHash.slice(0, 18)}…</dd>
                <dt>Split</dt><dd>{formatUsdc(cup.prizeFirst)} / {formatUsdc(cup.prizeSecond)} / {formatUsdc(cup.prizeThird)}</dd>
                <dt>Vault balance</dt><dd>{formatUsdc(cup.vaultBalance)} USDC</dd>
                <dt>Course</dt><dd>{cup.courseState}</dd>
                <dt>Window</dt><dd>Starts {now >= cup.startsAt ? "OPENED" : formatCountdown(cup.startsAt - now)} → {formatCountdown(cup.endsAt - now)}</dd>
                <dt>Claim deadline</dt><dd>{formatCountdown(cup.claimDeadline - now)}</dd>
                <dt>Minimum rating</dt><dd>{cup.minRatingPoints}</dd>
              </dl>

              <div className="sponsor-actions">
                <button type="button" disabled={!isSponsor || Boolean(busy) || cup.courseState !== "pending"} onClick={() => void run("request seed", () => requestCupSeed({ wallet: wallet!, cup: new PublicKey(cup.address) }))}>
                  {busy === "request seed" ? "Requesting VRF…" : "Request VRF seed"}
                </button>
                <button type="button" disabled={!isSponsor || Boolean(busy) || cup.state !== "draft"} onClick={() => void run("fund cup", () => fundSponsorCup({ wallet: wallet!, cup: new PublicKey(cup.address) }))}>
                  {busy === "fund cup" ? "Funding…" : "Fund purse"}
                </button>
                <button type="button" disabled={!isSponsor || Boolean(busy) || cup.state !== "funded" || cup.courseState !== "seeded" || now < cup.startsAt} onClick={() => void run("open cup", () => sponsorCupAction({ wallet: wallet!, cup: new PublicKey(cup.address), action: "open" }))}>
                  Open cup
                </button>
                <button type="button" disabled={!isSponsor || Boolean(busy) || !["draft", "funded"].includes(cup.state)} onClick={() => void run("cancel cup", () => sponsorCupAction({ wallet: wallet!, cup: new PublicKey(cup.address), action: "cancel" }))}>
                  Cancel + refund
                </button>
                <button type="button" disabled={Boolean(busy) || cup.state !== "open" || now < cup.endsAt} onClick={() => void run("close cup", () => sponsorCupAction({ wallet: wallet!, cup: new PublicKey(cup.address), action: "close" }))}>
                  Close cup
                </button>
                <button type="button" disabled={!isSponsor || Boolean(busy) || cup.state !== "closed" || now < cup.claimDeadline} onClick={() => void run("reclaim", () => sponsorCupAction({ wallet: wallet!, cup: new PublicKey(cup.address), action: "reclaim" }))}>
                  Reclaim remainder
                </button>
              </div>

              <h3 className="passport-subhead">Entries + claims</h3>
              {cup.rows.length === 0 ? (
                <p className="tower-empty">No verified entries posted yet.</p>
              ) : (
                cup.rows.map((row) => (
                  <div className="tower-row" key={row.player}>
                    <span>{String(row.position).padStart(2, "0")}</span>
                    <span>{shortAddress(row.player)}</span>
                    <span>{row.score.toLocaleString()} · {row.claimed ? "CLAIMED" : "OPEN"}</span>
                  </div>
                ))
              )}
            </>
          ) : (
            <p className="tower-empty">Load a cup to inspect its purse and lifecycle.</p>
          )}
        </div>
      </section>
    </div>
  );
}
