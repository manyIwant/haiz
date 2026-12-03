"""Exp.4's original BERT layout, with optional structured language heads."""
import torch
from torch import nn
from transformers import BertConfig, BertModel

ROLE = ("item", "attach", "none", "reschedule", "cancel", "retract", "amend", "exempt")
KIND = ("homework", "exam", "deadline", "bring", "event", "notice")
STRUCT = ("task", "shared_object", "requirement", "completed_exemption", "conditional_exemption",
          "negation", "defer", "uncertain", "cancel", "reschedule")
FIELDS = ("action", "object", "time", "requirement", "audience", "negative", "condition", "target")
INPUTS = ("input_ids", "attention_mask", "token_type_ids")
OLD = ("role_logits", "kind_logits", "boundary_logits")
NEW = ("structure_logits", "field_logits", "shared_logits", "relation_query", "relation_key", "history_logits")
REL = 16

CONFIG = dict(vocab_size=8148, hidden_size=256, num_hidden_layers=2,
              num_attention_heads=8, intermediate_size=1024, max_position_embeddings=128,
              hidden_act="gelu", layer_norm_eps=1e-12, type_vocab_size=2, pad_token_id=0,
              attn_implementation="eager")


class Student(nn.Module):
    def __init__(self, structure=False, config=None):
        super().__init__()
        self.enc = BertModel(BertConfig(**(config or CONFIG)), add_pooling_layer=False)
        width = self.enc.config.hidden_size
        self.drop = nn.Dropout(.1)
        self.role = nn.Linear(width, len(ROLE))
        self.kind = nn.Linear(width, len(KIND))
        self.bound = nn.Linear(width, 2)
        self.structure = structure
        if structure:
            self.struct = nn.Linear(width, len(STRUCT))
            self.field = nn.Linear(width, 1+2*len(FIELDS))
            self.shared = nn.Linear(width, 2)
            self.query = nn.Linear(width, REL)
            self.key = nn.Linear(width, REL)
            self.history = nn.Linear(width, 2)

    def forward(self, input_ids, attention_mask, token_type_ids):
        hidden = self.enc(input_ids, attention_mask=attention_mask, token_type_ids=token_type_ids).last_hidden_state
        hidden = self.drop(hidden)
        first = hidden[:, 0]
        base = (self.role(first), self.kind(first), self.bound(hidden))
        if not self.structure:
            return base
        return (*base, self.struct(hidden), self.field(hidden), self.shared(hidden),
                self.query(hidden), self.key(hidden), self.history(first))
