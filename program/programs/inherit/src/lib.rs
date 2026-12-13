//! INHERIT — programmable inheritance vaults.
//!
//! A vault is a PDA owned by this program. It holds SOL directly and SPL /
//! Token-2022 balances in token accounts whose authority is the vault PDA.
//! All deadlines use the on-chain Clock. The program detects one thing only:
//! whether the owner checked in before the deadline.
//!
//!   now <  last_check_in + inactivity            → active (owner may act)
//!   now <  last_check_in + inactivity + grace    → grace  (owner may still act)
//!   now >= last_check_in + inactivity + grace    → claimable (beneficiaries claim)
//!
//! Claims are pro-rata against a snapshot of each balance taken at the first
//! claim for that asset, so the order of claims never changes anyone's share.

use anchor_lang::prelude::*;
use anchor_lang::system_program;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token_interface::{self, Mint, TokenAccount, TokenInterface, TransferChecked};

pub mod rules;
use rules::*;

declare_id!("FL2zCJfao9QuCxXutgbgyJAdT3FgrUvHN3EsBe4rKHk7");

#[program]
pub mod inherit {
    use super::*;

    pub fn create_vault(ctx: Context<CreateVault>, seed: u64, policy: Policy) -> Result<()> {
        policy.validate(&ctx.accounts.owner.key())?;
        let now = Clock::get()?.unix_timestamp;
        let v = &mut ctx.accounts.vault;
        v.owner = ctx.accounts.owner.key();
        v.seed = seed;
        v.bump = ctx.bumps.vault;
        v.created_at = now;
        v.last_check_in = now;
        v.apply(policy);
        v.sol_snapshot = 0;
        v.sol_claimed_mask = 0;
        emit!(VaultCreated { vault: v.key(), owner: v.owner, at: now });
        Ok(())
    }

    pub fn check_in(ctx: Context<OwnerOnly>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let v = &mut ctx.accounts.vault;
        require!(owner_may_act(v, now), InheritError::ClaimsOpen);
        v.last_check_in = now;
        emit!(CheckedIn { vault: v.key(), at: now });
        Ok(())
    }

