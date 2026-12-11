# Embedding the SmileInspector Patient Viewer

The viewer goes into a plain cross-origin `<iframe>`. There is no SDK, no `postMessage` API and no
theming parameters — everything you control is the iframe's `src`, which carries the case code and
a link token.

## Run the demo

```bash
python3 server.py            # http://localhost:8000/
```

Use `server.py`, not `python3 -m http.server`: the viewer only starts on a cross-origin-isolated
page (step 1). Enter a case code and a link token, press *Open* — that also writes them into the
page's own URL, so the address bar becomes a shareable demo link.

Which viewer it embeds is the `VIEWER_ORIGIN` constant in the page script — one value, because each
environment gets its own deployment. The prod deployment also offers `patient-next.smileinspector.io`
(the next viewer runs on the prod backend, so the same link tokens work); pick it in the *Viewer*
select or with `&viewer=next`.

## Step 1 — headers on your host page

The viewer is multi-threaded WASM: it needs `SharedArrayBuffer`, which browsers grant only to a
cross-origin-isolated page. Send these as real HTTP headers (`<meta http-equiv>` is ignored):

```
Cross-Origin-Embedder-Policy: credentialless
Cross-Origin-Opener-Policy:   same-origin
```

Check `window.crossOriginIsolated === true` — the demo prints it and shows a red banner when it is
false. Without them the viewer dies with `SharedArrayBuffer transfer requires
self.crossOriginIsolated`. HTTPS is required on any host other than `localhost`.

`credentialless` also means cross-origin iframes on this page get no cookies — fine here, since the
viewer authenticates by token, and the reason the portal demo is a separate project.

## Step 2 — case code and link token

The token (`ref`) is issued per setup and the viewer needs both values:

- Generate a patient viewer link for the setup in the SmileInspector application.
- Your backend can list a case's tokens: `GET <api>/v1/viewer/cases/{caseCode}/links` →
  `{ "items": [{ "ref", "createdAt", "expireAt" }] }` (needs `CASES_READ`; call it server-side).

| Query parameter | Required | Notes                                  |
|-----------------|----------|----------------------------------------|
| `caseCode`      | yes      | The case the setup belongs to.         |
| `ref`           | yes      | The link token.                        |
| `revisionUid`   | no       | Pin one setup; omit for the main one.  |

## Step 3 — the embed markup

```html

<div style="height: 800px">
    <iframe
            title="SmileInspector Patient Viewer"
            src="https://patient.smileinspector.io/?caseCode=1234567890&ref=PATIENT_LINK_TOKEN"
            allow="cross-origin-isolated; fullscreen"
            referrerpolicy="strict-origin-when-cross-origin"
            style="width: 100%; height: 100%; border: 0"></iframe>
</div>
```

- **`allow="cross-origin-isolated"`** — without it the frame is not isolated even when your page
  is, and the WASM runtime never starts. `fullscreen` is for the viewer's full-screen button.
- **Give the iframe an explicit height** — it defaults to 150px, unusable for a 3D viewer.
- **No `sandbox`** — the viewer needs `allow-scripts` and `allow-same-origin`, which together
  isolate nothing and risk breaking the WASM workers.
- **`referrerpolicy`** keeps your host-page URL, which may identify a patient, out of the request.

## The token is a credential

Anyone holding a `ref` can open that setup — the viewer has no login. So fetch it server-side for
the already-signed-in patient rather than hardcoding it, keep it out of URLs that get logged or
indexed, and prefer tokens with an `expireAt` for anything emailed. This demo deliberately mirrors
it into its own query string so the page can be shared — handy for a demo, not a pattern for a
patient-facing page.

## Troubleshooting

| Symptom                                                        | Cause / fix                                                                       |
|----------------------------------------------------------------|-----------------------------------------------------------------------------------|
| `SharedArrayBuffer transfer requires self.crossOriginIsolated` | COEP/COOP missing on the host page, or it is served over `http://` off localhost. |
| Page is isolated but the frame still fails                     | `allow="cross-origin-isolated"` missing on the iframe.                            |
| Frame is 150px tall                                            | No explicit height on the iframe or its parent.                                   |
| Console says `caseCode argument is absent or empty`            | You passed only `ref`; both are required.                                         |
| Viewer starts but stays empty                                  | `ref` is wrong, revoked, expired, or from another case.                           |
| Works locally, fails in production                             | Your production server or CDN is not sending the step 1 headers.                  |
