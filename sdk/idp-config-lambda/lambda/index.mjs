import { DynamoDBClient, GetItemCommand } from "@aws-sdk/client-dynamodb";
import { marshall, unmarshall } from "@aws-sdk/util-dynamodb";

const DDB = new DynamoDBClient({ region: process.env.AWS_REGION });

const CORS_HEADERS = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function createResponse(statusCode, body) {
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(body),
  };
}

function createErrorResponse(statusCode, error, message = null) {
  const body = { error };
  if (message) {
    body.message = message;
  }
  return createResponse(statusCode, body);
}

function createSuccessResponse(data) {
  return createResponse(200, data);
}

async function getDDBValue(tableName, key) {
  if (!tableName) {
    console.warn(`Table name not provided for key:`, key);
    return null;
  }

  try {
    const command = new GetItemCommand({
      TableName: tableName,
      Key: marshall(key),
    });

    const response = await DDB.send(command);
    return response.Item ? unmarshall(response.Item) : null;
  } catch (error) {
    console.error(`Error fetching value from DynamoDB table ${tableName}:`, error);
    throw error
  }
}

function tokenIssuer(token) {
  try {
    const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    return (claims.iss || "").replace(/\/+$/, "");
  } catch {
    return "";
  }
}

async function loginSystemUser(username, password, cognitoClientId) {
  const response = await fetch(`${process.env.AUTH_API_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ login: username, password, clientId: cognitoClientId }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`auth-api login failed (${response.status}): ${text}`);
  }

  const tokens = await response.json();
  if (!tokens.accessToken || !tokens.refreshToken || !tokens.idToken) {
    throw new Error("auth-api login failed: response is missing tokens");
  }

  const keycloakIssuer = (process.env.KEYCLOAK_ISSUER || "").replace(/\/+$/, "");
  const issuedByKeycloak = keycloakIssuer && tokenIssuer(tokens.accessToken) === keycloakIssuer;
  return {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    idToken: tokens.idToken,
    expiresIn: tokens.expiresIn,
    clientId: issuedByKeycloak ? process.env.KEYCLOAK_CLIENT_ID : cognitoClientId,
  };
}

export const handler = async (event) => {
  try {
    console.log("IDP Config request:", JSON.stringify(event, null, 2));

    const queryParams = event.queryStringParameters || {};
    const { accountKey } = queryParams;

    if (!accountKey) {
      return createErrorResponse(400, "Missing required parameter: accountKey");
    }

    const ACCOUNT_KEYS_TABLE_NAME = process.env.ACCOUNT_KEYS_TABLE_NAME;
    const IDP_CONFIG_TABLE_NAME = process.env.IDP_CONFIGS_TABLE_NAME;

    const accountKeyToAccountUidMapping = await getDDBValue(ACCOUNT_KEYS_TABLE_NAME, { accountKey });

    const accountUid = accountKeyToAccountUidMapping?.accountUid;
    if (!accountUid) {
      return createErrorResponse(403, "Invalid client accountKey");
    }
    console.log(`Resolved accountUid: ${accountUid} from accountKey`);

    const accountConfig = await getDDBValue(IDP_CONFIG_TABLE_NAME, { accountUid });
    if (!accountConfig) {
      return createErrorResponse(403, "Using external identity provider is prohibited");
    }

    const COGNITO_DOMAIN = process.env.COGNITO_DOMAIN;

    const VIEWER_URL = accountConfig?.viewerUrl || process.env.VIEWER_URL; // Use specific domain for specific accounts
    const COGNITO_CLIENT_ID = accountConfig?.clientId;
    const SIGN_OUT_URL = accountConfig?.signOutUrl;
    const COGNITO_REDIRECT_URI = accountConfig?.redirectUri;
    const COGNITO_SCOPE = accountConfig?.scope;
    const IDP_NAME = accountConfig?.identityProvider;

    if (IDP_NAME === "SYSTEM_USER") {
      const { username, password } = accountConfig;
      if (username && password) {
        const tokens = await loginSystemUser(username, password, COGNITO_CLIENT_ID);
        const config = {
          viewerUrl: VIEWER_URL,
          clientId: tokens.clientId,
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          idToken: tokens.idToken,
        };
        console.log(`SYSTEM_USER tokens issued for accountUid: ${accountUid}`);
        return createSuccessResponse(config);
      }
    }

    if ((accountConfig?.provider || "").toUpperCase() === "KEYCLOAK") {
      const issuer = (process.env.KEYCLOAK_ISSUER || "").replace(/\/+$/, "");
      if (!issuer || !accountConfig.keycloakClientId) {
        console.error(`Account ${accountUid} is switched to Keycloak but KEYCLOAK_ISSUER or keycloakClientId is missing`);
        return createErrorResponse(500, "External identity provider is misconfigured");
      }
      const config = {
        viewerUrl: VIEWER_URL,
        cognito: {
          provider: "KEYCLOAK",
          domain: issuer,
          clientId: accountConfig.keycloakClientId,
          redirectUri: COGNITO_REDIRECT_URI,
          signOutUrl: SIGN_OUT_URL,
          scope: COGNITO_SCOPE,
          authorizeEndpoint: `${issuer}/protocol/openid-connect/auth`,
          tokenEndpoint: `${issuer}/protocol/openid-connect/token`,
          logoutEndpoint: `${issuer}/protocol/openid-connect/logout`,
        },
      };
      console.log(`Keycloak config returned for accountUid: ${accountUid}`, { config });
      return createSuccessResponse(config);
    }

    const config = {
      viewerUrl: VIEWER_URL,
      cognito: {
        domain: COGNITO_DOMAIN,
        clientId: COGNITO_CLIENT_ID,
        redirectUri: COGNITO_REDIRECT_URI,
        signOutUrl: SIGN_OUT_URL,
        scope: COGNITO_SCOPE,
        identityProvider: IDP_NAME,
      },
    };

    console.log(`Config returned for accountUid: ${accountUid}`, {
      fromDynamoDB: accountConfig,
      config: config,
    });

    return createSuccessResponse(config);
  } catch (err) {
    console.error("Error in IDP Config Lambda:", err);
    return createErrorResponse(500, "Internal server error", err.message);
  }
};