    pub fn update_policy(ctx: Context<OwnerOnly>, policy: Policy) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let owner = ctx.accounts.owner.key();
        let v = &mut ctx.accounts.vault;
        require!(owner_may_act(v, now), InheritError::ClaimsOpen);
        policy.validate(&owner)?;
        v.apply(policy);
        // changing the policy is also proof of presence
        v.last_check_in = now;
        emit!(PolicyUpdated { vault: v.key(), at: now });
        Ok(())
    }

    pub fn deposit_sol(ctx: Context<DepositSol>, amount: u64) -> Result<()> {
        require!(amount > 0, InheritError::ZeroAmount);
        let now = Clock::get()?.unix_timestamp;
        require!(owner_may_act(&ctx.accounts.vault, now), InheritError::ClaimsOpen);
        system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                system_program::Transfer { from: ctx.accounts.owner.to_account_info(), to: ctx.accounts.vault.to_account_info() },
            ),
            amount,
        )
    }

    pub fn withdraw_sol(ctx: Context<OwnerOnly>, amount: u64) -> Result<()> {
        require!(amount > 0, InheritError::ZeroAmount);
        let now = Clock::get()?.unix_timestamp;
        require!(owner_may_act(&ctx.accounts.vault, now), InheritError::ClaimsOpen);
        let spendable = spendable_lamports(&ctx.accounts.vault.to_account_info())?;
        require!(amount <= spendable, InheritError::InsufficientFunds);
        move_lamports(&ctx.accounts.vault.to_account_info(), &ctx.accounts.owner.to_account_info(), amount)
    }

    pub fn deposit_token(ctx: Context<DepositToken>, amount: u64) -> Result<()> {
        require!(amount > 0, InheritError::ZeroAmount);
        let now = Clock::get()?.unix_timestamp;
        require!(owner_may_act(&ctx.accounts.vault, now), InheritError::ClaimsOpen);
        token_interface::transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                TransferChecked {
                    from: ctx.accounts.owner_ata.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.vault_ata.to_account_info(),
                    authority: ctx.accounts.owner.to_account_info(),
                },
            ),
            amount,
            ctx.accounts.mint.decimals,
        )
    }

    pub fn withdraw_token(ctx: Context<WithdrawToken>, amount: u64) -> Result<()> {
        require!(amount > 0, InheritError::ZeroAmount);
        let now = Clock::get()?.unix_timestamp;
        let v = &ctx.accounts.vault;
        require!(owner_may_act(v, now), InheritError::ClaimsOpen);
        let seed = v.seed.to_le_bytes();
        let signer: &[&[&[u8]]] = &[&[b"vault", v.owner.as_ref(), &seed, &[v.bump]]];
        token_interface::transfer_checked(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                TransferChecked {
                    from: ctx.accounts.vault_ata.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.owner_ata.to_account_info(),
                    authority: ctx.accounts.vault.to_account_info(),
                },
                signer,
            ),
            amount,
            ctx.accounts.mint.decimals,
        )
    }

    pub fn claim_sol(ctx: Context<ClaimSol>, index: u8) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let info = ctx.accounts.vault.to_account_info();
        let spendable = spendable_lamports(&info)?;
        let v = &mut ctx.accounts.vault;
        require!(claims_open(v, now), InheritError::NotClaimable);
        let i = index as usize;
        require!(i < v.beneficiaries.len(), InheritError::BadIndex);
        require_keys_eq!(v.beneficiaries[i].wallet, ctx.accounts.beneficiary.key(), InheritError::NotBeneficiary);
        require!(v.sol_claimed_mask & (1 << i) == 0, InheritError::AlreadyClaimed);
        if v.sol_claimed_mask == 0 {
            v.sol_snapshot = spendable;
        }
        let amount = share(v.sol_snapshot, v.beneficiaries[i].bps)?;
        v.sol_claimed_mask |= 1 << i;
        let amount = amount.min(spendable);
        if amount > 0 {
            move_lamports(&info, &ctx.accounts.beneficiary.to_account_info(), amount)?;
        }
        emit!(Claimed { vault: v.key(), beneficiary: ctx.accounts.beneficiary.key(), mint: None, amount, at: now });
        Ok(())
    }

    pub fn claim_token(ctx: Context<ClaimToken>, index: u8) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let v = &ctx.accounts.vault;
        require!(claims_open(v, now), InheritError::NotClaimable);
        let i = index as usize;
        require!(i < v.beneficiaries.len(), InheritError::BadIndex);
        require_keys_eq!(v.beneficiaries[i].wallet, ctx.accounts.beneficiary.key(), InheritError::NotBeneficiary);
        let snap = &mut ctx.accounts.snapshot;
        if snap.claimed_mask == 0 && !snap.taken {
            snap.vault = v.key();
            snap.mint = ctx.accounts.mint.key();
            snap.amount = ctx.accounts.vault_ata.amount;
            snap.taken = true;
            snap.bump = ctx.bumps.snapshot;
        }
        require!(snap.claimed_mask & (1 << i) == 0, InheritError::AlreadyClaimed);
        let amount = share(snap.amount, v.beneficiaries[i].bps)?.min(ctx.accounts.vault_ata.amount);
        snap.claimed_mask |= 1 << i;
        if amount > 0 {
            let seed = v.seed.to_le_bytes();
            let signer: &[&[&[u8]]] = &[&[b"vault", v.owner.as_ref(), &seed, &[v.bump]]];
            token_interface::transfer_checked(
                CpiContext::new_with_signer(
                    ctx.accounts.token_program.to_account_info(),
                    TransferChecked {
                        from: ctx.accounts.vault_ata.to_account_info(),
                        mint: ctx.accounts.mint.to_account_info(),
                        to: ctx.accounts.beneficiary_ata.to_account_info(),
                        authority: ctx.accounts.vault.to_account_info(),
                    },
                    signer,
                ),
                amount,
                ctx.accounts.mint.decimals,
            )?;
        }
        emit!(Claimed { vault: v.key(), beneficiary: ctx.accounts.beneficiary.key(), mint: Some(ctx.accounts.mint.key()), amount, at: now });
        Ok(())
    }

    /// Owner closes an empty-of-tokens vault while still in control; remaining
    /// lamports (balance + rent) return to the owner.
    pub fn close_vault(ctx: Context<CloseVault>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(owner_may_act(&ctx.accounts.vault, now), InheritError::ClaimsOpen);
        Ok(())
    }
}

// ─── helpers ──────────────────────────────────────────────────────────────

fn spendable_lamports(info: &AccountInfo) -> Result<u64> {
    let rent = Rent::get()?.minimum_balance(info.data_len());
    Ok(info.lamports().saturating_sub(rent))
}

fn move_lamports(from: &AccountInfo, to: &AccountInfo, amount: u64) -> Result<()> {
    **from.try_borrow_mut_lamports()? = from.lamports().checked_sub(amount).ok_or(InheritError::InsufficientFunds)?;
    **to.try_borrow_mut_lamports()? = to.lamports().checked_add(amount).ok_or(InheritError::Overflow)?;
    Ok(())
}

// ─── accounts ─────────────────────────────────────────────────────────────

