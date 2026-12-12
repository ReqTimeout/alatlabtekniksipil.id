/**
 * seo/login.mjs — halaman login dashboard sbdental.
 *
 * Design di-port dari socio.my `app/src/routes/(auth)/login/+page.svelte`:
 * brand lockup + kartu form + entrance stagger + shake saat error +
 * toggle password (icon morph) + caps-lock hint.
 * Branding: logo Beriklan (assets/brand.svg) + wordmark teks.
 */

import { icon } from "../runner/lib/icons.mjs";

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export function renderLogin({ error = null } = {}) {
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow, noarchive">
<meta name="referrer" content="no-referrer">
<title>Masuk · Panel SEO Alat Lab Teknik Sipil</title>
<link rel="icon" href="/assets/brand.svg">
<link rel="stylesheet" href="/assets/dashboard.css">
<script>
  /* Terapkan tema tersimpan sebelum render (sama seperti dashboard) supaya
     halaman login tidak berkedip putih saat mode gelap aktif. */
  (function () {
    try {
      var t = localStorage.getItem("sbd-theme");
      if (!t && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) t = "dark";
      if (t === "dark") document.documentElement.classList.add("dark");
    } catch (e) {}
  })();
</script>
</head>
<body>
<div class="auth-shell">
  <div class="auth-backdrop" aria-hidden="true"></div>
  <div class="auth-inner">
    <div class="brand-lockup">
      <img class="brand-mark" src="/assets/brand.svg" alt="Beriklan" width="62" height="62">
      <div>
        <div class="brand-title">beriklan<span class="accent">.seo</span></div>
        <p class="brand-sub">Panel performa SEO untuk <strong>alatlabtekniksipil.id</strong><br>Khusus tim internal</p>
      </div>
    </div>

    ${
      error
        ? '<div class="auth-error" role="alert"><span class="error-pop">' +
          icon("alert", 17) +
          "</span><div>" +
          esc(error) +
          "</div></div>"
        : ""
    }

    <form class="auth-card${error ? " form-shake" : ""}" method="POST" action="/login" autocomplete="on">
      <label class="field">
        <span class="field-label">Nama pengguna</span>
        <div class="field-wrap">
          <input class="input" type="text" name="username" id="username" required
            autocomplete="username" placeholder="Nama pengguna" autofocus>
        </div>
      </label>

      <label class="field">
        <span class="field-label">Kata sandi</span>
        <div class="field-wrap">
          <input class="input has-toggle" type="password" name="password" id="password" required
            autocomplete="current-password" placeholder="Kata sandi">
          <button class="toggle-btn" type="button" id="toggle-pass"
            aria-label="Tampilkan password" aria-pressed="false">
            <span class="icon-morph" id="toggle-ico">${icon("eye", 18)}</span>
          </button>
        </div>
        <p id="caps-hint" class="auth-error" style="display:none;margin-top:.5rem;background:var(--warning-soft);color:var(--warning-ink)">
          ${icon("alert", 13)} Caps Lock aktif
        </p>
      </label>

      <button class="btn" type="submit" id="submit-btn">
        <span>Masuk</span>
        <span class="btn-arrow">${icon("arrow_right", 15)}</span>
      </button>
    </form>

    <p class="auth-hint">
      Halaman ini khusus tim internal Alat Lab Teknik Sipil.<br>
      Password diberikan oleh pengelola panel.
    </p>
  </div>
</div>

<script>
(function () {
  var pass = document.getElementById("password");
  var btn = document.getElementById("toggle-pass");
  var ico = document.getElementById("toggle-ico");
  var hint = document.getElementById("caps-hint");
  var form = document.querySelector("form.auth-card");
  var submit = document.getElementById("submit-btn");
  var eye = '${icon("eye", 18)}';
  var eyeOff = '${icon("eye_off", 18)}';

  btn.addEventListener("click", function () {
    var show = pass.type === "password";
    pass.type = show ? "text" : "password";
    ico.innerHTML = show ? eyeOff : eye;
    btn.setAttribute("aria-pressed", String(show));
    btn.setAttribute("aria-label", show ? "Sembunyikan password" : "Tampilkan password");
    pass.focus();
  });

  function caps(e) {
    if (e.getModifierState && e.getModifierState("CapsLock")) {
      hint.style.display = "flex";
    } else {
      hint.style.display = "none";
    }
  }
  pass.addEventListener("keydown", caps);
  pass.addEventListener("keyup", caps);
  pass.addEventListener("blur", function () { hint.style.display = "none"; });

  form.addEventListener("submit", function () {
    submit.disabled = true;
    submit.innerHTML = '<span>Memeriksa…</span>';
  });
})();
</script>
</body>
</html>
`;
}
