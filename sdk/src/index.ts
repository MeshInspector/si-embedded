/**
 * SI Viewer Embed Widget
 */

import { generateCodeChallenge, generateRandomString } from "./auth"
import { SI_IFRAME_EVENT_PREFIX, SI_JS_LIB_EVENT_PREFIX } from "./constants"
import type {
  APIConfig,
  AuthMode,
  CognitoConfig,
  EmbeddedViewerEvent,
  EventHandler,
  SIViewerConfig,
  TokenData,
} from "./types"

// Re-export types for public API
export type { AuthMode, CognitoConfig, TokenData, SIViewerConfig, APIConfig, EmbeddedViewerEvent, EventHandler }

export class SIViewerWidget {
  private iframe: HTMLIFrameElement | null = null
  private config: SIViewerConfig
  private eventHandlers: Map<string, EventHandler[]> = new Map()
  private isReady = false
  private tokens: TokenData | null = null
  private cognitoConfig: CognitoConfig | null = null
  private viewerUrl: string | null = null

  constructor(config: SIViewerConfig) {
    this.config = {
      accountKey: config.accountKey,
      caseCode: config.caseCode,
      revisionUid: config.revisionUid,
      allowedRevisionUids: config.allowedRevisionUids,
      apiEndpoint: config.apiEndpoint,
      container: config.container || document.body,
      tokenStorageKey: config.tokenStorageKey || "si_viewer_tokens",
      width: config.width || "100%",
      height: config.height || "600px",
      iframeAttributes: config.iframeAttributes || {},
      authMode: config.authMode ?? "POPUP_WINDOW",
      openButtonLabel: config.openButtonLabel ?? "Open",
      openButtonClass: config.openButtonClass,
      openButtonId: config.openButtonId,
    }

    this.init().catch((error) => {
      console.error("Error initializing SI Viewer:", error)
    })
  }

  private async init(): Promise<void> {
    try {
      // Fetch client-specific configuration from API
      const apiConfig = await this.fetchConfig()

      const viewerUrl = new URL(apiConfig.viewerUrl)
      viewerUrl.searchParams.set("caseCode", this.config.caseCode)
      if (this.config.revisionUid) {
        viewerUrl.searchParams.set("revisionUid", this.config.revisionUid)
      }
      if (this.config.allowedRevisionUids) {
        viewerUrl.searchParams.set("allowedRevisionUids", this.config.allowedRevisionUids.join(","))
      }
      this.viewerUrl = viewerUrl.toString()

      if (apiConfig.accessToken) {
        this.tokens = {
          accessToken: apiConfig.accessToken,
          refreshToken: apiConfig.refreshToken ?? "",
          idToken: apiConfig.idToken,
          clientId: apiConfig.clientId,
          expiresAt: apiConfig.expiresIn ? Date.now() + apiConfig.expiresIn * 1000 : 0,
        }
        if (apiConfig.clientId) {
          this.cognitoConfig = { clientId: apiConfig.clientId } as CognitoConfig
        }
        this.saveTokensToStorage()
      } else {
        this.cognitoConfig = apiConfig.cognito ?? null

        // Check if we're handling OAuth callback in a popup window
        const urlParams = new URLSearchParams(window.location.search)
        const code = urlParams.get("code")
        const state = urlParams.get("state")
        const error = urlParams.get("error")

        const isInsidePopup = localStorage.getItem("si_viewer_popup_active") === "true"

        if (error) {
          const errorMessage = `OAuth error: ${error} - ${urlParams.get("error_description")}`
          if (isInsidePopup) {
            // Pass the error message via localStorage to the opener window and close the popup
            localStorage.setItem("si_viewer_auth_error", errorMessage)
            window.close()
            return
          }
          throw new Error(errorMessage)
        }
        if (code) {
          if (isInsidePopup) {
            // Authorized successfully and returned back to popup — send the code to the original window via localStorage
            await this.handlePopupCallback(code, state)
            return
          } else {
            // Legacy: direct callback on the same page (e.g. if redirectUri points here)
            await this.exchangeCodeForTokens(code, state)
            const url = new URL(window.location.href)
            url.searchParams.delete("code")
            url.searchParams.delete("state")
            window.history.replaceState({}, document.title, url.toString())
          }
        }

        this.loadTokensFromStorage()
        this.discardTokensOfAnotherClient()

        if (!this.tokens /** || this.isTokenExpired() **/) {
          if (this.config.authMode === "AUTO") {
            await this.redirectToAuth()
          } else if (this.config.authMode === "POPUP_WINDOW") {
            this.showSignInButton()
          }
          return
        }
      }

      // We have valid tokens, initialize viewer
      this.setupMessageListener()
      this.createIframe()
    } catch (error) {
      this.showError(error instanceof Error ? error.message : String(error))
    }
  }

