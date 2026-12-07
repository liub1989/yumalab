import json
import bittensor as bt
g = bt.Subtensor("finney").metagraph(netuid=1, lite=False)
fields = "uids stake weights incentive dividends consensus validator_permit".split()
data = {key: getattr(g, key).tolist() for key in fields}
print(json.dumps(dict(data, netuid=g.netuid, block=g.block.item(), trust=g.validator_trust.tolist()), allow_nan=False))
