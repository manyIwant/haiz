"""Generate repeatable WordPiece windows for the device-only benchmark."""
import argparse
from pathlib import Path

from transformers import BertTokenizerFast


def main():
    p=argparse.ArgumentParser()
    p.add_argument("vocab",type=Path)
    p.add_argument("output",type=Path)
    args=p.parse_args()
    tokenizer=BertTokenizerFast(str(args.vocab),do_lower_case=True)
    notice="下周二下午体育课结束以后先交科学小报，实验材料放在讲台上，指导员临时点名的同学才去工具间领护目镜。"
    history="科学实验检查通知"
    out=[]
    for batch,width in [(1,32),(1,64),(1,128),(4,64)]:
        current=(tokenizer([notice],padding="max_length",max_length=width,truncation=True) if batch==1 else
                 tokenizer([history]*batch,[notice]*batch,padding="max_length",max_length=width,truncation=True))
        vals=[v for name in ("input_ids","attention_mask","token_type_ids") for row in current[name] for v in row]
        out.append(" ".join(map(str,[batch,width,*vals])))
    args.output.write_text("\n".join(out)+"\n")


if __name__=="__main__":
    main()
