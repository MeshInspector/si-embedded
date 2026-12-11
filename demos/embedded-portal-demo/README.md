# Embedding the SmileInspector Portal

The portal goes into a plain cross-origin `<iframe>`. There is no SDK and no `postMessage` API, so
everything you control is the iframe's `src`.

## Run the demo

```bash
python3 -m http.server 8000     # no special headers needed
```

Open <http://localhost:8000/> and sign in inside the frame. `?path=/cases/1234567890` deep-links it.
Which portal it embeds is the `PORTAL_ORIGIN` constant in the page script — one value, because each
environment gets its own deployment.

## The embed markup

```html

<div style="height: 800px">
    <iframe
            title="SmileInspector Portal"
            src="https://portal.smileinspector.io/cases"
            allow="clipboard-write; fullscreen"
            referrerpolicy="strict-origin-when-cross-origin"
            style="width: 100%; height: 100%; border: 0"></iframe>
</div>
```

- **`allow="clipboard-write"`** — the portal's "copy link" buttons need it; a cross-origin iframe
  has no clipboard access unless the host page delegates it. `fullscreen` is for the 3D viewer.
- **Give the iframe an explicit height** — it defaults to 150px and cannot grow with its content.
- **No `sandbox`** — the portal needs `allow-scripts` *and* `allow-same-origin`, which together
  isolate nothing and only break downloads and popups.
- **Serve the host page over HTTPS** (or `localhost`); the portal's cookies are `Secure`.

Point `src` at any portal route: `/cases`, `/cases/{caseCode}`, `/cases/new`, `/configurations`,
`/organization`, `/billing`, `/settings`. After load the user navigates inside the frame, so `src`
no longer reflects where they are — and setting a new `src` restarts the SPA.

## Authentication

The user signs in **inside the frame** with their own account; the portal stores Cognito tokens in
cookies scoped to `.smileinspector.io`. Consequences:

- **No SSO handoff** — your session does not carry over, but the cookie keeps them signed in.
- **Those cookies are third-party in your page.** Safari and Firefox block them, Chrome allows
  them by default; when blocked, the frame loops between the portal and the login page (the demo
  warns after three reloads). Fixes, best first: host your page same-site with the portal (a
  subdomain of `smileinspector.io`, or a reverse-proxy path on your domain); or sign in top-level
  once in a new tab — a workaround, since Safari/Firefox still partition the cookie.
- **"Continue with Google" cannot work in a frame** (Google refuses to render it). Email +
  password works; for Google, sign in top-level first.

For embedded use in Safari/Firefox from an unrelated domain, ask support: it needs
`SameSite=None; Secure; Partitioned` cookies plus the Storage Access API on the portal side. The
portal sends no `frame-ancestors` today, so ask support too if you need an embed allowlist.

## Troubleshooting

| Symptom                                     | Cause / fix                                                             |
|---------------------------------------------|-------------------------------------------------------------------------|
| Frame reloads in a loop, login page flashes | Cookies blocked as third-party — see [Authentication](#authentication). |
| Frame is 150px tall                         | No explicit height on the iframe or its parent.                         |
| "Copy link" does nothing                    | `allow="clipboard-write"` missing.                                      |
| Blank frame, refused connection             | Host page served over `http://` on a non-localhost host.                |
| "Continue with Google" blank or refused     | Google blocks iframes; sign in top-level, then reload.                  |
| Downloads do nothing                        | You added `sandbox` without `allow-downloads`. Drop `sandbox`.          |
