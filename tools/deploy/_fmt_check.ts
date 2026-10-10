// Exercise formatLocation against the exact cases the owner listed, using tsx so the REAL source runs.
// Run: npx.exe tsx tools/deploy/_fmt_check.ts
import { formatLocation, formatStateLocation } from "../../src/lib/directory";

type Row = {
  case: string;
  listing: { zip: string; city: string; stateCode: string; stateName: string; country: string };
  kind: "zip" | "city" | "state" | "other";
  want: string;
  useState?: boolean;
};

const rows: Row[] = [
  {
    case: "ZIP query  -> zip, city, abbr, country",
    listing: { zip: "40202", city: "Louisville", stateCode: "KY", stateName: "Kentucky", country: "United States" },
    kind: "zip",
    want: "40202, Louisville, KY, United States",
  },
  {
    case: "city query -> city, abbr, country",
    listing: { zip: "40202", city: "Louisville", stateCode: "KY", stateName: "Kentucky", country: "United States" },
    kind: "city",
    want: "Louisville, KY, United States",
  },
  {
    case: "city == state -> abbr, not a repeat",
    listing: { zip: "10001", city: "New York", stateCode: "NY", stateName: "New York", country: "United States" },
    kind: "city",
    want: "New York, NY, United States",
  },
  {
    case: "city == state, ZIP query -> ZIP first",
    listing: { zip: "10001", city: "New York", stateCode: "NY", stateName: "New York", country: "United States" },
    kind: "zip",
    want: "10001, New York, NY, United States",
  },
  {
    case: "city == state, messy spacing/case",
    listing: { zip: "10001", city: " new  york ", stateCode: "NY", stateName: "New York", country: "United States" },
    kind: "city",
    want: " new  york , NY, United States",
  },
  {
    case: "state query -> state name, country",
    listing: { zip: "", city: "", stateCode: "TX", stateName: "Texas", country: "United States" },
    kind: "state",
    want: "Texas, United States",
    useState: true,
  },
  {
    case: "city differs from state -> abbr (unchanged)",
    listing: { zip: "75201", city: "Dallas", stateCode: "TX", stateName: "Texas", country: "United States" },
    kind: "city",
    want: "Dallas, TX, United States",
  },
];

let bad = 0;
for (const r of rows) {
  const got = r.useState ? formatStateLocation(r.listing) : formatLocation(r.listing, r.kind);
  const ok = got === r.want;
  if (!ok) bad++;
  console.log((ok ? "  [PASS] " : "  [FAIL] ") + r.case);
  console.log("         got  : " + JSON.stringify(got));
  if (!ok) console.log("         want : " + JSON.stringify(r.want));
}
console.log();
console.log(bad === 0 ? "all " + rows.length + " format cases pass" : bad + " case(s) failed");
process.exit(bad === 0 ? 0 : 1);
