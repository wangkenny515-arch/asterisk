# Asterisk · 划词即译的英文精读插件

选中一个词或一句话，弹出一张卡片：**原文与译文对照 + 结合上下文的 AI 讲解 + 长难句拆解 + 朗读**。
查到的生词可以一键记成 Obsidian 笔记，自动链接出处文章与词根，在图谱里连成词汇网络。

[![Release](https://img.shields.io/github/v/release/wangkenny515-arch/asterisk)](https://github.com/wangkenny515-arch/asterisk/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/wangkenny515-arch/asterisk/total)](https://github.com/wangkenny515-arch/asterisk/releases)

> **来源：** https://github.com/wangkenny515-arch/asterisk · **最新版下载：** [Releases](https://github.com/wangkenny515-arch/asterisk/releases/latest)
>
> 这个插件**还没上 Obsidian 社区插件市场**，安装请按下面「一、安装」。
>
> **许可：** [GPL-3.0](LICENSE) — 可自由使用、修改；再发布须同样开源并保留版权与作者署名。

---

## ⚠️ 请从官方渠道获取（防伪说明）

**这个插件的唯一官方来源是作者本人的发布页。** 从别处拿到的 `asterisk` 包，
可能被人改过收款码或作者名——**你打赏的钱会进到别人账户，作者一分收不到。**

### 你手上这份是不是原版？一条命令就能验

在插件目录（`.obsidian/plugins/asterisk/`）里跑：

```bash
shasum -a 256 donate-alipay.png donate-wechat.png
```

**原版的两个值是：**

```
b15a4bcdb9f9e9dd85953a6b811d16d99b5f3af2e07a2ab848e379f487b076a8  donate-alipay.png
fa6e9c8104dbae0a373a44933e7abc09a226ed59ca038765d4b930623cdbf33f  donate-wechat.png
```

对得上 → 收款码是作者的，打赏能到作者手上。
对不上 → **这份被人换过码，别打赏，也别信包里的作者名**。

插件自己也会验：码被换过，设置里的「请我喝咖啡」会**整块消失**（不报错、不留空框）。
看到打赏区莫名其妙没了，就是这个原因。

### 这个检查的局限（说清楚，不装）

- 它只是**帮你发现**，不能阻止有人改包再传播——技术上没有任何办法阻止。
- 如果你拿到的包**连指纹常量都被一起改了**，上面这条命令的原版值可能也对不上真伪的判定——
  所以最可靠的是：**把上面两个哈希值抄到别处保存一份**（手机备忘录），用你自己记的这份来对。

### 给分发者的建议

转发这个插件时，请**原样转发压缩包**，不要解压后重新打包。重新打包会让上面这层校验失去意义。

---

## 一、安装（手动安装）

**下载：** 到 [GitHub Releases](https://github.com/wangkenny515-arch/asterisk/releases/latest) 下载 `asterisk-1.0.0.zip`
（仓库首页右上角 **Releases** → 最新一版 → 附件里的 zip）。

1. 解压 `asterisk-1.0.0.zip`，得到一个 `asterisk` 文件夹
2. 把它整个放进你的仓库：

   ```
   你的仓库/.obsidian/plugins/asterisk/
   ```

   （看不到 `.obsidian` 就在访达里按 `Cmd + Shift + .` 显示隐藏文件）
3. 打开 Obsidian → **设置 → 第三方插件** → 若开着"受限模式"先关掉 → 点"刷新"→ 把 **Asterisk** 打开

## 二、第一次配置（用 AI 讲解的话必填）

设置 → **Asterisk → 接入点（高级）**：

| 项 | 填什么 |
|---|---|
| API 地址 | `https://api.deepseek.com`（或任何 OpenAI 兼容接口）|
| API Key | 你自己的（DeepSeek 在 platform.deepseek.com 申请；填完只存在本地 `data.json`）|
| 模型 | `deepseek-flash` |

> **不想用 AI 也能用**：设置 → 划词与弹窗 → 关掉「**语境翻译**」，就走免费接口直译（只有译文，没有讲解）。
> 朗读、查词、记笔记都不需要 AI Key。

## 三、基本用法

| 操作 | 效果 |
|---|---|
| **划选中英文词/句** | 弹出卡片：原文 + 译文 + 讲解 +（长句）拆解 |
| 卡片右上 **语境 / 拆解** | 语境翻译（AI，准）↔ 快速直译（免费，快）；拆解开关 |
| **点一下 / 悬停在词头** | 列出候选词形（starting → start），选中的会成为笔记名与链接 |
| 卡片上的 **🔊** | 朗读：单词=有道真人录音；句子/译文默认百度语音（可在设置里换成 Google／系统语音／神经语音）|
| 卡片右上 **记笔记图标** | 生成笔记，并把原文里划中的那处替换成指向该笔记的链接 |
| **命令面板** 搜 `Asterisk` | 翻译选中文本（中英对照）／朗读选中文本（英文）—— 可自行绑快捷键 |
| **右键笔记** | 重写单词笔记正文、生成阅读题等 |
| 关掉「划词自动弹窗」后 | 划词先弹一个两按钮小工具条（翻译 / 朗读或记笔记）|

## 四、设置里值得改的几项

- **划词与弹窗 → 总开关**：控制"自动出现"的入口（也可以绑快捷键随时开/关）
- **划词与弹窗 → 小条右边的按钮**：朗读（默认）／记笔记／不要（只留翻译）
- **记笔记 → 笔记文件夹**：默认 `生词本`；会自动建「词根」子文件夹和索引页
- **朗读 → 语音引擎**：百度语音（默认，国内直连）／Google／系统语音（离线）／神经语音接口（需填接口）
- **朗读 → 中文朗读来源**：百度语音（默认）／系统语音／Google／神经语音接口
- **外观**：卡片明暗、主题色、左上角标志、卡片字体大小、卡片宽度
- **接入点（高级）**：词典接口、离线翻译接口、神经语音接口（**可以全部留空**）

## 五、隐私与联网

- 划中的文本会发送到**你自己填的 AI 接口**（翻译 / 讲解 / 出题）；Key 只保存在本地 `data.json`
- 朗读：单词走有道的公开接口；句子/译文默认走百度的公开 TTS 接口，可切换 Google／系统语音（离线）／自填的神经语音接口
- 自带的本地词库 `dict/`（ECDICT 精简子集）在本地，不联网也能查词
- `data.json`（设置）/ `cache.json`（查词缓存）/ `links.json`（笔记链接索引）**是你的本地状态**，
  分享插件时不包含它们，使用者第一次运行会自己生成

## 六、词库许可

`dict/` 来自 **ECDICT** — https://github.com/skywind3000/ECDICT （MIT License，Copyright (c) 2025 Linwei）
本项目使用其**精简子集**（仅保留有考试标签 / 词频标注的词条），详见 `dict/README.md`。

---

## English quick start

**Download:** grab `asterisk-1.0.0.zip` from [GitHub Releases](https://github.com/wangkenny515-arch/asterisk/releases/latest).

1. Unzip so that you get `<YourVault>/.obsidian/plugins/asterisk/`, then enable **Asterisk** in
   Settings → Community plugins.
2. Settings → Asterisk → *Endpoints (advanced)*: API base `https://api.deepseek.com`, your own API key,
   model `deepseek-flash`. (Skip this and turn off "Context translation" to use the free, no-key mode.)
3. Select any English word or sentence — a card appears with the translation, AI notes, sentence breakdown
   and speech. Click the note icon to save it as a linked vocabulary note.

No AI key is needed for: dictionary look-ups, speech, the free fast translation, and note-taking.

---

## ⚠️ Get it from the official source

**The only official source for this plugin is the author's own release page.** A copy obtained
elsewhere may have had its donation QR codes or author name swapped out — **your tips would go to
someone else's account.**

### Verify your copy in one command

In `.obsidian/plugins/asterisk/`:

```bash
shasum -a 256 donate-alipay.png donate-wechat.png
```

**Original values:**

```
b15a4bcdb9f9e9dd85953a6b811d16d99b5f3af2e07a2ab848e379f487b076a8  donate-alipay.png
fa6e9c8104dbae0a373a44933e7abc09a226ed59ca038765d4b930623cdbf33f  donate-wechat.png
```

Match → the QR codes are the author's. No match → **this copy has been altered; don't tip, and
don't trust the author name inside the package.**

The plugin checks this itself, too: if the images were changed, the "Buy me a coffee" section in
Settings **disappears entirely** (no error, no empty box). That is why it can seem to vanish.

**Limits, stated plainly:** this helps you *detect* an altered copy; nothing can prevent someone
from repackaging and redistributing it. If a package has also had the hash constants rewritten, even
the values above may not settle the question — so **save those two hashes somewhere else** (a note on
your phone) and compare against your own copy.

**If you redistribute:** pass the zip along **unchanged**. Repacking it yourself defeats this check.

---

## License

This project is licensed under the **GNU General Public License v3.0** — see [LICENSE](LICENSE).

You are free to use, study, share and modify it. If you distribute it (or a modified version),
you must keep it under the same license, include the source, and keep the original copyright and
author attribution.

Third-party: `dict/` is derived from ECDICT (MIT, Copyright (c) 2025 Linwei) — GPL-3.0 compatible.
