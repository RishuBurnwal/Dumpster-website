import dotenv from "dotenv";

dotenv.config({ path: new URL("../.env.local", import.meta.url) });
dotenv.config({ path: new URL("../.env", import.meta.url) });

const { sendQuoteEmails } = await import("../src/server/mail.ts");
const result = await sendQuoteEmails({
  reference: "YR-TESTMAIL",
  name: "Rishu test",
  email: "rk9199841667@gmail.com",
  phone: "",
  zip: "78701",
  project: "cleanout",
  debris: "household",
  size: "20",
  timing: "flexible",
  notes: "Mailbox test from the local quote mailer.",
});
console.log(JSON.stringify(result));
