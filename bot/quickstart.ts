// CekAman — Terminal 3 quickstart (persis docs.terminal3.io/developers/adk/get-started/quickstart)
// Jalankan: T3N_API_KEY=<key dari claim page> npx tsx quickstart.ts
import {
  T3nClient,
  setEnvironment,
  loadWasmComponent,
  resolveTrustAnchor,
  eth_get_address,
  metamask_sign,
  createEthAuthInput,
} from "@terminal3/t3n-sdk";

setEnvironment("testnet");

const T3N_API_KEY = process.env.T3N_API_KEY;
if (!T3N_API_KEY) {
  console.error("T3N_API_KEY belum diset — ambil key di https://www.terminal3.io/claim-page");
  process.exit(2);
}

const wasmComponent = await loadWasmComponent();
const address = eth_get_address(T3N_API_KEY);

const t3n = new T3nClient({
  trustAnchor: await resolveTrustAnchor("testnet"),
  wasmComponent,
  handlers: {
    EthSign: metamask_sign(address, undefined, T3N_API_KEY),
  },
});

await t3n.handshake();
const did = await t3n.authenticate(createEthAuthInput(address));
const tenantDid = did.value; // did:t3n:...
console.log("Connected as:", tenantDid);
