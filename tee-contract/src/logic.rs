//! CekAman TEE contract logic — pure functions, unit-testable without a host.
//! The contract runs inside the Terminal 3 TEE (WASM component, wasm32-wasip2).
//! Raw seller data is read from the vault map inside the enclave and NEVER
//! returned: every public function outputs only booleans / counts.

/// Sealed seller record (stored in map `z:<tid>:seller-vault`, contract-only access).
#[derive(Debug, Clone, PartialEq)]
pub struct SellerRecord {
    /// Full name as on ID (sealed; never leaves the enclave).
    pub id_name: String,
    /// Bank-account holder name (sealed).
    pub bank_name: String,
    /// Year of birth (sealed). Stored as year only — month/day not needed for age>=18.
    pub birth_year: u32,
    /// City of domicile (sealed), normalized lowercase.
    pub city: String,
    /// OTP-verified phone hash (sealed). Hash only — raw number never stored.
    pub phone_hash: String,
    /// Number of checks this seller has passed (reputation count).
    pub passed_checks: u64,
}

/// Fixed buyer questions. No free-form queries — anti-doxxing by design.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Question {
    BankMatchesId,
    AgeAtLeast18,
    CityMatches,
    PhoneVerified,
}

/// Normalize a name for comparison: lowercase, trim, collapse whitespace.
pub fn normalize_name(s: &str) -> String {
    s.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

/// Answer one fixed question. Returns ONLY a boolean.
pub fn check(rec: &SellerRecord, q: Question, claim: &str, current_year: u32) -> bool {
    match q {
        Question::BankMatchesId => normalize_name(&rec.bank_name) == normalize_name(&rec.id_name),
        Question::AgeAtLeast18 => current_year >= rec.birth_year && current_year - rec.birth_year >= 18,
        Question::CityMatches => normalize_name(&rec.city) == normalize_name(claim),
        Question::PhoneVerified => !rec.phone_hash.is_empty() && rec.phone_hash == claim,
    }
}

/// Summary for the buyer: (passed, total) over the standard question set.
/// `city_claim` is the city the seller publicly claims; `phone_claim_hash` is the
/// hash of the phone number the seller publicly lists.
pub fn check_all(rec: &SellerRecord, city_claim: &str, phone_claim_hash: &str, current_year: u32) -> (u32, u32) {
    let results = [
        check(rec, Question::BankMatchesId, "", current_year),
        check(rec, Question::AgeAtLeast18, "", current_year),
        check(rec, Question::CityMatches, city_claim, current_year),
        check(rec, Question::PhoneVerified, phone_claim_hash, current_year),
    ];
    (results.iter().filter(|&&r| r).count() as u32, results.len() as u32)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rec() -> SellerRecord {
        SellerRecord {
            id_name: "Budi Santoso".into(),
            bank_name: "budi  santoso".into(),
            birth_year: 2000,
            city: "Bandung".into(),
            phone_hash: "abc123".into(),
            passed_checks: 7,
        }
    }

    #[test]
    fn bank_matches_id_ignores_case_and_spacing() {
        assert!(check(&rec(), Question::BankMatchesId, "", 2026));
    }

    #[test]
    fn bank_mismatch_fails() {
        let mut r = rec();
        r.bank_name = "Andi Wijaya".into();
        assert!(!check(&r, Question::BankMatchesId, "", 2026));
    }

    #[test]
    fn age_boundary() {
        let mut r = rec();
        r.birth_year = 2008;
        assert!(check(&r, Question::AgeAtLeast18, "", 2026)); // exactly 18
        r.birth_year = 2009;
        assert!(!check(&r, Question::AgeAtLeast18, "", 2026)); // 17
    }

    #[test]
    fn city_claim_must_match() {
        assert!(check(&rec(), Question::CityMatches, "bandung", 2026));
        assert!(!check(&rec(), Question::CityMatches, "Jakarta", 2026));
    }

    #[test]
    fn phone_hash_must_match() {
        assert!(check(&rec(), Question::PhoneVerified, "abc123", 2026));
        assert!(!check(&rec(), Question::PhoneVerified, "zzz999", 2026));
    }

    #[test]
    fn summary_counts_passes() {
        assert_eq!(check_all(&rec(), "Bandung", "abc123", 2026), (4, 4));
        assert_eq!(check_all(&rec(), "Jakarta", "abc123", 2026), (3, 4));
    }
}
