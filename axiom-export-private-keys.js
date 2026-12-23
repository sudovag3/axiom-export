/**
 * Axiom wallet export.
 * One-line start:
 *   fetch("https://raw.githubusercontent.com/sudovag3/axiom-export/main/axiom-export-private-keys.js").then(r=>r.text()).then(eval)
 * Complete Security Check yourself. The script never clicks Continue with Google.
 */
(async () => {
  const VERIFY_TIMEOUT_MS = 60000;
  const VERIFY_POLL_MS = 1000;
  const STEP_MS = 480;
  const HINT_ID = "axiom-verify-hint";
  const RUN_ID = "axiom-export-running";
  const STOP_ID = "axiom-export-stop";
  const HUD_ID = "axiom-export-hud";
  const STYLE_ID = "axiom-export-style";

  let stopped = false;
  const stopWaiters = [];

  class StoppedError extends Error {
    constructor() {
      super("Export stopped");
      this.name = "StoppedError";
    }
  }

  const assertRunning = () => {
    if (stopped) throw new StoppedError();
  };

  const sleep = (ms) =>
    new Promise((resolve, reject) => {
      let timer = null;
      const finish = (fn, value) => {
        if (timer) clearTimeout(timer);
        const idx = stopWaiters.indexOf(onStop);
        if (idx >= 0) stopWaiters.splice(idx, 1);
        fn(value);
      };
      const onStop = () => finish(reject, new StoppedError());
      const tick = (left) => {
        if (stopped) {
          onStop();
          return;
        }
        if (left <= 0) {
          finish(resolve);
          return;
        }
        timer = setTimeout(() => tick(left - 50), Math.min(50, left));
      };
      stopWaiters.push(onStop);
      tick(ms);
    });

  const pause = (ms = STEP_MS) => sleep(ms);

  const styles = {
    badge: "background:#2563eb;color:#fff;padding:2px 8px;border-radius:999px;font:700 11px/1.4 sans-serif;",
    ok: "background:#059669;color:#fff;padding:2px 8px;border-radius:999px;font:700 11px/1.4 sans-serif;",
    wait: "background:#d97706;color:#fff;padding:2px 8px;border-radius:999px;font:700 11px/1.4 sans-serif;",
    bad: "background:#dc2626;color:#fff;padding:2px 8px;border-radius:999px;font:700 11px/1.4 sans-serif;",
    text: "color:#93c5fd;font:600 12px/1.4 sans-serif;",
    dim: "color:#94a3b8;font:500 12px/1.4 sans-serif;",
  };

  const log = (kind, message, extra) => {
    const badge = styles[kind] || styles.badge;
    if (extra === undefined) {
      console.log("%c AXIOM %c " + message, badge, styles.text);
      return;
    }
    console.log("%c AXIOM %c " + message, badge, styles.text, extra);
  };

  const normalize = (value) =>
    String(value || "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();

  const isVisible = (el) => {
    if (!el) return false;
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return (
      style.display !== "none" &&
      style.visibility !== "hidden" &&
      Number(style.opacity) !== 0 &&
      rect.width > 0 &&
      rect.height > 0
    );
  };

  const click = (el) => {
    assertRunning();
    el.scrollIntoView({ block: "center", inline: "center" });
    el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    el.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
    el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    el.click();
  };

  const hover = (el) => {
    el.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }));
    el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    el.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
  };

  const waitFor = async (finder, label, timeoutMs = 8000) => {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      assertRunning();
      const found = finder();
      if (found) return found;
      await sleep(100);
    }
    throw new Error("Timed out waiting for: " + label);
  };

  const findClickableByText = (text) => {
    const want = normalize(text);
    const nodes = document.querySelectorAll(
      "button, a, [role='button'], [role='menuitem']"
    );
    return [...nodes].find((el) => {
      if (!isVisible(el)) return false;
      const label = normalize(
        el.getAttribute("aria-label") || el.innerText || el.textContent
      );
      return label === want || label.includes(want);
    });
  };

  const findSmallestVisible = (predicate) => {
    const matches = [...document.querySelectorAll("div, section, [role='dialog']")]
      .filter((el) => isVisible(el) && predicate(el))
      .sort((a, b) => {
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        return ra.width * ra.height - rb.width * rb.height;
      });
    return matches[0] || null;
  };

  const findSecurityCheckModal = () =>
    findSmallestVisible((el) => {
      const text = normalize(el.innerText);
      return text.includes("security check") && text.includes("continue with google");
    });

  const findPrivateKeyModal = () =>
    findSmallestVisible((el) => {
      const text = normalize(el.innerText);
      if (text.includes("security check") && text.includes("continue with google")) {
        return false;
      }
      return text.includes("private key") && text.includes("wallet address");
    });

  const findRevealButton = () =>
    findClickableByText("Reveal private key") ||
    findClickableByText("Reveal Private Key");

  const findCloseButton = (root) => {
    const scope = root || document;
    return (
      [...scope.querySelectorAll("button")].find((el) => {
        if (!isVisible(el)) return false;
        const label = normalize(el.getAttribute("aria-label") || el.innerText);
        return label === "close" || label === "x";
      }) || findClickableByText("Close")
    );
  };

  const removeHint = () => {
    document.getElementById(HINT_ID)?.remove();
  };

  let hintObserver = null;
  let hintWatchTimer = null;

  const stopHintWatch = () => {
    hintObserver?.disconnect();
    hintObserver = null;
    if (hintWatchTimer) {
      clearInterval(hintWatchTimer);
      hintWatchTimer = null;
    }
  };

  const syncHintWithModal = () => {
    if (stopped) {
      removeHint();
      return false;
    }
    const modal = findSecurityCheckModal();
    if (!modal) {
      removeHint();
      return false;
    }
    showVerifyHint(modal);
    return true;
  };

  const startHintWatch = () => {
    stopHintWatch();
    hintObserver = new MutationObserver((mutations) => {
      const hint = document.getElementById(HINT_ID);
      const onlyHintChanges = mutations.every((mutation) => {
        const node = mutation.target;
        return hint && (node === hint || hint.contains(node));
      });
      if (!onlyHintChanges) syncHintWithModal();
    });
    hintObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
    hintWatchTimer = setInterval(syncHintWithModal, 200);
  };

  const showVerifyHint = (modal) => {
    const rect = modal.getBoundingClientRect();
    let box = document.getElementById(HINT_ID);
    if (!box) {
      box = document.createElement("div");
      box.id = HINT_ID;
      document.body.appendChild(box);
    }
    box.style.cssText = [
      "position:fixed",
      `left:${Math.max(8, rect.left - 10)}px`,
      `top:${Math.max(8, rect.top - 10)}px`,
      `width:${rect.width + 20}px`,
      `height:${rect.height + 20}px`,
      "border:3px solid #ff3b3b",
      "border-radius:14px",
      "z-index:2147483646",
      "pointer-events:none",
      "box-shadow:0 0 0 9999px rgba(0,0,0,.28)",
    ].join(";");

    let label = box.querySelector("[data-hint-label]");
    if (!label) {
      label = document.createElement("div");
      label.dataset.hintLabel = "1";
      box.appendChild(label);
    }
    const labelAbove = rect.top > 48;
    label.textContent = "Please process verify";
    label.style.cssText = [
      "position:absolute",
      "left:50%",
      labelAbove ? "top:-38px" : "top:8px",
      "transform:translateX(-50%)",
      "background:#ff3b3b",
      "color:#fff",
      "padding:6px 12px",
      "border-radius:8px",
      "font:700 14px/1.2 sans-serif",
      "white-space:nowrap",
    ].join(";");
  };

  const setStatus = (text) => {
    const hud = document.getElementById(HUD_ID);
    const label = hud?.querySelector("[data-status]");
    if (label) label.textContent = text;
  };

  const removeRunUi = () => {
    document.getElementById(RUN_ID)?.remove();
    document.getElementById(STOP_ID)?.remove();
    document.getElementById(HUD_ID)?.remove();
    document.getElementById(STYLE_ID)?.remove();
  };

  const closeModalNow = () => {
    const modal = findPrivateKeyModal() || findSecurityCheckModal();
    const closeBtn = findCloseButton(modal);
    if (closeBtn) {
      try {
        closeBtn.click();
      } catch (_err) {
        /* ignore */
      }
    }
  };

  const stopExport = () => {
    if (stopped) return;
    stopped = true;
    stopHintWatch();
    removeHint();
    removeRunUi();
    closeModalNow();
    while (stopWaiters.length) {
      const reject = stopWaiters.pop();
      try {
        reject();
      } catch (_err) {
        /* ignore */
      }
    }
    log("bad", "Stopped");
  };

  const showRunUi = () => {
    removeRunUi();

    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      @keyframes axiom-export-pulse {
        0%, 100% { box-shadow: inset 0 0 0 4px #3b82f6, 0 0 0 0 rgba(59,130,246,.0); }
        50% { box-shadow: inset 0 0 0 4px #93c5fd, 0 0 22px 2px rgba(59,130,246,.45); }
      }
      @keyframes axiom-export-spin { to { transform: rotate(360deg); } }
      @keyframes axiom-export-dot {
        0%, 80%, 100% { opacity: .25; transform: translateY(0); }
        40% { opacity: 1; transform: translateY(-2px); }
      }
    `;
    document.body.appendChild(style);

    const border = document.createElement("div");
    border.id = RUN_ID;
    border.style.cssText = [
      "position:fixed",
      "inset:0",
      "box-sizing:border-box",
      "pointer-events:none",
      "z-index:2147483645",
      "animation:axiom-export-pulse 1.4s ease-in-out infinite",
    ].join(";");
    document.body.appendChild(border);

    const hud = document.createElement("div");
    hud.id = HUD_ID;
    hud.innerHTML = [
      '<span style="width:14px;height:14px;border:2px solid rgba(255,255,255,.25);border-top-color:#fff;border-radius:50%;display:inline-block;animation:axiom-export-spin .7s linear infinite;"></span>',
      '<span data-status>Export running</span>',
      '<span style="display:inline-flex;gap:3px;margin-left:2px;">',
      '<i style="width:4px;height:4px;border-radius:50%;background:#93c5fd;display:inline-block;animation:axiom-export-dot 1s infinite;"></i>',
      '<i style="width:4px;height:4px;border-radius:50%;background:#93c5fd;display:inline-block;animation:axiom-export-dot 1s .15s infinite;"></i>',
      '<i style="width:4px;height:4px;border-radius:50%;background:#93c5fd;display:inline-block;animation:axiom-export-dot 1s .3s infinite;"></i>',
      "</span>",
    ].join("");
    hud.style.cssText = [
      "position:fixed",
      "top:14px",
      "left:50%",
      "transform:translateX(-50%)",
      "z-index:2147483647",
      "display:flex",
      "align-items:center",
      "gap:8px",
      "padding:8px 14px",
      "border-radius:999px",
      "background:rgba(15,23,42,.92)",
      "color:#fff",
      "font:700 12px/1.2 sans-serif",
      "box-shadow:0 10px 30px rgba(0,0,0,.35)",
      "pointer-events:none",
    ].join(";");
    document.body.appendChild(hud);

    const stop = document.createElement("button");
    stop.id = STOP_ID;
    stop.type = "button";
    stop.setAttribute("aria-label", "stop exporting");
    stop.innerHTML =
      '<span style="display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;background:#ff3b3b;color:#fff;font:800 14px/1 sans-serif;">×</span><span>stop exporting</span>';
    stop.style.cssText = [
      "position:fixed",
      "right:16px",
      "bottom:16px",
      "z-index:2147483647",
      "display:flex",
      "align-items:center",
      "gap:8px",
      "padding:8px 12px 8px 8px",
      "border:0",
      "border-radius:999px",
      "background:#111827",
      "color:#fff",
      "box-shadow:0 8px 24px rgba(0,0,0,.35)",
      "font:700 13px/1.2 sans-serif",
      "cursor:pointer",
    ].join(";");
    stop.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      stopExport();
    });
    document.body.appendChild(stop);
  };

  const compactKey = (value) => String(value || "").replace(/\s+/g, "").trim();

  const looksLikePrivateKey = (value) => {
    const text = compactKey(value);
    if (/^(0x)?[0-9a-fA-F]{64}$/.test(text)) return true;
    if (/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(text)) return true;
    return false;
  };

  const keyKind = (value) => {
    const text = compactKey(value);
    if (/^(0x)?[0-9a-fA-F]{64}$/.test(text)) return "evm";
    if (/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(text)) return "solana";
    return "unknown";
  };

  const extractPrivateKey = (root) => {
    if (!root) return null;
    const fields = [...root.querySelectorAll("input, textarea")];
    for (const field of fields) {
      const compact = compactKey(field.value);
      if (looksLikePrivateKey(compact)) return compact;
    }
    const nodes = [...root.querySelectorAll("code, pre, p, span, div, button")];
    for (const el of nodes) {
      const compact = compactKey(el.innerText || el.textContent || "");
      if (looksLikePrivateKey(compact)) return compact;
    }
    return null;
  };

  const ADDRESS_RE =
    /\b(0x[a-fA-F0-9]{2,}\.\.\.[a-fA-F0-9]{2,}|[1-9A-HJ-NP-Za-km-z]{3,}\.\.\.[1-9A-HJ-NP-Za-km-z]{3,})\b/;

  const readModalAddress = (modal) => {
    const text = String(modal?.innerText || "");
    const match = text.match(ADDRESS_RE);
    return match ? match[0] : "";
  };

  const exportedWallets = [];

  const savedMeta = () =>
    exportedWallets.map((item) => ({
      name: item.name || "",
      address: item.address || "",
      chain: item.chain || keyKind(item.privateKey),
      exportedAt: item.exportedAt || "",
    }));

  const saveKey = (entry) => {
    const next = exportedWallets.filter((item) => {
      if (entry.privateKey && item.privateKey === entry.privateKey) return false;
      if (entry.address && item.address && item.address === entry.address) return false;
      return true;
    });
    next.push(entry);
    exportedWallets.length = 0;
    exportedWallets.push(...next);
    return exportedWallets;
  };

  const downloadJson = (wallets) => {
    const payload = {
      exportedAt: new Date().toISOString(),
      count: wallets.length,
      wallets: wallets.map((item) => ({
        name: item.name || "",
        address: item.address || "",
        chain: item.chain || keyKind(item.privateKey),
        privateKey: item.privateKey || "",
        exportedAt: item.exportedAt || "",
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    link.href = url;
    link.download = "axiom-wallets-" + stamp + ".json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return payload.count;
  };

  const walletMetaFromButton = (exportBtn, index) => {
    let node = exportBtn;
    for (let depth = 0; depth < 12 && node; depth += 1) {
      const text = String(node.innerText || node.textContent || "");
      const addressMatch = text.match(ADDRESS_RE);
      if (addressMatch) {
        const nameField = node.querySelector("input, textarea");
        const address = addressMatch[0];
        return {
          index,
          name: (nameField?.value || "Axiom Main").trim(),
          address,
          chain: address.startsWith("0x") ? "evm" : "solana",
        };
      }
      node = node.parentElement;
    }
    return {
      index,
      name: "wallet",
      address: "wallet-" + (index + 1),
      chain: "unknown",
    };
  };

  const listExportButtons = () =>
    [...document.querySelectorAll("button")].filter((el) => {
      const aria = normalize(el.getAttribute("aria-label") || "");
      const text = normalize(el.innerText || el.textContent);
      return aria === "export private keys" || text === "export private keys";
    });

  const walletsPageReady = () =>
    listExportButtons().length > 0 ||
    findClickableByText("Search Wallet") ||
    normalize(document.body.innerText).includes("source wallets");

  const closeOpenModal = async () => {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const modal = findPrivateKeyModal() || findSecurityCheckModal();
      if (!modal) break;
      const closeBtn = findCloseButton(modal);
      if (closeBtn) click(closeBtn);
      else document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await pause(320);
    }
    stopHintWatch();
    removeHint();
  };

  const openManageWallets = async () => {
    if (walletsPageReady() && listExportButtons().length) {
      log("ok", "Manage Wallets already open");
      return;
    }

    if (location.pathname.startsWith("/portfolio")) {
      const walletsTab = findClickableByText("Wallets");
      if (walletsTab) {
        setStatus("Opening Wallets");
        click(walletsTab);
        await pause();
      }
      if (listExportButtons().length) return;
    }

    setStatus("Opening profile");
    const accountMenu = await waitFor(
      () =>
        document.querySelector('button[aria-label="Account menu"]') ||
        [...document.querySelectorAll("button")].find(
          (el) =>
            isVisible(el) &&
            normalize(el.getAttribute("aria-label")) === "account menu"
        ),
      "profile icon (Account menu)"
    );
    click(accountMenu);
    log("badge", "1/3  Account menu");
    await pause();

    const accountAndSecurity = await waitFor(
      () => findClickableByText("Account and Security"),
      "Account and Security"
    );
    click(accountAndSecurity);
    log("badge", "2/3  Account and Security");
    await pause();

    const manageWallets = await waitFor(
      () => findClickableByText("Manage Wallets"),
      "Manage Wallets"
    );
    click(manageWallets);
    log("badge", "3/3  Manage Wallets");
    await pause();

    await waitFor(walletsPageReady, "Manage Wallets page");
    const walletsTab = findClickableByText("Wallets");
    if (walletsTab && !listExportButtons().length) {
      click(walletsTab);
      await pause();
    }
  };

  showRunUi();
  log("badge", "Export started");
  setStatus("Export running");

  try {
    await openManageWallets();

    const exportButtons = await waitFor(() => {
      const buttons = listExportButtons();
      return buttons.length ? buttons : null;
    }, "Export Private Keys buttons");

    log("ok", "Wallets found: " + exportButtons.length, savedMeta());
    const results = [];
    const seenKeys = new Set();
    await closeOpenModal();

    for (let i = 0; i < exportButtons.length; i += 1) {
      assertRunning();
      await closeOpenModal();
      const exportBtn = listExportButtons()[i];
      if (!exportBtn) {
        log("bad", "Export button disappeared: " + (i + 1));
        results.push({ index: i, ok: false, error: "Export button disappeared" });
        continue;
      }

      const meta = walletMetaFromButton(exportBtn, i);
      setStatus("Wallet " + (i + 1) + "/" + exportButtons.length + "  " + meta.address);
      log("badge", "Wallet " + (i + 1) + "/" + exportButtons.length + "  " + meta.address + "  " + meta.chain);

      hover(exportBtn.parentElement || exportBtn);
      await pause(280);
      click(exportBtn);
      await pause();

      const securityModal = await waitFor(findSecurityCheckModal, "Security Check modal");
      showVerifyHint(securityModal);
      startHintWatch();
      setStatus("Please process verify  ·  " + meta.address);
      log("wait", "Please process verify  ·  " + meta.address);

      let verified = null;
      let closedWithoutVerify = false;
      let missingSince = 0;
      const verifyStarted = Date.now();
      while (Date.now() - verifyStarted < VERIFY_TIMEOUT_MS) {
        assertRunning();
        verified = findRevealButton() || findPrivateKeyModal();
        if (verified) break;

        if (!findSecurityCheckModal()) {
          removeHint();
          missingSince = missingSince || Date.now();
          if (Date.now() - missingSince > 2000) {
            closedWithoutVerify = true;
            break;
          }
        } else {
          missingSince = 0;
        }
        await sleep(VERIFY_POLL_MS);
      }

      stopHintWatch();
      removeHint();

      if (closedWithoutVerify) {
        log("bad", "Security Check closed  ·  " + meta.address);
        results.push({ ...meta, ok: false, error: "Security Check closed" });
        continue;
      }

      if (!verified) {
        log("bad", "Verify timeout  ·  " + meta.address);
        results.push({ ...meta, ok: false, error: "Security Check timeout" });
        await closeOpenModal();
        continue;
      }

      log("ok", "Verified  ·  " + meta.address);
      await pause(360);

      const revealBtn = findRevealButton();
      if (revealBtn) {
        setStatus("Revealing key  ·  " + meta.address);
        click(revealBtn);
        await pause();
      }

      let modal = null;
      let privateKey = null;
      try {
        privateKey = await waitFor(() => {
          modal = findPrivateKeyModal();
          return modal ? extractPrivateKey(modal) : null;
        }, "revealed private key", 8000);
      } catch (_err) {
        modal = findPrivateKeyModal();
        privateKey = extractPrivateKey(modal);
      }

      if (privateKey && seenKeys.has(privateKey)) {
        log("bad", "Duplicate key skipped  ·  " + meta.address);
        results.push({ ...meta, ok: false, error: "Duplicate private key" });
        await closeOpenModal();
        continue;
      }
      if (!privateKey) {
        log("bad", "Key not found  ·  " + meta.address);
        results.push({ ...meta, ok: false, error: "Private key not found after reveal" });
        await closeOpenModal();
        continue;
      }

      const kind = keyKind(privateKey);
      if (meta.chain !== "unknown" && kind !== meta.chain) {
        log("bad", "Key chain mismatch  ·  " + meta.address);
        results.push({
          ...meta,
          ok: false,
          error: "Extracted key does not match wallet chain",
        });
        await closeOpenModal();
        continue;
      }

      const modalAddress = readModalAddress(modal || findPrivateKeyModal());
      saveKey({
        ...meta,
        address: meta.address || modalAddress,
        privateKey,
        exportedAt: new Date().toISOString(),
      });
      seenKeys.add(privateKey);
      results.push({ ...meta, ok: true, keyKind: kind });
      log("ok", "Saved  ·  " + meta.address + "  ·  " + kind);
      await pause(360);
      await closeOpenModal();
      await pause(280);
    }

    const saved = exportedWallets.slice();
    setStatus("Downloading JSON");
    const downloaded = downloadJson(saved);
    log("ok", "Done  ·  saved " + saved.length + "  ·  downloaded " + downloaded, savedMeta());
    return {
      ok: results.every((item) => item.ok),
      results: results.map(({ privateKey, ...rest }) => rest),
      savedCount: saved.length,
      downloaded,
    };
  } catch (err) {
    if (exportedWallets.length) {
      downloadJson(exportedWallets.slice());
      log("wait", "Downloaded partial JSON  ·  " + exportedWallets.length);
    }
    if (err && err.name === "StoppedError") {
      return { ok: false, stopped: true, savedCount: exportedWallets.length };
    }
    log("bad", err && err.message ? err.message : String(err));
    throw err;
  } finally {
    stopHintWatch();
    removeHint();
    removeRunUi();
  }
})();
