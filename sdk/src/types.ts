export interface CognitoConfig {
  /** Cognito domain */
  domain: string
  /** Client ID */
  clientId: string
  /** Redirect URI after OAuth flow */
  redirectUri: string
  /** URL to redirect after logout (configured in IDP Config as Sign-out URL) */
  signOutUrl: string
  /** OAuth scopes */
  scope?: string
  /** External IdP name (optional) */
  identityProvider?: string
  provider?: "COGNITO" | "KEYCLOAK"
  authorizeEndpoint?: string
  tokenEndpoint?: string
  logoutEndpoint?: string
}

export interface TokenData {
  accessToken: string
  refreshToken: string
  idToken?: string
  expiresAt: number
  clientId?: string
}

export type AuthMode =
  /** Show a button that opens a login popup window (default) */
  | "POPUP_WINDOW"
  /** Automatically redirect the current page to the OAuth authorization endpoint */
  | "AUTO"
  /** Use pre-issued system/service account tokens (no interactive login) */
  | "SYSTEM_USER"

export interface SIViewerConfig {
  /** Account Key for authentication with API */
  accountKey: string
  /** Case code to be passed to viewer */
  caseCode: string
  /** Revision UID to be passed to viewer (optional) */
  revisionUid?: string
  /** Allowed revision UIDs to be passed to viewer (optional) */
  allowedRevisionUids?: string[]
  /** API endpoint (optional, defaults to https://browser-api.dev.example.com) */
  apiEndpoint?: string
  /** Container element or selector where iframe will be mounted */
  container: HTMLElement | string
  /** LocalStorage key for token storage */
  tokenStorageKey: string
  /** Iframe width */
  width?: string | number
  /** Iframe height */
  height?: string | number
  /** Additional iframe attributes */
  iframeAttributes?: Record<string, string>
  /**
   * Authentication mode:
   * - "POPUP_WINDOW" (default) — shows a button that opens a login popup
   * - "AUTO" — automatically redirects the page to the OAuth endpoint
   * - "SYSTEM_USER" — uses pre-issued system/service account tokens (no interactive login)
   */
  authMode?: AuthMode
  /** Label for the open/sign-in button */
  openButtonLabel?: string
  /** CSS class(es) to apply to the open/sign-in button */
  openButtonClass?: string
  /** id attribute for the open/sign-in button */
  openButtonId?: string
}

export interface APIConfig {
  viewerUrl: string
  clientId?: string
  accessToken?: string
  refreshToken?: string
  idToken?: string
  expiresIn?: number
  cognito?: CognitoConfig
}

export interface EmbeddedViewerEvent {
  type: string
  payload?: Record<string, any>
}

export type EventHandler<T = unknown> = (payload: T) => void
