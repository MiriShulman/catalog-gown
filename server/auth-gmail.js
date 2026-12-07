
const fs = require("fs");
const path = require("path");
const { google } = require("googleapis");
const readline = require("readline");

const CREDENTIALS_PATH = path.join(__dirname, "credentials.json");
const TOKEN_PATH = path.join(__dirname, "token.json");

const SCOPES = [
  "https://www.googleapis.com/auth/gmail.modify",
  "https://www.googleapis.com/auth/gmail.send",
];

async function main() {
  const credentials = JSON.parse(
    fs.readFileSync(CREDENTIALS_PATH, "utf8")
  );

  const config = credentials.installed || credentials.web;

  if (!config) {
    throw new Error("OAuth credentials configuration missing");
  }

  const { client_id, client_secret, redirect_uris } = config;
  const redirectUri = redirect_uris?.[0] || "http://localhost";

  const auth = new google.auth.OAuth2(
    client_id,
    client_secret,
    redirectUri
  );

  const url = auth.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: SCOPES,
  });

  console.log("\nפתחי את הקישור הבא בדפדפן:");
  console.log(url);

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  rl.question(
    "\nלאחר אישור ההרשאות, העתיקי את הערך של code מכתובת הדפדפן והדביקי כאן:\n",
    async (code) => {
      rl.close();

      try {
        const { tokens } = await auth.getToken(code.trim());

        if (!tokens.refresh_token) {
          throw new Error(
            "Google לא החזירה Refresh Token. יש לבדוק את ההרשאה."
          );
        }

        fs.writeFileSync(
          TOKEN_PATH,
          JSON.stringify(tokens, null, 2),
          { encoding: "utf8", mode: 0o600 }
        );

        console.log("\nההרשאה נשמרה בהצלחה ב-token.json");
        console.log("Scopes:", tokens.scope);
      } catch (error) {
        console.error("\nשגיאה ביצירת ההרשאה:", error.message);
      }
    }
  );
}

main().catch(console.error);
