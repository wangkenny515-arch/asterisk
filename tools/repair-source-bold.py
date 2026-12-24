#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把生词本笔记「## 出处」里丢失的加粗补回来。

背景：插件曾有一个 bug —— 每次给同一个词记新出处时，`rebuildSource()` 会把
已有引文里的 **加粗** 全部剥掉，于是最终只剩最新那条还有粗体。
（已在 2026-12-03 修好，但历史笔记需要补。）

补的规则（**保守**，宁可不补也不乱补）：
  1. 只处理「## 出处」这一段里、还没有任何 **加粗** 的引文行
  2. 要加粗的词来自**笔记名**（文件名去掉 .md），比如 `consolidate.md` → consolidate
  3. 在引文里按整词匹配查找，优先级：
       a. 词本身（大小写不敏感）
       b. 常见词形变化（-s / -es / -ed / -ing / -ion / -ment 等）
       c. 词头去掉末尾 e 再匹配（consolidate → consolidat*）
  4. 只加粗**第一处**命中的那个词（和插件当初的行为一致）
  5. 匹配不到就跳过，绝不硬编一个位置

用法：
    python3 tools/repair-source-bold.py --dry-run    # 先看会改什么
    python3 tools/repair-source-bold.py              # 真的写

默认找 <vault>/0-Notes/生词本（vault 从脚本位置往上推 4 层）。
笔记文件夹不是这个的话，用 --notes 指定：
    python3 tools/repair-source-bold.py --notes "/path/to/your/生词本"