  private async fetchConfig(): Promise<APIConfig> {
    const apiEndpoint =
      this.config.apiEndpoint ?? import.meta.env.SI_VIEWER_API_URL ?? "https://browser-api.dev.example.com"
    const params = new URLSearchParams({
      accountKey: this.config.accountKey,
    })

    const url = `${apiEndpoint}/v1/embed/idpconfig?${params.toString()}`
    const response = await fetch(url)

    if (!response.ok) {
      throw new Error(`Failed to fetch config: ${response.status} ${response.statusText}`)
    }

    return await response.json()
  }

  private showSignInButton(): void {
    const container =
      typeof this.config.container === "string" ? document.querySelector(this.config.container) : this.config.container

    if (!container) {
      console.error("Cannot show sign-in button: container element not found")
      return
    }

    const wrapper = document.createElement("div")
    Object.assign(wrapper.style, {
      width: typeof this.config.width === "number" ? `${this.config.width}px` : this.config.width,
      height: typeof this.config.height === "number" ? `${this.config.height}px` : this.config.height,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "#f8f9fa",
      border: "1px solid #dee2e6",
      borderRadius: "4px",
      padding: "20px",
      boxSizing: "border-box",
      textAlign: "center",
      fontFamily: "system-ui, -apple-system, sans-serif",
    })

    const button = document.createElement("button")
    button.textContent = this.config.openButtonLabel ?? "Open"
    if (this.config.openButtonId) {
      button.id = this.config.openButtonId
    }
    if (this.config.openButtonClass) {
      button.className = this.config.openButtonClass
    } else {
      Object.assign(button.style, {
        padding: "12px 32px",
        fontSize: "16px",
        fontWeight: "600",
        color: "#fff",
        backgroundColor: "#1c9c01",
        border: "none",
        borderRadius: "6px",
        cursor: "pointer",
        fontFamily: "inherit",
      })
    }
    button.addEventListener("click", () => {
      this.openAuthPopup()
    })

    wrapper.appendChild(button)
    container.replaceChildren(wrapper)
  }

