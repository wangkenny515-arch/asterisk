#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
核对 Asterisk 的原创标记是否齐全

用法（在插件目录下）：
    python3 tools/verify-origin.py            # 只检查本地
    python3 tools/verify-origin.py --json     # 机器可读输出

它会逐条核对 main.js 里的水印，并打印「缺了哪几条」。
用途不是防拷贝（防不住），而是：

  · 有人拿到你的代码、抹掉署名后声称原创时，你可以跑这个脚本证明
    "我的版本里有 8 处标记，他那份只剩 0 处" —— 这是**对比证据**，不是绝对证明
  · 自己改代码时误删水印，能及时发现

真正的原创证据在文件之外：见文末提示。
"""

import io
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
MAIN = os.path.join(ROOT, 'main.js')

MARK = 'ASTERISK-ORIGIN-7f3c9a2e'
AUTHOR = 'Zhijian Wang'

# 每一处水印：(名字, 用来判断是否存在的正则)
CHECKS = [
    ('文件头版权声明', r'Copyright \(c\) 20\d\d Zhijian Wang'),
    ('ORIGIN 常量', r"const ORIGIN = \{"),
    ('mark 值', re.escape(MARK)),
    ('类原型标记函数', r'function __markOrigin\(cls\)'),
    ('导出前统一打标', r'\[ TtsEngine, TranslateService, QuizStyleModal'),
    ('插件类 origin 元信息', r"Object\.defineProperty\(BilingualReaderPlugin, 'origin'"),
    ('控制台横幅', r'__asteriskOriginShown'),
    ('默认设置里的 __origin', r"__origin: '" + re.escape(MARK) + r"'"),
    ('设置页版权行', r"br-set-copyright"),
    ('作者名（manifest 之外的代码里）', re.escape(AUTHOR)),
]


def main():
    if not os.path.exists(MAIN):
        print('找不到 main.js：' + MAIN)
        return 2
    src = io.open(MAIN, encoding='utf-8').read()

    results = []
    for name, pat in CHECKS:
        try:
            n = len(re.findall(pat, src))
        except re.error:
            n = -1
        results.append({'check': name, 'present': n > 0, 'count': n})

    ok = sum(1 for r in results if r['present'])
    total = len(results)

    if '--json' in sys.argv:
        print(json.dumps({
            'file': MAIN,
            'sha256': __import__('hashlib').sha256(open(MAIN, 'rb').read()).hexdigest(),
            'mark': MARK,
            'author': AUTHOR,
            'passed': ok,
            'total': total,
            'results': results,
        }, ensure_ascii=False, indent=1))
        return 0 if ok == total else 1

    print('=' * 66)
    print('Asterisk 原创标记核对')
    print('=' * 66)
    print('文件：' + MAIN)
    print('标记：' + MARK)
    print()
    for r in results:
        flag = '✓' if r['present'] else '✗ 缺失'
        cnt = '' if r['count'] <= 1 else '  (×%d)' % r['count']
        print('  %-8s %s%s' % (flag, r['check'], cnt))
    print()
    print('%d / %d 条水印齐全' % (ok, total))
    if ok != total:
        print()
        print('⚠ 有缺失：可能被改动过，也可能是你自己清理代码时误删。')
        print('  如果这确实是你自己的版本，把缺的那几条补回去再提交。')
        return 1

    print()
    print('提示：这份脚本证明的是「你的文件里有这些标记」，不是「代码归你」。')
    print('真正的原创证据在文件之外，按可靠性排：')
    print('  1. Git 提交记录（带时间戳，推到远端后可作第三方佐证）')
    print('  2. 公开首发（GitHub 仓库 / 博客 / 插件市场），有时间戳和 URL')
    print('  3. 时间戳服务（如 opentimestamps、第三方存证）')
    print('  4. 邮件给自己 / 网盘上传记录（弱，但聊胜于无）')
    return 0


if __name__ == '__main__':
    sys.exit(main())