"""

import glob
import io
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
# HERE = <vault>/.obsidian/plugins/asterisk/tools
# 往上 4 层才是 vault 根（也可以直接用 --notes 指定笔记文件夹）
VAULT = HERE
for _ in range(4):
    VAULT = os.path.dirname(VAULT)

def _notes_dir():
    if '--notes' in sys.argv:
        i = sys.argv.index('--notes')
        if i + 1 < len(sys.argv):
            return sys.argv[i + 1]
    return os.path.join(VAULT, '0-Notes', '生词本')   # 默认约定（插件默认笔记文件夹）

NOTES = _notes_dir()
if not os.path.isdir(NOTES):
    print('找不到笔记文件夹：' + NOTES)
    print('用 --notes "/path/to/生词本" 指定它。')
    sys.exit(2)


# 这些词是短语里的虚词/占位，**绝不**单独当成加粗目标
STOPWORDS = set('''
a an the be been being am is are was were do does did done have has had having
to of in on at by for with from into onto upon about above below over under
and or but nor so yet if then than that this these those there here
sth sb sbsth one ones oneself someone something somebody
'''.split())


def variants(word):
    """由笔记名生成一组该词可能的词形（按优先级）。"""
    w = word.strip()
    if not w:
        return []
    out = [w]
    low = w.lower()

    # 短语型词头：只取里面的**实词**去匹配（如 "be subject to" → subject）
    # 同时把这些实词的常见词形也展开（comply with → complies；dribble in → dribbled）
    phrase_heads = []
    if ' ' in low:
        parts = [p for p in low.split() if len(p) > 2 and p not in STOPWORDS]
        for p in parts:
            phrase_heads.append(p)
            out.append(p)
        # 只取第一个实词做主匹配（"comply with" 的核心是 comply）
        if parts:
            phrase_heads = [parts[0]]

    # 去掉占位符（sth / sb / one's）
    clean = re.sub(r"\b(sth|sb|sbsth|one's|oneself)\b", ' ', low)
    clean = re.sub(r'\s+', ' ', clean).strip()
    if clean and clean != low:
        out.insert(0, clean)

    stem = low.rstrip('e')
    for base in {low, stem}:
        if not base:
            continue
        out += [
            base,
            base + 's', base + 'es', base + 'd', base + 'ed', base + 'ing',
            base + 'ion', base + 'ions', base + 'ment', base + 'ments',
            base + 'ly', base + 'r', base + 'rs',
            # 名词化 / 形容词化派生（anthropology → anthropologist）
            base + 'ist', base + 'ists', base + 'ism',
            base + 'ic', base + 'ical', base + 'ically',
            base + 'ity', base + 'ities', base + 'ive', base + 'ively',
            base + 'able', base + 'ible', base + 'al', base + 'ous',
            base + 'ance', base + 'ence', base + 'ancy', base + 'ency',
            base + 'er', base + 'ers', base + 'or', base + 'ors',
            base + 'ness', base + 'ship', base + 'hood',
            base + 'ate', base + 'ated', base + 'ating', base + 'ation',
        ]
    # 以 -y 结尾的词：democracy → democratic / democrat；
    # lenient → leniency；oversee → oversight（不规则，单独补几种常见后缀变形）
    if low.endswith('y'):
        b = low[:-1]
        out += [b + 'ic', b + 'ics', b + 'ical', b + 'ically', b + 'ist', b + 'ists', b + 'cy']
    for suf in ('see', 'sight', 'seen'):
        if low.endswith('see'):
            out.append(low[:-3] + suf)
    # 去掉末尾 -ate 的词根（optimize → optim；codify → codif）
    if low.endswith('ize'):
        b = low[:-3]
        out += [b + 'ization', b + 'isation', b + 'izer', b + 'izing']
    if low.endswith('ify'):
        b = low[:-3]
        out += [b + 'ification', b + 'ied', b + 'ying']
    # -y 结尾的形容词/名词：thorny → thorniest；treaty → treaties
    if low.endswith('y') and len(low) > 3 and low[-2] not in 'aeiou':
        b = low[:-1]
        out += [b + 'ies', b + 'iest', b + 'ier', b + 'ily']
    # 辅音字母结尾的动词：bury → buried（y→i 再加 ed）
    if low.endswith('y') and len(low) > 2:
        b = low[:-1]
        out += [b + 'ied', b + 'ying', b + 'ies']
    # -old / -eld 类不规则过去式：uphold → upheld
    if low.endswith('hold'):
        out += [low[:-4] + 'held']
    # 双写辅音 + ed：sum → summed（短语型词头取最后一个实词）
    if ' ' in low:
        last = [p for p in low.split() if p not in STOPWORDS and len(p) > 2]
        if last:
            lw = last[-1]
            if re.search(r'[^aeiou][aeiou][bdgklmnprt]$', lw):
                dbl = lw + lw[-1]
                out += [dbl + 'ed', dbl + 'ing']
            # 短语里的多个词各自变形也要覆盖（sum up → summed up）
            for p2 in last:
                out += [p2 + 'ed', p2 + 's', p2 + 'ing', p2 + 'ies']
    # 形容词最高级：lenient → leniency（-ent → -ency）
    if low.endswith('ent'):
        out += [low[:-2] + 'ency', low[:-2] + 'ence']
    if low.endswith('ant'):
        out += [low[:-2] + 'ancy', low[:-2] + 'ance']
    # 短语的核心实词也走一遍词形展开（comply → complies / complied / complying）
    for ph in phrase_heads:
        st2 = ph.rstrip('e')
        for base in {ph, st2}:
            if not base:
                continue
            out += [
                base + 's', base + 'es', base + 'd', base + 'ed', base + 'ing',
                base + 'ied', base + 'ying', base + 'ies',
            ]
        if ph.endswith('y'):
            b = ph[:-1]
            out += [b + 'ies', b + 'ied', b + 'ying']
        # 双写辅音
        if re.search(r'[^aeiou][aeiou][bdgklmnprt]$', ph):
            out += [ph + ph[-1] + 'ed', ph + ph[-1] + 'ing']

    # 去重但保序，并剔除停用词（with / that 这类绝不能单独加粗）
    seen = set()
    res = []
    for x in out:
        if not x or x in seen or x in STOPWORDS:
            continue
        seen.add(x)
        res.append(x)
    # 长的优先（consolidating 比 consolidate 更可能出现在句子里）
    return sorted(res, key=lambda s: -len(s))


def bold_first(quote, word):
    """在 quote 里把第一处命中的词加粗；找不到返回 None。"""
    for v in variants(word):
        pat = re.compile(r'(?<![A-Za-z])(' + re.escape(v) + r')(?![A-Za-z])', re.I)
        m = pat.search(quote)
        if m:
            return quote[:m.start(1)] + '**' + m.group(1) + '**' + quote[m.end(1):]
    return None


def process(path, dry):
    base = os.path.basename(path)[:-3]
    txt = io.open(path, encoding='utf-8').read()
    i = txt.find('\n## 出处')
    if i < 0:
        return None
    head, sec = txt[:i], txt[i:]

    changed = []
    lines = sec.split('\n')
    for k, line in enumerate(lines):
        m = re.match(r'^> (.+)$', line)
        if not m:
            continue
        quote = m.group(1)
        if quote.startswith('——'):          # 出处链接行
            continue
        if re.search(r'\*\*[^*]+\*\*', quote):   # 已有加粗
            continue
        nb = bold_first(quote, base)
        if nb:
            lines[k] = '> ' + nb
            changed.append((quote[:40], nb[max(0, nb.find('**')):nb.find('**') + 30]))

    if not changed:
        return None
    out = head + '\n'.join(lines)
    if not dry:
        io.open(path, 'w', encoding='utf-8').write(out)
    return changed


def main():
    dry = '--dry-run' in sys.argv
    files = sorted(glob.glob(os.path.join(NOTES, '*.md')))
    total_files = 0
    total_lines = 0
    for f in files:
        r = process(f, dry)
        if r:
            total_files += 1
            total_lines += len(r)
            if dry:
                print('%-34s %d 处' % (os.path.basename(f)[:-3], len(r)))
                for before, after in r[:2]:
                    print('    ' + after.replace('\n', ' '))
    print()
    print('%s：%d 篇 / %d 条出处' % ('将要修改' if dry else '已修改', total_files, total_lines))
    if dry:
        print('（这是预演，没写盘。去掉 --dry-run 才真的改）')
    return 0


if __name__ == '__main__':
    sys.exit(main())
