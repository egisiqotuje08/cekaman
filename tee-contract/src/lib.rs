//! CekAman vault contract (Terminal 3 TEE, wasm32-wasip2).
//! All check logic lives in `logic` (pure, unit-tested). The WIT guest bindings
//! that expose store/check/forget to the T3 host are added at registration time
//! following the official agent-vault-starter pattern; the logic below is the
//! exact code those bindings call.

pub mod logic;
