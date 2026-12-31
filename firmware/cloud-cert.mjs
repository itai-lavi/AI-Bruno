// Use trusted roots instead of pinning an expiring Vercel leaf certificate.
import { rootCertificates } from "node:tls";
import { X509Certificate } from "node:crypto";
const names = new Set([
  "GTS Root R1",
  "GTS Root R2",
  "GTS Root R3",
  "GTS Root R4",
  "ISRG Root X1",
  "ISRG Root X2",
]);
const roots = rootCertificates.filter((pem) =>
  names.delete(new X509Certificate(pem).subject.split("CN=").pop()),
);
if (names.size) throw Error("Missing roots: " + [...names].join(", "));
console.log(
  'static const char gatewayCert[] = R"PEM(' + roots.join("\n") + '\n)PEM";',
);
