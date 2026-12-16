// Environments of the test pages; a deployment uploads its own copy of this file
window.SI_TEST_ENVIRONMENTS = {
  prod: {
    api: "https://browser-api.meshlib.io",
    login: "https://api.meshlib.io/v1/auth/login",
    portal: "https://portal.smileinspector.io",
    viewers: {
      main: "https://embedded-viewer.smileinspector.io",
      next: "https://embedded-viewer-next.smileinspector.io",
    },
    clientId: "YOUR_PROD_CLIENT_ID",
  },
  qa: {
    api: "https://browser-api.qa.example.com",
    login: "https://api.qa.example.com/v1/auth/login",
    portal: "https://portal.qa.example.com",
    viewers: { main: "https://embedded-viewer.qa.example.com" },
    clientId: "YOUR_QA_CLIENT_ID",
  },
  dev: {
    api: "https://browser-api.dev.example.com",
    login: "https://api.dev.example.com/v1/auth/login",
    portal: "https://portal.dev.example.com",
    viewers: { main: "https://embedded-viewer.dev.example.com" },
    clientId: "YOUR_DEV_CLIENT_ID",
  },
}
