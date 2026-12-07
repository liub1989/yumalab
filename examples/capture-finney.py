"""Export a pre-dTAO Finney metagraph from archival storage using bittensor 10.5.0."""
import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

import bittensor as bt

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--block", type=int, required=True)
parser.add_argument("--netuid", type=int, required=True)
parser.add_argument("--out", type=Path, required=True)
args = parser.parse_args()
with bt.Subtensor("archive") as chain:
    db = chain.substrate
    block_hash = chain.get_block_hash(args.block)

    def read(field):
        return db.query("SubtensorModule", field, [args.netuid], block_hash=block_hash).value

    def batch(field, params):
        keys = db.create_storage_keys("SubtensorModule", field, params, block_hash=block_hash)
        by_key = {k.to_hex(): v for k, v in db.query_multi(keys, block_hash)}
        return [by_key[k.to_hex()] for k in keys]

    n = read("SubnetworkN")
    uids = list(range(n))
    assert n == 256
    pairs = [[args.netuid, i] for i in uids]
    # Resolve historical global TAO stake in memory. Account IDs never enter the export.
    accounts = batch("Keys", pairs)
    stake = [rao / 1e9 for rao in batch("TotalHotkeyStake", [[key] for key in accounts])]
    weights = [[(j, w) for j, w in row if w > 0] for row in batch("Weights", pairs)]
    timestamp = db.query("Timestamp", "Now", block_hash=block_hash).value
    data = {
        "source": "finney-mainnet-anonymized", "netuid": args.netuid, "block": args.block,
        "block_hash": block_hash, "block_time": datetime.fromtimestamp(timestamp / 1000, timezone.utc).isoformat(),
        "captured_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "sdk": "bittensor==10.5.0", "endpoint": chain.chain_endpoint,
        "stake_unit": "TAO", "uids": uids, "stake": stake, "weights": weights,
        "validator_permit": read("ValidatorPermit"),
    }
    for key, field in [("trust", "ValidatorTrust"), ("dividends", "Dividends"),
                       ("incentive", "Incentive"), ("consensus", "Consensus")]:
        data[key] = [value / 65535 for value in read(field)]
    # A permitted validator's full row participates in the Yuma replay. Large
    # archives can also contain obsolete submissions from non-permitted UIDs.
    if len(json.dumps(data, separators=(",", ":"))) >= 150_000:
        data["weight_scope"] = "all positive links from permitted validators"
        data["stored_positive_edges_before_filter"] = sum(map(len, weights))
        weights = data["weights"] = [row if permit else [] for row, permit in zip(weights, data["validator_permit"])]
    else:
        data["weight_scope"] = "all positive links"
    payload = (json.dumps(data, separators=(",", ":"), allow_nan=False) + "\n").encode()
    print(f"Block {args.block:,} · {len(payload)} bytes · {sum(data['validator_permit'])} permits · {sum(map(len, weights))} links", flush=True)
    assert len(payload) < 150_000 and any(weights) and sum(stake) > 0
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / f"finney-sn{args.netuid}.json").write_bytes(payload)
    print(f"SN{args.netuid} · {data['block_time']} · {sum(map(len, weights))} edges · {len(payload)} bytes")
