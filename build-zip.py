#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
打包 Asterisk 插件为可分发 zip

用法（在本目录下）：
    python3 build-zip.py

产物：~/Desktop/asterisk-<版本>.zip
     解压得到顶层 `asterisk/` 文件夹，丢进 <仓库>/.obsidian/plugins/ 即可。

会**强制排除**这些东西（历史上踩过：把带 Key 的 data.json 打进包里）：
    data.json      ← 里面有 API Key，绝对不能发出去
    cache.json     ← 只是性能缓存，且可能含用户查过的词
    links.json     ← 用户的笔记链接索引
    _backups/      ← 历次备份，没必要发
    *.bak-*        ← 同上
    __pycache__/   ← 无意义

打包完会自动复查一遍：包里如果出现上面任何一项，直接报错并删掉产物。
"""

import io
import json
import os
import re
import subprocess
import sys
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
NAME = 'asterisk'

# 必须存在的文件（缺一个就说明这个包发出去会出问题）
REQUIRED = [
    'main.js',
    'manifest.json',
    'styles.css',
    'brand-name.png',
    'donate-alipay.png',
    'donate-wechat.png',
    'dict/words.tsv',
    'dict/forms.tsv',
    'dict/st2t.tsv',
]

# 绝不进包
FORBIDDEN = [
    'data.json',
    'cache.json',
    'links.json',
]
FORBIDDEN_DIRS = ['_backups', '__pycache__', '.git', '.github']
FORBIDDEN_PATTERNS = [r'\.bak-', r'\.zip$', r'\.DS_Store$', r'(^|/)\.git(/|$)']


def version():
    try:
        m = json.load(io.open(os.path.join(HERE, 'manifest.json'), encoding='utf-8'))
        return str(m.get('version') or '0.0.0')
    except Exception:
        return '0.0.0'


def is_forbidden(rel):
    base = os.path.basename(rel)
    if base in FORBIDDEN:
        return True
    parts = rel.split(os.sep)
    if any(p in FORBIDDEN_DIRS for p in parts):
        return True
    for pat in FORBIDDEN_PATTERNS:
        if re.search(pat, rel):
            return True
    # 本脚本自己也不进包
    if base in ('build-zip.py', 'refresh-donate-hash.py'):
        return True
    return False


def main():
    # 1) 必需文件检查
    print('=' * 68)
    print('打包 %s' % NAME)
    print('=' * 68)
    missing = [f for f in REQUIRED if not os.path.exists(os.path.join(HERE, f))]
    if missing:
        print('\n缺少必需文件，打包中止：')
        for f in missing:
            print('  ✗ %s' % f)
        print('\n（dict/ 里的 tsv 是离线词典，少了它别人查词就没有本地兜底）')
        return 1
    print('\n必需文件齐全 ✓（%d 项）' % len(REQUIRED))

    # 2) 语法检查
    r = subprocess.run(['node', '--check', os.path.join(HERE, 'main.js')],
                       capture_output=True, text=True)
    if r.returncode != 0:
        print('\nmain.js 语法错误，打包中止：')
        print(r.stderr)
        return 1
    print('main.js 语法通过 ✓')

    # 3) 收集文件
    ver = version()
    out_path = os.path.join(os.path.expanduser('~'), 'Desktop',
                            '%s-%s.zip' % (NAME, ver))
    files = []
    for root, dirs, names in os.walk(HERE):
        dirs[:] = [d for d in dirs if d not in FORBIDDEN_DIRS]
        for n in names:
            full = os.path.join(root, n)
            rel = os.path.relpath(full, HERE)
            if is_forbidden(rel):
                continue
            files.append(rel)
    files.sort()
    print('待打包 %d 个文件' % len(files))

    # 4) 写 zip
    if os.path.exists(out_path):
        os.remove(out_path)
    with zipfile.ZipFile(out_path, 'w', zipfile.ZIP_DEFLATED) as z:
        for rel in files:
            arc = os.path.join(NAME, rel.replace(os.sep, '/'))
            z.write(os.path.join(HERE, rel), arc)

    # 5) 复查：包里有没有不该有的东西
    bad = []
    with zipfile.ZipFile(out_path) as z:
        for n in z.namelist():
            inner = n[len(NAME) + 1:] if n.startswith(NAME + '/') else n
            if is_forbidden(inner):
                bad.append(n)
        # 顺便确认必需文件真的在包里
        names_in_zip = set(z.namelist())
    miss_in_zip = [os.path.join(NAME, f).replace(os.sep, '/')
                   for f in REQUIRED
                   if os.path.join(NAME, f).replace(os.sep, '/') not in names_in_zip]

    print()
    if bad:
        print('✗ 包里出现了不该有的文件（已删除产物）：')
        for b in bad:
            print('   %s' % b)
        os.remove(out_path)
        return 1
    if miss_in_zip:
        print('✗ 包里缺必需文件（已删除产物）：')
        for m in miss_in_zip:
            print('   %s' % m)
        os.remove(out_path)
        return 1

    size = os.path.getsize(out_path)
    print('✓ 没有敏感文件（data.json / cache.json / links.json 均未进包）')
    print('✓ 必需文件都在包里')
    print()
    print('产物：%s' % out_path)
    print('大小：%.1f MB' % (size / 1024 / 1024))
    print()
    print('安装方式：解压 → 得到 %s/ 文件夹 → 放进 <仓库>/.obsidian/plugins/' % NAME)
    return 0


if __name__ == '__main__':
    sys.exit(main())
