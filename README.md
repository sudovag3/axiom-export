# Axiom export

Console script for Axiom Manage Wallets. It opens each wallet export, waits for you to complete Security Check, keeps the keys in memory, and downloads a JSON file.

## One-line start

1. Open https://axiom.trade and sign in
2. Open DevTools Console (`Cmd+Option+J`)
3. Paste this line and press Enter:

```js
fetch("https://raw.githubusercontent.com/sudovag3/axiom-export/main/axiom-export-private-keys.js?v=" + Date.now()).then(r=>r.text()).then(eval)
```

When the red frame says **Please process verify**, complete Security Check yourself. The script waits up to 60 seconds per wallet.

Click **× stop exporting** to abort.

At the end Chrome downloads `axiom-wallets-*.json`. The script does not use `localStorage`.