  private async buildAuthUrl(): Promise<string> {
    const { domain, clientId, redirectUri, scope = "openid profile email", identityProvider } = this.cognitoConfig!

    const codeVerifier = generateRandomString(128)
    const codeChallenge = await generateCodeChallenge(codeVerifier)
    const state = generateRandomString(32)

    localStorage.setItem("si_viewer_code_verifier", codeVerifier)
    localStorage.setItem("si_viewer_state", state)

    const params = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectUri,
      scope,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
    })

    if (identityProvider && !this.isKeycloak()) {
      params.append("identity_provider", identityProvider)
    }

    return `${this.cognitoConfig!.authorizeEndpoint ?? `${domain}/oauth2/authorize`}?${params.toString()}`
  }

  private async redirectToAuth(): Promise<void> {
    if (!this.cognitoConfig) {
      this.emit(`${SI_JS_LIB_EVENT_PREFIX}error`, new Error("Cognito configuration not loaded"))
      return
    }

    window.location.href = await this.buildAuthUrl()
  }

  private async openAuthPopup(): Promise<void> {
    if (!this.cognitoConfig) {
      this.emit(`${SI_JS_LIB_EVENT_PREFIX}error`, new Error("Cognito configuration not loaded"))
      return
    }

    const authUrl = await this.buildAuthUrl()
    localStorage.setItem("si_viewer_popup_active", "true")
    const popup = window.open(authUrl, "si_viewer_login")

    if (!popup) {
      localStorage.removeItem("si_viewer_popup_active")
      this.emit(
        `${SI_JS_LIB_EVENT_PREFIX}error`,
        new Error("Popup blocked by browser. Please allow popups for this site."),
      )
      return
    }

    // Listen for auth result via localStorage storage event
    const onStorage = (event: StorageEvent) => {
      if (event.key === "si_viewer_auth_complete") {
        window.removeEventListener("storage", onStorage)
        localStorage.removeItem("si_viewer_auth_complete")
        this.loadTokensFromStorage()
        if (this.tokens) {
          this.emit(`${SI_JS_LIB_EVENT_PREFIX}authentication`, this.tokens)
          this.setupMessageListener()
          this.createIframe()
        }
      } else if (event.key === "si_viewer_auth_error") {
        window.removeEventListener("storage", onStorage)
        const errorMessage = event.newValue || "Authentication failed"
        localStorage.removeItem("si_viewer_auth_error")
        this.showError(errorMessage)
      }
    }
    window.addEventListener("storage", onStorage)
  }

  private async handlePopupCallback(code: string, state: string | null): Promise<void> {
    try {
      localStorage.removeItem("si_viewer_popup_active")
      await this.exchangeCodeForTokens(code, state)
      // Signal opener via localStorage event — tokens are already saved by exchangeCodeForTokens
      localStorage.setItem("si_viewer_auth_complete", Date.now().toString())
    } catch (error) {
      localStorage.setItem("si_viewer_auth_error", error instanceof Error ? error.message : String(error))
    } finally {
      window.close()
    }
  }

  private async exchangeCodeForTokens(code: string, state: string | null): Promise<void> {
    if (!this.cognitoConfig) {
      throw new Error("Cognito configuration not loaded")
    }

    const savedState = localStorage.getItem("si_viewer_state")
    const codeVerifier = localStorage.getItem("si_viewer_code_verifier")

    if (!savedState || !codeVerifier) {
      throw new Error("Missing state or code_verifier in localStorage")
    }

    if (state !== savedState) {
      localStorage.removeItem("si_viewer_state")
      localStorage.removeItem("si_viewer_code_verifier")
      throw new Error("State mismatch - possible CSRF attack")
    }

    const { domain, clientId, redirectUri } = this.cognitoConfig

    const params = new URLSearchParams({
      grant_type: "authorization_code",
      client_id: clientId,
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
    })

    try {
      const response = await fetch(this.cognitoConfig.tokenEndpoint ?? `${domain}/oauth2/token`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: params.toString(),
      })

      if (!response.ok) {
        const errorData = await response.text()
        throw new Error(`Token exchange failed: ${errorData}`)
      }

      const data = await response.json()

      this.tokens = {
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        idToken: data.id_token,
        expiresAt: Date.now() + data.expires_in * 1000,
        clientId,
      }

      this.saveTokensToStorage()
      this.emit(`${SI_JS_LIB_EVENT_PREFIX}authentication`, this.tokens)

      // Clean up localStorage PKCE keys
      localStorage.removeItem("si_viewer_state")
      localStorage.removeItem("si_viewer_code_verifier")
    } catch (error) {
      this.emit(`${SI_JS_LIB_EVENT_PREFIX}error`, error)
      throw error
    }
  }

  // @ts-ignore
  private isTokenExpired(): boolean {
    if (!this.tokens?.expiresAt) return true
    // TODO: Parse refresh token to get actual expiration time and compare with current time
    return Date.now() >= this.tokens.expiresAt - 5 * 60 * 1000
  }

  private loadTokensFromStorage(): void {
    try {
      const stored = localStorage.getItem(this.config.tokenStorageKey)
      if (stored) {
        this.tokens = JSON.parse(stored)
      }
    } catch (error) {
      console.error("Failed to load tokens from storage:", error)
    }
  }

  private discardTokensOfAnotherClient(): void {
    const storedClientId = this.tokens?.clientId
    if (storedClientId && this.cognitoConfig?.clientId && storedClientId !== this.cognitoConfig.clientId) {
      this.clearTokens()
    }
  }

  private isKeycloak(): boolean {
    return this.cognitoConfig?.provider === "KEYCLOAK"
  }

  private saveTokensToStorage(): void {
    try {
      if (this.tokens) {
        localStorage.setItem(this.config.tokenStorageKey, JSON.stringify(this.tokens))
      }
    } catch (error) {
      console.error("Failed to save tokens to storage:", error)
    }
  }

  public clearTokens(): void {
    this.tokens = null
    try {
      localStorage.removeItem(this.config.tokenStorageKey)
    } catch (error) {
      console.error("Failed to clear tokens from storage:", error)
    }
  }

  private createIframe(): void {
    if (!this.viewerUrl) {
      throw new Error("Viewer URL not loaded")
    }

    this.iframe = document.createElement("iframe")
    this.iframe.src = this.viewerUrl
    const width = this.config.width ?? 800
    const height = this.config.height ?? 600
    this.iframe.style.width = typeof width === "number" ? `${width}px` : width
    this.iframe.style.height = typeof height === "number" ? `${height}px` : height
    this.iframe.style.border = "none"
    this.iframe.setAttribute("allow", "cross-origin-isolated")

    // Apply additional attributes
    for (const [key, value] of Object.entries(this.config.iframeAttributes ?? {})) {
      this.iframe.setAttribute(key, value)
    }

    // Get container element
    const container =
      typeof this.config.container === "string" ? document.querySelector(this.config.container) : this.config.container

    if (!container) {
      throw new Error("Container element not found")
    }

    container.replaceChildren(this.iframe)
  }

  private showError(errorMessage: string): void {
    const container =
      typeof this.config.container === "string" ? document.querySelector(this.config.container) : this.config.container

    if (!container) {
      console.error("Cannot show error: container element not found")
      return
    }

    const errorDiv = document.createElement("div")
    Object.assign(errorDiv.style, {
      width: typeof this.config.width === "number" ? `${this.config.width}px` : this.config.width,
      height: typeof this.config.height === "number" ? `${this.config.height}px` : this.config.height,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "#f8f9fa",
      border: "1px solid #dee2e6",
      borderRadius: "4px",
      padding: "20px",
      boxSizing: "border-box",
      textAlign: "center",
      fontFamily: "system-ui, -apple-system, sans-serif",
    })

    const title = document.createElement("div")
    Object.assign(title.style, {
      fontSize: "18px",
      fontWeight: "600",
      marginBottom: "10px",
      color: "#dc3545",
    })
    title.textContent = "Failed to load viewer widget"

    const message = document.createElement("div")
    Object.assign(message.style, {
      fontSize: "14px",
      color: "#6c757d",
    })
    message.textContent = errorMessage

    errorDiv.append(title, message)
    container.replaceChildren(errorDiv)
  }

  private handleIframeInitialized(): void {
    this.sendTokenToIframe()
  }

  private sendTokenToIframe(): void {
    if (!this.tokens) return

    this.postMessageToIframe({
      type: `${SI_IFRAME_EVENT_PREFIX}authentication`,
      payload: {
        accessToken: this.tokens.accessToken,
        refreshToken: this.tokens.refreshToken,
        idToken: this.tokens.idToken,
        clientId: this.cognitoConfig?.clientId,
      },
    })
  }

  /**
   * Setup message listener for iframe communication
   */
  private handleMessageEvent = (event: MessageEvent<EmbeddedViewerEvent>): void => {
    if (!this.iframe || event.source !== this.iframe.contentWindow) {
      return
    }

    this.handleMessage(event.data)
  }

  private setupMessageListener(): void {
    window.addEventListener("message", this.handleMessageEvent)
  }

  /**
   * Handle incoming messages from iframe and pass them to external subscribers
   */
  private handleMessage(message: EmbeddedViewerEvent): void {
    const { type, payload } = message
    if (type === `${SI_IFRAME_EVENT_PREFIX}initialized`) {
      this.isReady = true
      this.handleIframeInitialized()
      this.emit(`${SI_JS_LIB_EVENT_PREFIX}initialized`)
      return
    }

    if (type === `${SI_IFRAME_EVENT_PREFIX}error`) {
      this.emit(`${SI_JS_LIB_EVENT_PREFIX}error`, new Error(String(payload)))
      return
    }

    if (type.startsWith(SI_IFRAME_EVENT_PREFIX)) {
      // Convert embedded-viewer:someEvent → si-viewer:some-event
      const eventName = type.replace(SI_IFRAME_EVENT_PREFIX, SI_JS_LIB_EVENT_PREFIX)
      this.emit(eventName, payload)
    }
  }

  private postMessageToIframe(message: EmbeddedViewerEvent): void {
    if (!this.iframe?.contentWindow) {
      console.warn("Iframe not ready, message not sent:", message)
      return
    }
    console.log("Sending message to iframe:", message)
    // TODO: Use specific origin instead of '*' for security (should be taken from config)
    this.iframe.contentWindow.postMessage(message, "*")
  }

  /**
   * Subscribe to SDK events
   * @param eventType - Event type (e.g., "si-viewer:initialized" or "si-viewer:approve-clicked")
   * @param handler - Event handler function
   * @returns Unsubscribe function
   */
  public on<T = unknown>(eventType: string, handler: EventHandler<T>): () => void {
    // Normalize event type - add "si-viewer:" prefix if not present
    const normalizedType = eventType.startsWith(SI_JS_LIB_EVENT_PREFIX)
      ? eventType
      : `${SI_JS_LIB_EVENT_PREFIX}${eventType}`

    if (!this.eventHandlers.has(normalizedType)) {
      this.eventHandlers.set(normalizedType, [])
    }

    const handlers = this.eventHandlers.get(normalizedType)
    if (handlers) {
      handlers.push(handler as EventHandler)
    }

    // Return unsubscribe function
    return () => {
      const handlers = this.eventHandlers.get(normalizedType)
      if (handlers) {
        const index = handlers.indexOf(handler as EventHandler)
        if (index > -1) {
          handlers.splice(index, 1)
        }
      }
    }
  }

  /**
   * Trigger event handlers for a specific event type
   */
  private triggerEventHandlers(eventType: string, payload: unknown): void {
    const handlers = this.eventHandlers.get(eventType)
    if (handlers && handlers.length > 0) {
      for (const handler of handlers) {
        try {
          handler(payload)
        } catch (error) {
          console.error(`Error in event handler for ${eventType}:`, error)
        }
      }
    }
  }

  /**
   * Emit event to registered handlers
   */
  private emit(eventType: string, payload?: unknown): void {
    // Add "SI_JS_LIB_EVENT_PREFIX" prefix if not present
    const normalizedType = eventType.startsWith(SI_JS_LIB_EVENT_PREFIX)
      ? eventType
      : `${SI_JS_LIB_EVENT_PREFIX}${eventType}`
    this.triggerEventHandlers(normalizedType, payload)
  }

  // Send message to iframe from outer window (future feature)
  public sendMessage(type: string, payload?: Record<string, any>): void {
    // Add "SI_JS_LIB_EVENT_PREFIX" prefix if not present
    const normalizedType = type.startsWith(SI_IFRAME_EVENT_PREFIX) ? type : `${SI_IFRAME_EVENT_PREFIX}${type}`

    this.postMessageToIframe({
      type: normalizedType,
      payload,
    })
  }

  /**
   * Logout - clear tokens and optionally redirect to OAuth logout (future feature)
   */
  public logout(redirectToLogout = false): void {
    this.clearTokens()

    this.postMessageToIframe({
      type: `${SI_IFRAME_EVENT_PREFIX}logout`,
    })

    // SYSTEM_USER accounts get only a clientId, with nothing to log out from
    if (redirectToLogout && (this.cognitoConfig?.domain || this.cognitoConfig?.logoutEndpoint)) {
      const logoutUrl = this.buildLogoutUrl()
      console.log(`Redirecting to logout URL: ${logoutUrl}`)
      window.location.href = logoutUrl
    }
  }

  private buildLogoutUrl(): string {
    const { domain, clientId, signOutUrl, logoutEndpoint } = this.cognitoConfig!
    if (this.isKeycloak()) {
      const params = new URLSearchParams({ client_id: clientId, post_logout_redirect_uri: signOutUrl })
      return `${logoutEndpoint ?? `${domain}/protocol/openid-connect/logout`}?${params.toString()}`
    }
    return `${logoutEndpoint ?? `${domain}/logout`}?client_id=${clientId}&logout_uri=${encodeURIComponent(signOutUrl)}`
  }

  public destroy(): void {
    // Remove message event listener
    window.removeEventListener("message", this.handleMessageEvent)

    if (this.iframe) {
      this.iframe.remove()
      this.iframe = null
    }

    this.eventHandlers.clear()
    this.isReady = false
  }

  public ready(): boolean {
    return this.isReady
  }
}

export default SIViewerWidget
