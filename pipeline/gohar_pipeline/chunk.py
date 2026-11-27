"""Cuts page text into short passages for search (about 600 characters, at sentence ends)."""
import re

SENT_END = re.compile(r"(?<=[.!?۔؟])\s+")


def passages(text: str, target: int = 600, hard_max: int = 900) -> list:
    text = re.sub(r"\s+", " ", text or "").strip()
    if not text:
        return []
    if len(text) <= hard_max:
        return [text]
    out, cur = [], ""
    for sent in SENT_END.split(text):
        if len(sent) > hard_max:
            for i in range(0, len(sent), target):
                piece = sent[i:i + target]
                if cur:
                    out.append(cur)
                    cur = ""
                out.append(piece)
            continue
        if cur and len(cur) + 1 + len(sent) > target:
            out.append(cur)
            cur = sent
        else:
            cur = f"{cur} {sent}".strip()
    if cur:
        if out and len(cur) < 120:
            out[-1] = f"{out[-1]} {cur}"
        else:
            out.append(cur)
    return out
