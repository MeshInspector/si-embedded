# Embedding SmileInspector — client demos

Two dependency-free demo pages a client can copy. Each folder holds its own README and `index.html`.

| Demo                                                            | Embeds                                            | Auth                                     | Host page needs COOP/COEP                           |
|-----------------------------------------------------------------|---------------------------------------------------|------------------------------------------|-----------------------------------------------------|
| [`embedded-portal-demo`](embedded-portal-demo/)                 | the portal — cases, configurations, organization  | user signs in inside the frame (cookies) | **no** — COEP would strip those cookies             |
| [`embedded-patient-viewer-demo`](embedded-patient-viewer-demo/) | the patient viewer — 3D plan for one shared setup | link token in the URL, no login          | **yes** — the WASM viewer needs `SharedArrayBuffer` |

Hosted copies, one deployment per environment:

| Demo           | dev                                           | qa                                           | prod                                      |
|----------------|-----------------------------------------------|----------------------------------------------|-------------------------------------------|
| portal         | `embedded-portal-demo.dev.example.com`  | `embedded-portal-demo.qa.example.com`  | `embedded-portal-demo.smileinspector.io`  |
| patient viewer | `embedded-patient-demo.dev.example.com` | `embedded-patient-demo.qa.example.com` | `embedded-patient-demo.smileinspector.io` |

Both are plain cross-origin iframes with no `postMessage` API, so the host page gets no events, no
route control after load, no auto-height, no SSO and no branding inside the frame. Each of those is
a change on the SmileInspector side, not something the host page can work around.

The doctor viewer ships a real SDK with events and a token handshake: [`../sdk/`](../sdk/).
