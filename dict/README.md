# 本地词典（离线查词用）

插件自带的离线词库，查词时不联网也能用；在线词典（有道）查不到时也会用它兜底。

## 数据来源

- **ECDICT** — https://github.com/skywind3000/ECDICT （MIT License，Copyright (c) 2025 Linwei）
  - 英文 → 中文双解，按各类考试大纲 + BNC / 当代语料库词频标注
  - 原始 `ecdict.csv`：77 万词条 / 66MB
- 本目录是它的**精简子集**：只保留有考试标签、柯林斯星级、牛津 3000 或语料库词频的词条（即真实文本里会碰到的词），释义压到 3 行以内、去掉 `[网络]` 这类噪声行

## 文件

| 文件 | 内容 | 规模 |
|---|---|---|
| `words.tsv` | `词条 \t 音标 \t 考试标签 \t 中文释义` | 59,137 条 / 3.5MB |
| `forms.tsv` | `词形 \t 原形`（supplemented → supplement，查不到原词时兜底） | 39,697 条 / 0.7MB |
| `cache.json` | 查过的词条 / 译文 / 讲解的落盘缓存（离线翻译记忆），随时可以删 | — |

考试标签：`zk` 中考、`gk` 高考、`cet4` 四级、`cet6` 六级、`ky` 考研、`toefl` 托福、`ielts` 雅思、`gre` GRE。

## 重新生成

```bash
curl -sLO https://raw.githubusercontent.com/skywind3000/ECDICT/master/ecdict.csv   # 66MB
python3 build-ecdict.py                                                              # 生成 words.tsv / forms.tsv
```

`build-ecdict.py` 里 `sig` 那一行决定收录范围：放宽（比如把没有词频标注的词也收进来）→ 词库变大、覆盖率变高；收紧 → 更小更快。
