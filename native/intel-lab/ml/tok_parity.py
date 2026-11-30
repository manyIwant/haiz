"""Round 4/5 · compare the app's TypeScript encoder (ml/tok-parity.mjs output) with BertTokenizerFast: clause
pairs (ids, token types) and whole messages (ids, and each token's start offset).
Usage: python ml/tok_parity.py <vocab.txt> <ts.jsonl>   prints HAIZ_TOK_PARITY {...}; exits 1 above 0.5 % mismatches"""
import json, sys
from transformers import BertTokenizerFast
tok = BertTokenizerFast(sys.argv[1], do_lower_case=True, tokenize_chinese_chars=True, strip_accents=None)
rows = [json.loads(l) for l in open(sys.argv[2])]
bad, nb, ns = [], 0, 0
for r in rows:
    if r.get("single"):
        ns += 1
        e = tok(r["text"], truncation=True, max_length=128, return_offsets_mapping=True)
        cp = [a for a, b in e["offset_mapping"][1:-1]]
        if e["input_ids"] != r["ids"] or cp != r["cp"]:
            nb += 1
            if len(bad) < 12: bad.append({"text": r["text"], "py": tok.convert_ids_to_tokens(e["input_ids"]), "ts": tok.convert_ids_to_tokens(r["ids"]), "offsetsOnly": e["input_ids"] == r["ids"]})
        continue
    e = tok(r["prev"] or "无", r["text"], truncation=True, max_length=64)
    if e["input_ids"] != r["ids"] or e["token_type_ids"] != r["types"]:
        nb += 1
        if len(bad) < 12: bad.append({"prev": r["prev"], "text": r["text"], "py": tok.convert_ids_to_tokens(e["input_ids"]), "ts": tok.convert_ids_to_tokens(r["ids"])})
print("HAIZ_TOK_PARITY " + json.dumps({"rows": len(rows), "messages": ns, "mismatches": nb, "examples": bad}, ensure_ascii=False))
sys.exit(1 if nb > 0.005 * len(rows) else 0)
