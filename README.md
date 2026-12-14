# 续页 · NextPage

从长对话中挑出值得带到下一页的原话。把已经确认的决定、待办和背景分开写，导出可读的 Markdown 和可复查的 JSON。整个过程在本机浏览器中完成。

**NextPage is an offline tool for creating source-linked handoffs from ChatGPT conversation exports.** Select quotes, annotate decisions and open tasks, then check them against a later export. No account, server, or API key is required. The interface is in Chinese.

## 两分钟试用

1. 打开 [nextpage.html](./nextpage.html)，点击 GitHub 的 **Download raw file**，把下载的 HTML 保存到本机，用新版 Chrome 或 Edge 打开。
2. 点 **试用虚构演示**。植物园导览有两种方案，其中一条提议停留在旁支。找到用户最终确认的消息，勾选它。
3. 在「当前决定」中写下「首版做离线文字导览，整理六张植物卡」，点 **加入接力卡**。可再选一次原话，把「列出植物名称」单列为待办。
4. 分别下载 `handoff.md` 和 `sources.json`。在当前档案下点 **选择 sources.json 核对**，选中刚才的索引，查看匹配结果。

## 使用自己的导出文件

先在本机解压导出包，再打开包含 `mapping` 节点的 JSON 文件。支持会话数组、带 `conversations` 的对象或单个会话，单文件上限 50 MiB。当前版本不直接读 ZIP。页面关闭或重新载入后，未导出的编辑会丢失。

- **引用与判断分开。** 每条说明至少关联一条消息。备选分支仍保留，附件只记录引用。
- **核对范围有限。** 工具检查原文的 SHA-256、角色、时间、父节点、分支标记和附件引用等信息。缺失只说明本次档案未找到该条消息。校验无法证明整份档案的真实性，也无法判断整理者的结论是否正确。
- **留意隐私。** 两份导出文件都可能含原话、标识符和附件信息。分享前请先检查，不要将真实聊天记录、导出索引或含个人信息的截图提交到公开仓库。

## 开发与测试

下载仓库并打开 `index.html` 即可运行模块版。`core.js` 处理导入、接力包生成与核对，`app.js` 处理界面，`demo.js` 只包含虚构示例。单文件版 `nextpage.html` 内嵌相同的样式和脚本。

使用 Node.js 22 或更新版本，无需安装依赖。

```sh
node --test core.test.js
```

欢迎用最小化的虚构样例报告兼容性问题。请附浏览器版本、复现步骤、预期结果和实际结果。

## License

[MIT](./LICENSE)
