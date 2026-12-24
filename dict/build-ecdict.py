#!/usr/bin/env python3
"""从 ECDICT 的 ecdict.csv 生成插件用的精简词库（words.tsv / forms.tsv）。

用法：
    curl -sLO https://raw.githubusercontent.com/skywind3000/ECDICT/master/ecdict.csv
    python3 build-ecdict.py
"""
import csv, os, re

CSV_IN = 'ecdict.csv'
OUT = os.path.dirname(os.path.abspath(__file__))
SCHWA = '\u04d9'   # ECDICT 里混进的西里尔 schwa


def norm(s):
    return s.replace(SCHWA, '\u0259').replace('\u0261', 'g')


def unesc(tr):
    return tr.replace('\\r\\n', '\n').replace('\\n', '\n').replace('\\r', '\n')


def clean_tr(tr):
    lines = [x.strip() for x in unesc(tr).split('\n')
             if x.strip() and not re.match(r'^\[(网络|网络释义)\]', x.strip())]
    if not lines:
        lines = [x.strip() for x in unesc(tr).split('\n') if x.strip()]
    if len(lines) > 1:      # 有正常释义时丢掉 [计] [建] 这类专业噪声行
        keep = [x for x in lines if not re.match(r'^\[[^\]]{1,4}\]', x)]
        if keep:
            lines = keep
    return ' ; '.join(lines[:3])[:150]


def main():
    csv.field_size_limit(10 ** 9)
    rows, forms = {}, {}
    with open(CSV_IN, encoding='utf-8', newline='') as f:
        r = csv.reader(f)
        next(r)
        for row in r:
            if len(row) < 13:
                continue
            w, ph, _de, tr, _pos, col, ox, tag, bnc, frq, exch = row[:11]
            tr = tr.strip()
            if not tr or not w or len(w) > 40:
                continue
            # 收录范围：有考试标签 / 柯林斯 / 牛津3000 / BNC 或当代语料库词频
            sig = tag or col or ox or (frq and frq != '0') or (bnc and bnc != '0')
            if not sig:
                continue
            t = clean_tr(tr)
            if not t:
                continue
            rows[w] = (norm(ph.strip())[:40], tag.strip()[:40], t, exch or '')

    with open(os.path.join(OUT, 'words.tsv'), 'w', encoding='utf-8') as f:
        for w in sorted(rows, key=lambda x: x.lower()):
            ph, tag, t, _ = rows[w]
            f.write(w + '\t' + ph + '\t' + tag + '\t' + t + '\n')

    for w, (_ph, _tag, _t, exch) in rows.items():
        for part in exch.split('/'):
            if ':' not in part:
                continue
            k, v = part.split(':', 1)
            if k not in ('p', 'd', 'i', '3', 's', 'r', 't'):
                continue
            v = v.strip().lower()
            if len(v) < 2 or ' ' in v or len(v) > 24 or v in forms:
                continue
            forms[v] = w
    with open(os.path.join(OUT, 'forms.tsv'), 'w', encoding='utf-8') as f:
        for a, b in sorted(forms.items()):
            f.write(a + '\t' + b + '\n')

    print('words', len(rows), 'forms', len(forms))


if __name__ == '__main__':
    main()
