#!/bin/sh
# Rebuilds assets/engine.wasm. Needs Rust: rustup target add wasm32-unknown-unknown
set -e
cd "$(dirname "$0")"
cargo build --release --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/mhn_engine.wasm ../assets/engine.wasm
