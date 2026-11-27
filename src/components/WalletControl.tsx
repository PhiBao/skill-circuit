"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { shortAddress } from "@/lib/format";

let restoreFocusAfterConnect = false;

export function WalletControl() {
  const { publicKey, connecting, disconnect, wallet } = useWallet();
  const { visible, setVisible } = useWalletModal();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const focusTrigger = useCallback(() => triggerRef.current?.focus(), []);
  const setTriggerNode = useCallback((node: HTMLButtonElement | null) => {
    triggerRef.current = node;
    if (node && !node.disabled && restoreFocusAfterConnect) {
      restoreFocusAfterConnect = false;
      window.requestAnimationFrame(() => node.focus());
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePress = (event: MouseEvent | TouchEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutsidePress);
    document.addEventListener("touchstart", closeOnOutsidePress);
    menuRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => {
      document.removeEventListener("mousedown", closeOnOutsidePress);
      document.removeEventListener("touchstart", closeOnOutsidePress);
    };
  }, [open]);

  useEffect(() => {
    if (!visible) return;
    restoreFocusAfterConnect = false;
    const frame = window.requestAnimationFrame(() => {
      const dialog = document.querySelector<HTMLElement>(".wallet-adapter-modal");
      dialog?.querySelector<HTMLButtonElement>("button:not([disabled])")?.focus();
      dialog?.querySelector<HTMLButtonElement>(".wallet-adapter-modal-button-close")
        ?.setAttribute("aria-label", "Close wallet dialog");
    });
    return () => {
      window.cancelAnimationFrame(frame);
      restoreFocusAfterConnect = triggerRef.current?.disabled ?? true;
      focusTrigger();
    };
  }, [visible, focusTrigger]);

  const closeMenu = (returnFocus = false) => {
    setOpen(false);
    setCopied(false);
    if (returnFocus) focusTrigger();
  };

  const moveFocus = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeMenu(true);
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const buttons = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    if (buttons.length === 0) return;
    event.preventDefault();
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home"
      ? 0
      : event.key === "End"
        ? buttons.length - 1
        : event.key === "ArrowDown"
          ? (current + 1) % buttons.length
          : (current - 1 + buttons.length) % buttons.length;
    buttons[next]?.focus();
  };

  const copyAddress = async () => {
    if (!publicKey) return;
    try {
      await navigator.clipboard.writeText(publicKey.toBase58());
      setCopied(true);
      setError(null);
    } catch {
      setError("Could not copy the wallet address.");
    }
  };

  const changeWallet = () => {
    closeMenu();
    setVisible(true);
  };

  const disconnectWallet = async () => {
    closeMenu();
    try {
      await disconnect();
      setError(null);
    } catch {
      setError("Could not disconnect the wallet.");
    }
  };

  const address = publicKey?.toBase58();
  return (
    <div
      className="wallet-control"
      ref={rootRef}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      {publicKey && address ? (
        <>
          <button
            ref={setTriggerNode}
            className="button wallet-button"
            type="button"
            title={wallet?.adapter.name ?? address}
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => {
              setCopied(false);
              setOpen((value) => !value);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                setCopied(false);
                setOpen(true);
              }
            }}
          >
            {shortAddress(address)}
          </button>
          {open ? (
            <div
              className="wallet-menu"
              role="menu"
              aria-label="Wallet actions"
              ref={menuRef}
              onKeyDown={moveFocus}
            >
              <button type="button" role="menuitem" onClick={() => void copyAddress()}>
                {copied ? "Address copied" : "Copy address"}
              </button>
              <button type="button" role="menuitem" onClick={changeWallet}>
                Change wallet
              </button>
              <button type="button" role="menuitem" onClick={() => void disconnectWallet()}>
                Disconnect
              </button>
            </div>
          ) : null}
        </>
      ) : (
        <button
          ref={setTriggerNode}
          className="button wallet-button"
          type="button"
          disabled={connecting}
          onClick={() => setVisible(true)}
        >
          {connecting ? "Connecting…" : "Select wallet"}
        </button>
      )}
      {error ? <span className="wallet-error" role="alert">{error}</span> : null}
    </div>
  );
}