#[account]
#[derive(InitSpace)]
pub struct Vault {
    pub owner: Pubkey,
    pub seed: u64,
    pub bump: u8,
    pub created_at: i64,
    pub last_check_in: i64,
    pub inactivity_secs: i64,
    pub grace_secs: i64,
    #[max_len(MAX_BENEFICIARIES)]
    pub beneficiaries: Vec<Beneficiary>,
    pub letters_hash: [u8; 32],
    pub sol_snapshot: u64,
    pub sol_claimed_mask: u16,
}

#[account]
#[derive(InitSpace)]
pub struct TokenSnapshot {
    pub vault: Pubkey,
    pub mint: Pubkey,
    pub amount: u64,
    pub claimed_mask: u16,
    pub taken: bool,
    pub bump: u8,
}

#[derive(Accounts)]
#[instruction(seed: u64)]
pub struct CreateVault<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(init, payer = owner, space = 8 + Vault::INIT_SPACE, seeds = [b"vault", owner.key().as_ref(), &seed.to_le_bytes()], bump)]
    pub vault: Account<'info, Vault>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct OwnerOnly<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, has_one = owner, seeds = [b"vault", owner.key().as_ref(), &vault.seed.to_le_bytes()], bump = vault.bump)]
    pub vault: Account<'info, Vault>,
}

#[derive(Accounts)]
pub struct DepositSol<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, has_one = owner, seeds = [b"vault", owner.key().as_ref(), &vault.seed.to_le_bytes()], bump = vault.bump)]
    pub vault: Account<'info, Vault>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct DepositToken<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(has_one = owner, seeds = [b"vault", owner.key().as_ref(), &vault.seed.to_le_bytes()], bump = vault.bump)]
    pub vault: Account<'info, Vault>,
    #[account(mint::token_program = token_program)]
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = owner, associated_token::token_program = token_program)]
    pub owner_ata: InterfaceAccount<'info, TokenAccount>,
    #[account(init_if_needed, payer = owner, associated_token::mint = mint, associated_token::authority = vault, associated_token::token_program = token_program)]
    pub vault_ata: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct WithdrawToken<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(has_one = owner, seeds = [b"vault", owner.key().as_ref(), &vault.seed.to_le_bytes()], bump = vault.bump)]
    pub vault: Account<'info, Vault>,
    #[account(mint::token_program = token_program)]
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(init_if_needed, payer = owner, associated_token::mint = mint, associated_token::authority = owner, associated_token::token_program = token_program)]
    pub owner_ata: InterfaceAccount<'info, TokenAccount>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = vault, associated_token::token_program = token_program)]
    pub vault_ata: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ClaimSol<'info> {
    #[account(mut)]
    pub beneficiary: Signer<'info>,
    #[account(mut, seeds = [b"vault", vault.owner.as_ref(), &vault.seed.to_le_bytes()], bump = vault.bump)]
    pub vault: Account<'info, Vault>,
}

#[derive(Accounts)]
pub struct ClaimToken<'info> {
    #[account(mut)]
    pub beneficiary: Signer<'info>,
    #[account(seeds = [b"vault", vault.owner.as_ref(), &vault.seed.to_le_bytes()], bump = vault.bump)]
    pub vault: Account<'info, Vault>,
    #[account(mint::token_program = token_program)]
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(init_if_needed, payer = beneficiary, space = 8 + TokenSnapshot::INIT_SPACE, seeds = [b"snap", vault.key().as_ref(), mint.key().as_ref()], bump)]
    pub snapshot: Account<'info, TokenSnapshot>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = vault, associated_token::token_program = token_program)]
    pub vault_ata: InterfaceAccount<'info, TokenAccount>,
    #[account(init_if_needed, payer = beneficiary, associated_token::mint = mint, associated_token::authority = beneficiary, associated_token::token_program = token_program)]
    pub beneficiary_ata: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CloseVault<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, has_one = owner, close = owner, seeds = [b"vault", owner.key().as_ref(), &vault.seed.to_le_bytes()], bump = vault.bump)]
    pub vault: Account<'info, Vault>,
}

// ─── events ───────────────────────────────────────────────────────────────

#[event]
pub struct VaultCreated { pub vault: Pubkey, pub owner: Pubkey, pub at: i64 }
#[event]
pub struct CheckedIn { pub vault: Pubkey, pub at: i64 }
#[event]
pub struct PolicyUpdated { pub vault: Pubkey, pub at: i64 }
#[event]
pub struct Claimed { pub vault: Pubkey, pub beneficiary: Pubkey, pub mint: Option<Pubkey>, pub amount: u64, pub at: i64 }
