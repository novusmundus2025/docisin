// One non-exportable Web Crypto key per app profile. Only a derived value
// reaches the account store. A password login never depends on this storage.
export function quickAccess(root, field, scope) {
  const form = root.closest("form");
  const key = "quick-v1:" + scope;
  let profiles = [];
  try {
    profiles = JSON.parse(localStorage.getItem(key) || "[]").filter(
      (n) => typeof n === "string",
    );
  } catch {}
  const mode = document.createElement("select");
  mode.setAttribute("aria-label", "Sign-in method");
  const fields = document.createElement("div");
  const label = document.createElement("label");
  label.textContent = "Sign-in method";
  label.append(mode);
  const hint = document.createElement("p");
  hint.className = "loginHint";
  hint.setAttribute("aria-live", "polite");
  const render = () => {
    fields.replaceChildren();
    hint.textContent = {
      pin: "Enter your four-digit PIN for this device.",
      password: "Enter your account name and password.",
      set: "Confirm your password to set a new PIN on this device.",
      clear: "This removes your PINs on every device. Your password will still work.",
    }[mode.value];
    const input = (caption, name, type = "password", pin = false) => {
      const label = document.createElement("label");
      label.textContent = caption;
      const el = document.createElement("input");
      el.name = name;
      el.placeholder =
        name === "password" ? "Enter your password" : "Enter your username";
      el.type = type;
      el.required = true;
      el.autocomplete = pin
        ? "off"
        : type === "text"
          ? "username"
          : "current-password";
      if (pin) {
        el.inputMode = "numeric";
        el.pattern = "[0-9]{4}";
        el.maxLength = 4;
        el.placeholder = "4 digits";
      }
      label.append(el);
      fields.append(label);
      return el;
    };
    if (mode.value === "pin") {
      const label = document.createElement("label");
      label.textContent = "Account";
      const select = document.createElement("select");
      select.name = field;
      for (const n of profiles) select.add(new Option(n, n));
      label.append(select);
      fields.append(label);
      input("Personal PIN", "digits", "password", true);
    } else {
      input(field === "username" ? "Username" : "Name", field, "text");
      input("Password", "password");
      if (mode.value === "set") {
        input("New PIN on this device", "digits", "password", true);
        input("Repeat PIN", "repeatDigits", "password", true);
      }
    }
  };
  if (profiles.length) mode.add(new Option("Quick login · PIN", "pin"));
  mode.add(new Option("Sign in with password", "password"));
  if (globalThis.crypto?.subtle && globalThis.indexedDB) {
    mode.add(new Option("Set or reset PIN with password", "set"));
    mode.add(new Option("Remove all my PINs with password", "clear"));
  }
  mode.onchange = render;
  root.replaceChildren(label, hint, fields);
  render();
  form.quickScope = scope;
  form.quickMode = mode;
}
async function deviceKey(scope, create) {
  const request = indexedDB.open("quick-login-v1", 1);
  request.onupgradeneeded = () => request.result.createObjectStore("keys");
  const db = await new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    const candidate = create
      ? {
          id: crypto.randomUUID(),
          key: await crypto.subtle.generateKey(
            { name: "HMAC", hash: "SHA-256" },
            false,
            ["sign"],
          ),
        }
      : null;
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("keys", "readwrite"),
        store = tx.objectStore("keys"),
        get = store.get(scope);
      get.onsuccess = () => {
        if (!get.result && candidate) store.add(candidate, scope);
      };
      tx.oncomplete = () => resolve(get.result || candidate);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
export async function quickRequest(form) {
  const mode = form.quickMode.value,
    scope = form.quickScope;
  const data = Object.fromEntries(new FormData(form));
  return prepareQuick(mode, scope, data);
}
async function prepareQuick(mode, scope, data) {
  const name = (data.username ?? data.name).trim();
  const { digits, repeatDigits } = data;
  delete data.digits;
  delete data.repeatDigits;
  if (mode === "set" || mode === "pin") {
    if (!/^[0-9]{4}$/.test(digits)) throw Error("Enter exactly four digits.");
    if (mode === "set" && digits !== repeatDigits)
      throw Error("PINs do not match.");
    const device = await deviceKey(scope, mode === "set").catch(() => null);
    if (!device)
      throw Error("Device storage is unavailable. Sign in with your password.");
    const bytes = new TextEncoder().encode(
      JSON.stringify([scope, name.toLowerCase(), digits]),
    );
    const proof = await crypto.subtle.sign("HMAC", device.key, bytes);
    data.quickId = device.id;
    data[mode === "set" ? "setProof" : "pinProof"] = Array.from(
      new Uint8Array(proof),
      (b) => b.toString(16).padStart(2, "0"),
    ).join("");
  }
  if (mode === "clear") data.clearPins = true;
  return {
    data,
    remember() {
      if (mode === "password") return;
      try {
        const key = "quick-v1:" + scope;
        const others = JSON.parse(localStorage.getItem(key) || "[]").filter(
          (n) => n.toLowerCase() !== name.toLowerCase(),
        );
        localStorage.setItem(
          key,
          JSON.stringify(mode === "clear" ? others : [name, ...others]),
        );
      } catch {}
    },
  };
}

// Called only after a successful password check, before opening the workspace.
export async function offerPin(scope, account, force = false) {
  if (
    !account.password ||
    account.clearPins ||
    account.setProof ||
    !globalThis.crypto?.subtle ||
    !globalThis.indexedDB
  )
    return;
  const name = (account.username ?? account.name).trim();
  try {
    const key = "quick-v1:" + scope;
    const known = JSON.parse(localStorage.getItem(key) || "[]");
    if (
      !force &&
      known.some((n) => n.toLowerCase() === name.toLowerCase()) &&
      (await deviceKey(scope, false))
    )
      return;
    if (!(await deviceKey(scope, true))) return;
  } catch {
    return;
  }

  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-labelledby", "pin-title");
  dialog.style.cssText =
    "position:fixed;inset:0;margin:auto;width:min(390px,92vw);max-height:92dvh;overflow:auto;border:0;border-radius:18px;padding:0;background:white;color:#17313c;box-shadow:0 18px 70px #10273855";
  const form = document.createElement("form");
  form.style.cssText =
    "display:grid;gap:14px;padding:24px;width:100%;box-sizing:border-box;text-align:left";
  const title = document.createElement("h2");
  title.id = "pin-title";
  title.textContent = "Set up your PIN";
  title.style.cssText = "font-size:22px;margin:0;color:inherit";
  const hint = document.createElement("p");
  hint.textContent =
    "Choose four digits for " +
    name +
    " on this device. You can still sign in with your password.";
  hint.style.cssText =
    "margin:0;font-size:14px;line-height:1.5;color:#465f6b;overflow-wrap:anywhere";
  form.append(title, hint);
  for (const [field, text] of [
    ["digits", "New PIN"],
    ["repeatDigits", "Confirm PIN"],
  ]) {
    const label = document.createElement("label");
    label.textContent = text;
    label.style.cssText =
      "display:grid;gap:6px;color:inherit;font-size:14px;font-weight:600";
    const input = document.createElement("input");
    Object.assign(input, {
      name: field,
      type: "password",
      inputMode: "numeric",
      pattern: "[0-9]{4}",
      maxLength: 4,
      required: true,
      autocomplete: "off",
      placeholder: "4 digits",
    });
    input.style.cssText =
      "width:100%;box-sizing:border-box;border:1px solid #abc0c6;border-radius:9px;padding:12px;background:white;color:#17313c;font-size:16px";
    label.append(input);
    form.append(label);
  }
  const error = document.createElement("div");
  error.setAttribute("role", "alert");
  error.hidden = true;
  const save = document.createElement("button"),
    later = document.createElement("button");
  save.type = "submit";
  save.textContent = "Save PIN";
  later.type = "button";
  later.textContent = "Not now";
  for (const button of [save, later])
    button.style.cssText =
      "display:block;padding:12px;border-radius:10px;font-weight:600;cursor:pointer;border:0;" +
      (button === save
        ? "background:#08766d;color:white"
        : "background:#edf3f4;color:#21424a");
  form.append(error, save, later);
  dialog.append(form);
  document.body.append(dialog);
  try {
    return await new Promise((resolve) => {
      later.onclick = () => resolve();
      dialog.oncancel = () => resolve();
      form.onsubmit = async (event) => {
        event.preventDefault();
        save.disabled = true;
        try {
          const data = Object.fromEntries(new FormData(form));
          resolve(await prepareQuick("set", scope, { ...account, ...data }));
        } catch (e) {
          error.hidden = false;
          error.textContent = e.message;
          save.disabled = false;
        }
      };
      dialog.showModal();
    });
  } finally {
    dialog.remove();
  }
}
