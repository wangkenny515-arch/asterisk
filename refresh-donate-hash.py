#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
刷新打赏码指纹（Asterisk 插件）

用途：你自己换了 donate-alipay.png / donate-wechat.png 之后跑一次，
      把 main.js 里 DONATE_SHA256 的哈希与字节数更新成新图的。

用法（在插件目录下）：
    python3 refresh-donate-hash.py

它会：
  1. 分别算出两张图的 SHA-256 与字节数
  2. 打印「旧指纹 → 新指纹」的对比（哪张变了、变了多少字节）
  3. 要求你输入 yes 确认，才写回 main.js
  4. 写完自动做一次 node --check

安全说明（重要，别误解）：
  这个脚本只是「省得你手算哈希」，**不增加任何安全性**。
  能跑这个脚本的人，也能直接改 main.js 里的常量 —— 本机有写权限就防不住这一层。
  真正的防护是 main.js 里的校验 + 下面那句「换图必须同时更新指纹」的纪律。
"""

import hashlib
import io
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MAIN = os.path.join(HERE, 'main.js')
IMAGES = {'alipay': 'donate-alipay.png', 'wechat': 'donate-wechat.png'}


def digest(path):
    data = open(path, 'rb').read()
    return hashlib.sha256(data).hexdigest(), len(data)


def read_current(main_src):
    """从 main.js 里抠出当前的 DONATE_SHA256 值"""
    cur = {}
    for name in IMAGES:
        m = re.search(
            r"%s:\s*\{\s*sha256:\s*'([0-9a-f]{64})'\s*,\s*size:\s*(\d+)\s*\}" % name,
            main_src)
        cur[name] = (m.group(1), int(m.group(2))) if m else None
    return cur


def main():
    main_src = io.open(MAIN, encoding='utf-8').read()
    current = read_current(main_src)

    new = {}
    print('=' * 74)
    print('打赏码指纹刷新')
    print('=' * 74)
    missing = []
    for name, fname in IMAGES.items():
        path = os.path.join(HERE, fname)
        if not os.path.exists(path):
            missing.append(fname)
            continue
        new[name] = digest(path)

    if missing:
        print('\n找不到图片：' + '、'.join(missing))
        print('两张都要在插件目录里（donate-alipay.png / donate-wechat.png）。')
        return 1

    changed = []
    for name in IMAGES:
        old = current.get(name)
        sha, size = new[name]
        if old and old[0] == sha and old[1] == size:
            print('\n%s：没变' % name)
            print('  指纹 %s…  大小 %d 字节' % (sha[:16], size))
        else:
            changed.append(name)
            print('\n%s：**变了**' % name)
            if old:
                print('  旧 %s…  %d 字节' % (old[0][:16], old[1]))
            else:
                print('  旧（main.js 里没找到这个键）')
            print('  新 %s…  %d 字节' % (sha[:16], size))
            if old:
                print('  字节数变化 %+d' % (size - old[1]))

    if not changed:
        print('\n两张都没变，main.js 不用改。')
        return 0

    print('\n' + '-' * 74)
    print('即将更新 main.js 里的 DONATE_SHA256：' + '、'.join(changed))
    print('（如果不是你本人刚换的收款码，现在按 Ctrl+C 退出，先查清是谁改的图）')
    print('-' * 74)
    try:
        ans = input('输入 yes 继续：').strip().lower()
    except (EOFError, KeyboardInterrupt):
        print('\n已取消，main.js 未改动。')
        return 1
    if ans != 'yes':
        print('已取消，main.js 未改动。')
        return 1

    out = main_src
    for name in changed:
        sha, size = new[name]
        out = re.sub(
            r"(%s:\s*\{\s*sha256:\s*')[0-9a-f]{64}('\s*,\s*size:\s*)\d+" % name,
            lambda m: m.group(1) + sha + m.group(2) + str(size),
            out)

    if out == main_src:
        print('\n替换没生效（main.js 里的格式可能变了），请手工改。')
        return 1

    # 写入前留一份备份
    stamp = __import__('datetime').datetime.now().strftime('%Y%m%d-%H%M%S')
    backup = os.path.join(HERE, '_backups', 'main.js.bak-' + stamp + '-pre-hash')
    os.makedirs(os.path.dirname(backup), exist_ok=True)
    io.open(backup, 'w', encoding='utf-8').write(main_src)
    print('\n已备份：_backups/%s' % os.path.basename(backup))

    io.open(MAIN, 'w', encoding='utf-8').write(out)
    print('已写入 main.js')

    # 顺手同步 README 里公开的那两个哈希（否则文档会跟实际文件对不上，
    # 读者按 README 验反而会以为包被篡改）
    readme = os.path.join(HERE, 'README.md')
    if os.path.exists(readme):
        rs = io.open(readme, encoding='utf-8').read()
        before = rs
        for nm in changed:
            sha, _sz = new[nm]
            rs = re.sub(
                r'(?m)^[0-9a-f]{64}(\s+donate-' + nm + r'\.png)',
                sha + r'\1', rs)
        if rs != before:
            io.open(readme, 'w', encoding='utf-8').write(rs)
            n = sum(before.count(new[nm][0]) == 0 for nm in changed)
            print('已同步 README.md 里的哈希（共 %d 处）' % before.count('Shasum'))
        else:
            print('提醒：README.md 里的哈希没找到可替换的位置，请手工核对')

    r = subprocess.run(['node', '--check', MAIN], capture_output=True, text=True)
    if r.returncode == 0:
        print('node --check 通过 ✓')
        print('\n下一步：重新加载插件')
        print('  obsidian vault="LearningSpace" eval code="(async()=>{await app.plugins.'
              'disablePlugin(\'asterisk\');await new Promise(r=>setTimeout(r,900));'
              'await app.plugins.enablePlugin(\'asterisk\')})()"')
    else:
        print('node --check 失败 ✗')
        print(r.stderr)
        print('\n从备份恢复：cp "%s" "%s"' % (backup, MAIN))
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
