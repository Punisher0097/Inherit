//! Pure policy rules, kept free of account plumbing so they can be unit-tested.

use anchor_lang::prelude::*;

use crate::Vault;

pub const MAX_BENEFICIARIES: usize = 10;
pub const BPS_TOTAL: u32 = 10_000;
pub const DAY: i64 = 86_400;
pub const MIN_INACTIVITY: i64 = DAY;
pub const MAX_INACTIVITY: i64 = 3_650 * DAY;
pub const MIN_GRACE: i64 = DAY;
pub const MAX_GRACE: i64 = 365 * DAY;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub struct Beneficiary {
    pub wallet: Pubkey,
    pub bps: u16,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, PartialEq, Eq, Debug)]
pub struct Policy {
    pub inactivity_secs: i64,
    pub grace_secs: i64,
    pub beneficiaries: Vec<Beneficiary>,
    pub letters_hash: [u8; 32],
}

impl Policy {
    pub fn validate(&self, owner: &Pubkey) -> Result<()> {
        require!((MIN_INACTIVITY..=MAX_INACTIVITY).contains(&self.inactivity_secs), InheritError::BadInactivity);
        require!((MIN_GRACE..=MAX_GRACE).contains(&self.grace_secs), InheritError::BadGrace);
        let n = self.beneficiaries.len();
        require!(n >= 1 && n <= MAX_BENEFICIARIES, InheritError::BadBeneficiaryCount);
        let mut total: u32 = 0;
        for (i, b) in self.beneficiaries.iter().enumerate() {
            require!(b.bps > 0, InheritError::ZeroShare);
            require!(b.wallet != *owner, InheritError::OwnerAsBeneficiary);
            require!(b.wallet != Pubkey::default(), InheritError::BadWallet);
            require!(!self.beneficiaries[..i].iter().any(|x| x.wallet == b.wallet), InheritError::DuplicateBeneficiary);
            total += b.bps as u32;
        }
        require!(total == BPS_TOTAL, InheritError::SharesNot100);
        Ok(())
    }
}

impl Vault {
    pub fn apply(&mut self, p: Policy) {
        self.inactivity_secs = p.inactivity_secs;
        self.grace_secs = p.grace_secs;
        self.beneficiaries = p.beneficiaries;
        self.letters_hash = p.letters_hash;
    }
}

pub fn claims_open_at(v: &Vault) -> i64 {
    v.last_check_in.saturating_add(v.inactivity_secs).saturating_add(v.grace_secs)
}

/// The owner keeps control until the grace period ends.
pub fn owner_may_act(v: &Vault, now: i64) -> bool {
    now < claims_open_at(v)
}

pub fn claims_open(v: &Vault, now: i64) -> bool {
    now >= claims_open_at(v)
}

pub fn share(total: u64, bps: u16) -> Result<u64> {
    let x = (total as u128).checked_mul(bps as u128).ok_or(InheritError::Overflow)? / BPS_TOTAL as u128;
    u64::try_from(x).map_err(|_| error!(InheritError::Overflow))
}

#[error_code]
pub enum InheritError {
    #[msg("Inactivity period must be between 1 and 3650 days")]
    BadInactivity,
    #[msg("Grace period must be between 1 and 365 days")]
    BadGrace,
    #[msg("A vault needs between 1 and 10 beneficiaries")]
    BadBeneficiaryCount,
    #[msg("Every beneficiary needs a share above zero")]
    ZeroShare,
    #[msg("Shares must add up to exactly 100%")]
    SharesNot100,
    #[msg("The owner cannot be a beneficiary")]
    OwnerAsBeneficiary,
    #[msg("Invalid beneficiary wallet")]
    BadWallet,
    #[msg("The same wallet appears twice")]
    DuplicateBeneficiary,
    #[msg("The grace period has ended; the owner can no longer act")]
    ClaimsOpen,
    #[msg("Claims are not open yet")]
    NotClaimable,
    #[msg("Signer is not this beneficiary")]
    NotBeneficiary,
    #[msg("Beneficiary index out of range")]
    BadIndex,
    #[msg("Already claimed")]
    AlreadyClaimed,
    #[msg("Amount must be above zero")]
    ZeroAmount,
    #[msg("Not enough funds in the vault")]
    InsufficientFunds,
    #[msg("Arithmetic overflow")]
    Overflow,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pk(n: u8) -> Pubkey {
        Pubkey::new_from_array([n; 32])
    }
    fn policy(b: Vec<(u8, u16)>) -> Policy {
        Policy { inactivity_secs: 180 * DAY, grace_secs: 30 * DAY, beneficiaries: b.into_iter().map(|(w, bps)| Beneficiary { wallet: pk(w), bps }).collect(), letters_hash: [0; 32] }
    }
    fn vault(p: Policy, last: i64) -> Vault {
        let mut v = Vault { owner: pk(1), seed: 0, bump: 255, created_at: 0, last_check_in: last, inactivity_secs: 0, grace_secs: 0, beneficiaries: vec![], letters_hash: [0; 32], sol_snapshot: 0, sol_claimed_mask: 0 };
        v.apply(p);
        v
    }

    #[test]
    fn valid_policy() {
        assert!(policy(vec![(2, 4000), (3, 3500), (4, 2500)]).validate(&pk(1)).is_ok());
    }
    #[test]
    fn rejects_bad_totals_and_wallets() {
        assert!(policy(vec![(2, 4000), (3, 3500)]).validate(&pk(1)).is_err());
        assert!(policy(vec![(2, 5000), (2, 5000)]).validate(&pk(1)).is_err());
        assert!(policy(vec![(1, 10000)]).validate(&pk(1)).is_err());
        assert!(policy(vec![(2, 10000), (3, 0)]).validate(&pk(1)).is_err());
        assert!(policy(vec![]).validate(&pk(1)).is_err());
        let mut p = policy(vec![(2, 10000)]);
        p.inactivity_secs = 60;
        assert!(p.validate(&pk(1)).is_err());
        let mut p = policy(vec![(2, 10000)]);
        p.grace_secs = 0;
        assert!(p.validate(&pk(1)).is_err());
    }
    #[test]
    fn timeline() {
        let v = vault(policy(vec![(2, 10000)]), 1_000);
        let open = 1_000 + 210 * DAY;
        assert!(owner_may_act(&v, 1_000));
        assert!(owner_may_act(&v, 1_000 + 180 * DAY)); // grace
        assert!(owner_may_act(&v, open - 1));
        assert!(!owner_may_act(&v, open));
        assert!(!claims_open(&v, open - 1));
        assert!(claims_open(&v, open));
    }
    #[test]
    fn shares_never_exceed_total() {
        let total = 1_000_000_007u64;
        let parts: u64 = [4000u16, 3500, 2500].iter().map(|b| share(total, *b).unwrap()).sum();
        assert!(parts <= total);
        assert!(total - parts < 3);
        assert_eq!(share(u64::MAX, 10000).unwrap(), u64::MAX);
    }
}
