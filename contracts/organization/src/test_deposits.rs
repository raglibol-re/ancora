//! Where deposits go. A deposit into a deal or a pot pays the contract the member named, and the
//! organization can't tell akkeri's contracts from a look-alike, so that contract is the
//! recipient the rules weigh.

use soroban_sdk::{contract, contractimpl, symbol_short, token, Address, BytesN, Env, Vec};

use crate::test::{allow_small_payments, board_member, club, euros, World};
use crate::types::{
    Change, DealAction, DealCall, Error, PotAction, PotCall, RecipientMode, Requirement, Status,
};

/// Answers like a deal contract and like a pot, and keeps whatever is deposited.
#[contract]
struct LookAlike;

#[contractimpl]
impl LookAlike {
    pub fn __constructor(e: Env, token: Address, amount: i128) {
        e.storage()
            .instance()
            .set(&symbol_short!("terms"), &(token, amount));
    }

    pub fn quote(e: Env, _deal_id: u64, _milestone: Option<u32>) -> (Address, i128) {
        e.storage()
            .instance()
            .get(&symbol_short!("terms"))
            .unwrap_or_else(|| panic!("no terms"))
    }

    pub fn asset(e: Env) -> Address {
        Self::quote(e, 0, None).0
    }

    pub fn fund(e: Env, _deal_id: u64) {
        let (token, amount) = Self::quote(e.clone(), 0, None);
        let payer: Address = e
            .storage()
            .instance()
            .get(&symbol_short!("payer"))
            .unwrap_or_else(|| panic!("no payer"));
        token::Client::new(&e, &token).transfer(&payer, e.current_contract_address(), &amount);
    }

    pub fn set_payer(e: Env, payer: Address) {
        e.storage().instance().set(&symbol_short!("payer"), &payer);
    }

    pub fn deposit(e: Env, from: Address, _to: Address, amount: i128) {
        let token = Self::asset(e.clone());
        token::Client::new(&e, &token).transfer(&from, e.current_contract_address(), &amount);
    }
}

/// An established club, a board member and a contract nobody at the club has agreed to pay.
fn club_and_look_alike() -> (World, Address, Address) {
    let w = club(5_000);
    allow_small_payments(&w);
    let member = board_member(&w);
    let contract = w.e.register(LookAlike, (w.token.clone(), euros(150)));
    LookAlikeClient::new(&w.e, &contract).set_payer(&w.org.address);
    (w, member, contract)
}

fn fund(contract: &Address) -> DealCall {
    DealCall {
        deals: contract.clone(),
        action: DealAction::Fund(1),
        reserved_token: None,
        reserved_amount: 0,
    }
}

fn deposit(contract: &Address) -> PotCall {
    PotCall {
        pot: contract.clone(),
        action: PotAction::Deposit(euros(150)),
        reserved_token: None,
        reserved_amount: 0,
    }
}

fn set_recipients(w: &World, mode: RecipientMode, allowed: &[Address]) {
    w.org.change_directly(
        &w.founder,
        &Change::SetRecipients(mode, Vec::from_slice(&w.e, allowed)),
    );
}

#[test]
fn a_strict_allowlist_refuses_deposits_into_a_contract_not_on_it() {
    let (w, member, contract) = club_and_look_alike();
    set_recipients(&w, RecipientMode::Only, &[]);
    assert_eq!(
        w.org.try_propose_deal(&member, &fund(&contract)),
        Err(Ok(Error::RecipientNotAllowed))
    );
    assert_eq!(
        w.org.try_propose_pot(&member, &deposit(&contract)),
        Err(Ok(Error::RecipientNotAllowed))
    );
    assert_eq!(w.token_client.balance(&w.org.address), euros(5_000));
}

#[test]
fn an_approve_allowlist_takes_unlisted_deposits_to_the_strictest_tier() {
    let (w, member, contract) = club_and_look_alike();
    set_recipients(&w, RecipientMode::Approve, &[]);
    let deal = w.org.propose_deal(&member, &fund(&contract));
    let pot = w.org.propose_pot(&member, &deposit(&contract));
    for id in [deal, pot] {
        let request = w.org.request(&id);
        assert_eq!(request.status, Status::Pending);
        assert_eq!(request.evaluation.tier, Some(2));
    }
}

#[test]
fn a_listed_contract_takes_deposits_in_their_usual_tier() {
    let (w, member, contract) = club_and_look_alike();
    set_recipients(&w, RecipientMode::Only, core::slice::from_ref(&contract));
    let deal = w.org.propose_deal(&member, &fund(&contract));
    let pot = w.org.propose_pot(&member, &deposit(&contract));
    for id in [deal, pot] {
        let request = w.org.request(&id);
        assert_eq!(request.status, Status::Executed);
        assert_eq!(request.evaluation.tier, Some(0));
    }
}

#[test]
fn the_first_deposit_into_a_contract_takes_the_new_recipient_approvals() {
    let (w, member, contract) = club_and_look_alike();
    let mut policy = w.org.policy();
    policy.new_recipient_approvals = Vec::from_array(
        &w.e,
        [Requirement {
            role: symbol_short!("board"),
            count: 1,
        }],
    );
    w.org.change_directly(
        &w.founder,
        &Change::UpdatePolicy(policy, BytesN::from_array(&w.e, &[4u8; 32])),
    );
    let first = w.org.propose_deal(&member, &fund(&contract));
    assert_eq!(w.org.request(&first).status, Status::Pending);
    let pot = w.org.propose_pot(&member, &deposit(&contract));
    assert_eq!(w.org.request(&pot).status, Status::Pending);
    // Once a deposit went through, the contract is a known recipient, like after a payment.
    w.org.approve(&w.founder, &first);
    assert_eq!(w.org.request(&first).status, Status::Executed);
    assert!(w.org.has_paid(&contract));
    let second = w.org.propose_deal(&member, &fund(&contract));
    assert_eq!(w.org.request(&second).status, Status::Executed);
}
